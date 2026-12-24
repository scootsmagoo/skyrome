/**
 * Sculpting with signed distances: an animal is a list of soft shapes (lofted tubes along the spine
 * and limbs, ellipsoid muscles, carved hollows) melted into one skin. Every shape knows its bone and the way its hair
 * lies, so a point of the skin gets its bone weights and its hair direction from the shapes under it.
 *
 * Model space: metres, feet on y = 0, facing +z, x to the animal's left. Shapes are given for x >= 0 only and mirrored.
 */
const hyp = Math.hypot;
export const V = {
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  mul: (a, k) => [a[0] * k, a[1] * k, a[2] * k],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  len: (a) => hyp(a[0], a[1], a[2]),
  norm: (a) => {
    const l = hyp(a[0], a[1], a[2]) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
  },
  lerp: (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t],
};
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const cr = (p0, p1, p2, p3, t) => 0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t * t * t);

/**
 * A soft tube. `st`: stations { p: [x, y, z], r: [side, front, back] } where "front" is the side of the section
 * facing `up` (the back of a trunk, the front of a leg). `bones`: the bone of each stretch between two stations
 * (names; `#` becomes L or R by the side of the point). `flow` 1: hair lies from the first station to the last; -1 back.
 */
export function tube(o) {
  const n = o.st.length;
  const sub = o.sub ?? 5;
  const up = o.up ?? [0, 1, 0];
  const pts = [];
  for (let i = 0; i < n - 1; i++) {
    const s = [o.st[Math.max(0, i - 1)], o.st[i], o.st[i + 1], o.st[Math.min(n - 1, i + 2)]];
    for (let k = 0; k < sub + (i === n - 2 ? 1 : 0); k++) {
      const t = k / sub;
      const at = (f) => cr(f(s[0]), f(s[1]), f(s[2]), f(s[3]), t);
      pts.push({ p: [0, 1, 2].map((j) => at((q) => q.p[j])), r: [0, 1, 2].map((j) => Math.max(0.003, at((q) => q.r[j]))), u: i + t });
    }
  }
  const seg = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    const d = V.sub(b.p, a.p);
    const L = V.len(d) || 1e-6;
    const T = V.mul(d, 1 / L);
    // The section's axes: "front" is `up` made square to the tube, and the side.
    let F = V.sub(up, V.mul(T, V.dot(up, T)));
    if (V.len(F) < 0.05) F = V.sub([0, 0, 1], V.mul(T, T[2]));
    F = V.norm(F);
    seg.push({ a, b, T, L, F, S: V.cross(F, T) });
  }
  const c = o.st.reduce((s, q) => V.add(s, V.mul(q.p, 1 / n)), [0, 0, 0]);
  const R = Math.max(...pts.map((q) => V.len(V.sub(q.p, c)) + Math.max(...q.r)));
  const sq = o.sq ?? 2;
  return {
    ...o, kind: 'tube', c, R, k: o.k ?? 0.04, cut: !!o.cut, flow: o.flow ?? 1,
    /** Distance; writes the nearest place along the tube to `out`. */
    d(x, y, z, out) {
      let best = Infinity;
      for (let i = 0; i < seg.length; i++) {
        const s = seg[i];
        const px = x - s.a.p[0], py = y - s.a.p[1], pz = z - s.a.p[2];
        const along = px * s.T[0] + py * s.T[1] + pz * s.T[2];
        const t = along <= 0 ? 0 : along >= s.L ? 1 : along / s.L;
        const q = t * s.L;
        const qx = px - s.T[0] * q, qy = py - s.T[1] * q, qz = pz - s.T[2] * q;
        const rs = s.a.r[0] + (s.b.r[0] - s.a.r[0]) * t;
        const f = qx * s.F[0] + qy * s.F[1] + qz * s.F[2];
        const j = f >= 0 ? 1 : 2;
        const rf = s.a.r[j] + (s.b.r[j] - s.a.r[j]) * t;
        const side = qx * s.S[0] + qy * s.S[1] + qz * s.S[2];
        const e = along - q;
        const re = Math.min(rs, rf);
        const A = side / rs, B = f / rf, E = e / re;
        const k0 = sq === 2 ? Math.sqrt(A * A + B * B + E * E) : Math.sqrt((Math.abs(A) ** sq + Math.abs(B) ** sq) ** (2 / sq) + E * E);
        const k1 = Math.sqrt((A / rs) ** 2 + (B / rf) ** 2 + (E / re) ** 2);
        const d = k0 < 1e-6 ? -re : (k0 * (k0 - 1)) / Math.max(k1, 1e-6);
        if (d < best) {
          best = d;
          if (out) {
            out.u = s.a.u + (s.b.u - s.a.u) * t;
            out.T = s.T;
          }
        }
      }
      return best;
    },
  };
}

/** A soft ellipsoid: `at`, radii `r` [x, y, z] in its own frame, turned by `rot` [about x, about y, about z] (radians, in that order). */
export function ball(o) {
  const [ax, ay, az] = o.rot ?? [0, 0, 0];
  const rx = (v, a) => [v[0], v[1] * Math.cos(a) - v[2] * Math.sin(a), v[1] * Math.sin(a) + v[2] * Math.cos(a)];
  const ry = (v, a) => [v[0] * Math.cos(a) + v[2] * Math.sin(a), v[1], -v[0] * Math.sin(a) + v[2] * Math.cos(a)];
  const rz = (v, a) => [v[0] * Math.cos(a) - v[1] * Math.sin(a), v[0] * Math.sin(a) + v[1] * Math.cos(a), v[2]];
  const M = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map((e) => rz(ry(rx(e, ax), ay), az));
  const [a, b, c] = o.r;
  return {
    ...o, kind: 'ball', c: o.at, R: Math.max(a, b, c), k: o.k ?? 0.05, cut: !!o.cut,
    d(x, y, z) {
      const q = [x - o.at[0], y - o.at[1], z - o.at[2]];
      const A = V.dot(q, M[0]) / a, B = V.dot(q, M[1]) / b, C = V.dot(q, M[2]) / c;
      const k0 = Math.sqrt(A * A + B * B + C * C);
      const k1 = Math.sqrt((A / a) ** 2 + (B / b) ** 2 + (C / c) ** 2);
      return k0 < 1e-6 ? -Math.min(a, b, c) : (k0 * (k0 - 1)) / k1;
    },
  };
}

const smin = (a, b, k) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};

export class Sculpt {
  constructor(shapes) {
    this.shapes = shapes;
  }
  /** Distance to the skin, from a chosen list of shapes (all of them when left out). */
  d(x, y, z, list = this.shapes) {
    x = Math.abs(x);
    let d = 1e3;
    for (const s of list) {
      const e = s.d(x, y, z);
      d = s.cut ? -smin(-d, e, s.k) : smin(d, e, s.k);
    }
    return d;
  }
  /** The shapes that can matter within `h` of a point (null when the skin can't be there). */
  near(x, y, z, h) {
    x = Math.abs(x);
    const out = [];
    let min = Infinity;
    for (const s of this.shapes) {
      const far = hyp(x - s.c[0], y - s.c[1], z - s.c[2]) - s.R;
      if (far > h * 2 + s.k + 0.1) continue;
      const e = s.d(x, y, z);
      if (e > h * 3 + s.k) continue;
      out.push(s);
      if (!s.cut) min = Math.min(min, e);
    }
    return min > h * 2.2 + 0.03 ? null : out;
  }
  grad(x, y, z, e = 0.002, list = this.shapes) {
    const g = [
      this.d(x + e, y, z, list) - this.d(x - e, y, z, list),
      this.d(x, y + e, z, list) - this.d(x, y - e, z, list),
      this.d(x, y, z + e, list) - this.d(x, y, z - e, list),
    ];
    return V.norm(g);
  }
  /** Move a point onto the skin. */
  settle(p, steps = 4, list = this.shapes) {
    let q = p;
    for (let i = 0; i < steps; i++) {
      const d = this.d(q[0], q[1], q[2], list);
      if (Math.abs(d) < 1e-5) break;
      const n = this.grad(q[0], q[1], q[2], 0.0015, list);
      q = V.sub(q, V.mul(n, d * 0.9));
    }
    return q;
  }
  /** March from outside along `dir` to the skin; null when it misses. */
  cast(o, dir, max = 1.5) {
    let t = 0;
    for (let i = 0; i < 200 && t < max; i++) {
      const p = V.add(o, V.mul(dir, t));
      const d = this.d(p[0], p[1], p[2]);
      if (d < 4e-4) return p;
      t += Math.max(4e-4, d * 0.7);
    }
    return null;
  }
  /** Bone weights {name: w} and the way the hair lies at a point of the skin. */
  skin(x, y, z) {
    const sx = x < 0 ? -1 : 1;
    const out = { u: 0, T: null };
    const w = {};
    let flow = [0, 0, 0];
    for (const s of this.shapes) {
      if (s.cut || s.noskin) continue;
      const far = hyp(sx * x - s.c[0], y - s.c[1], z - s.c[2]) - s.R;
      if (far > 0.2) continue;
      const d = s.d(sx * x, y, z, out);
      const g = Math.exp(-Math.max(0, d) / (s.soft ?? 0.016)) * (s.w ?? 1);
      if (g < 1e-3) continue;
      const put = (b, k) => {
        if (k <= 0) return;
        b = b.replace('#', sx > 0 ? 'L' : 'R');
        w[b] = (w[b] ?? 0) + g * k;
      };
      if (s.kind === 'ball') {
        if (s.bones) for (const [b, k] of Object.entries(s.bones)) put(b, k);
        else put(s.bone, 1);
        if (s.hair) flow = V.add(flow, V.mul([s.hair[0], s.hair[1], s.hair[2]], g));
      } else {
        // Between two stretches the bones blend round the station they share.
        const i = Math.min(s.bones.length - 1, Math.floor(out.u)), f = out.u - i, m = s.mix ?? 0.38;
        const prev = i > 0 && f < m ? 0.5 * (1 - smooth(0, m, f)) : 0;
        const next = i < s.bones.length - 1 && f > 1 - m ? 0.5 * smooth(1 - m, 1, f) : 0;
        if (prev) put(s.bones[i - 1], prev);
        if (next) put(s.bones[i + 1], next);
        put(s.bones[i], 1 - prev - next);
        flow = V.add(flow, V.mul(out.T, g * s.flow));
      }
    }
    flow[0] *= sx;
    return { w, flow: V.norm(flow) };
  }
}

// ------------------------------------------------------------------ skin → triangles (surface nets)

/** The skin of a sculpt as { pos, idx }: one vertex in every cell of size `h` it passes through, settled onto it. */
export function surface(S, box, h) {
  const B = 8;
  const lo = box[0];
  const nx = Math.ceil((box[1][0] - lo[0]) / h / B) * B, ny = Math.ceil((box[1][1] - lo[1]) / h / B) * B, nz = Math.ceil((box[1][2] - lo[2]) / h / B) * B;
  const key = (i, j, k) => i + (nx + 1) * (j + (ny + 1) * k);
  const val = new Map();
  const blocks = [];
  const half = (B * h) / 2 * Math.sqrt(3);
  for (let k = 0; k < nz; k += B) for (let j = 0; j < ny; j += B) for (let i = 0; i < nx; i += B) {
    const near = S.near(lo[0] + (i + B / 2) * h, lo[1] + (j + B / 2) * h, lo[2] + (k + B / 2) * h, half);
    if (!near) continue;
    blocks.push([i, j, k, near]);
    for (let c = 0; c <= B; c++) for (let b = 0; b <= B; b++) for (let a = 0; a <= B; a++) {
      const K = key(i + a, j + b, k + c);
      if (!val.has(K)) val.set(K, S.d(lo[0] + (i + a) * h, lo[1] + (j + b) * h, lo[2] + (k + c) * h, near));
    }
  }
  const pos = [], idx = [];
  const cell = new Map();
  const C = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
  const E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  for (const [bi, bj, bk, near] of blocks) for (let k = bk; k < bk + B; k++) for (let j = bj; j < bj + B; j++) for (let i = bi; i < bi + B; i++) {
    const v = C.map(([a, b, c]) => val.get(key(i + a, j + b, k + c)) ?? 1);
    const neg = v.filter((q) => q < 0).length;
    if (neg === 0 || neg === 8) continue;
    let p = [0, 0, 0], n = 0;
    for (const [a, b] of E) {
      if (v[a] < 0 === v[b] < 0) continue;
      const t = v[a] / (v[a] - v[b]);
      p = V.add(p, V.lerp(C[a], C[b], t));
      n++;
    }
    p = [lo[0] + (i + p[0] / n) * h, lo[1] + (j + p[1] / n) * h, lo[2] + (k + p[2] / n) * h];
    const q = S.settle(p, 2, near);
    if (V.len(V.sub(p, q)) < h) p = q;
    cell.set(key(i, j, k), pos.length / 3);
    pos.push(...p);
  }
  const quad = (a, b, c, d, flip) => {
    if (a === undefined || b === undefined || c === undefined || d === undefined) return;
    if (flip) idx.push(a, c, b, b, c, d);
    else idx.push(a, b, c, b, d, c);
  };
  for (const [bi, bj, bk] of blocks) for (let k = bk; k < bk + B; k++) for (let j = bj; j < bj + B; j++) for (let i = bi; i < bi + B; i++) {
    const v0 = val.get(key(i, j, k)) < 0;
    const at = (a, b, c) => cell.get(key(i + a, j + b, k + c));
    const vx = val.get(key(i + 1, j, k)), vy = val.get(key(i, j + 1, k)), vz = val.get(key(i, j, k + 1));
    if (vx < 0 !== v0) quad(at(0, -1, -1), at(0, 0, -1), at(0, -1, 0), at(0, 0, 0), !v0);
    if (vy < 0 !== v0) quad(at(-1, 0, -1), at(0, 0, -1), at(-1, 0, 0), at(0, 0, 0), v0);
    if (vz < 0 !== v0) quad(at(-1, -1, 0), at(0, -1, 0), at(-1, 0, 0), at(0, 0, 0), !v0);
  }
  return { pos, idx };
}
