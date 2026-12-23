/**
 * A small position-based cloth solver (XPBD with small steps, one Gauss-Seidel pass a step): particles on the grids
 * of flat pattern pieces, stretch and shear springs with the pattern's lengths, bending springs over two and four
 * cells, collisions with signed distance fields (the trunk, each arm swung about its shoulder, cloth already
 * settled under this one), friction, self collision by hashing, and pins that may move with time.
 * Plain loops over typed arrays and a seeded random: the same input always gives the same cloth.
 */
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class Cloth {
  constructor() {
    this.x = [];
    this.pat = [];
    this.border = [];
    this.part = [];
    this.piece = [];
    this.con = []; // i, j, rest, k
    this.tri = [];
    // Pattern coordinates, border distance and part per triangle corner (a sewn particle has one set per side).
    this.corner = [];
    this.pieces = 0;
  }
  /**
   * A grid of cloth. nu x nv cells; `wrap` joins the last column to the first. at(i, j) = start position;
   * du(j), dv(i, j) = the pattern's cell sizes; id(i, j) may return a particle of an earlier piece to sew onto.
   */
  grid({ nu, nv, wrap = false, at, du, dv, pat, border, part = 0, id, bend = 0.05, bend2 = 0.02, shear = 0.25, stretch = 1, outward }) {
    const piece = this.pieces++;
    const cols = wrap ? nu : nu + 1;
    const ids = new Int32Array(cols * (nv + 1));
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i < cols; i++) {
        const known = id?.(i, j) ?? -1;
        if (known >= 0) {
          ids[i + cols * j] = known;
          continue;
        }
        ids[i + cols * j] = this.x.length;
        this.x.push(at(i, j));
        this.pat.push(pat ? pat(i, j) : [i * du(j), j * dv(i, j)]);
        this.border.push(border ? border(i, j) : 9);
        this.part.push(typeof part === 'function' ? part(i, j) : part);
        this.piece.push(piece);
      }
    const P = (i, j) => ids[(wrap ? ((i % nu) + nu) % nu : i) + cols * j];
    const has = (i, j) => (wrap || (i >= 0 && i <= nu)) && j >= 0 && j <= nv;
    const link = (i, j, a, b, rest, k) => {
      if (k > 0 && has(a, b)) this.con.push(P(i, j), P(a, b), rest, k);
    };
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i < cols; i++) {
        link(i, j, i + 1, j, du(j), stretch);
        link(i, j, i, j + 1, dv(i, j), stretch);
        const jm = Math.min(nv, j + 1);
        const diag = Math.hypot((du(j) + du(jm)) / 2, dv(i, j));
        link(i, j, i + 1, j + 1, diag, shear);
        link(i + 1 > nu && !wrap ? i : i + 1, j, i + 1 > nu && !wrap ? -9 : i, j + 1, diag, shear);
        link(i, j, i + 2, j, 2 * du(j), bend);
        link(i, j, i, j + 2, 2 * dv(i, j), bend);
        link(i, j, i + 4, j, 4 * du(j), bend2);
        link(i, j, i, j + 4, 4 * dv(i, j), bend2);
      }
    // Wind the triangles to look outward (a vote).
    const quads = [];
    const attr = (i, j) => [...(pat ? pat(i, j) : [i * du(j), j * dv(i, j)]), border ? border(i, j) : 9, typeof part === 'function' ? part(i, j) : part];
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) quads.push([P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1), [attr(i, j), attr(i + 1, j), attr(i + 1, j + 1), attr(i, j + 1)]]);
    let vote = 0;
    for (const q of quads) {
      const [a, b, c] = [this.x[q[0]], this.x[q[1]], this.x[q[2]]];
      const e = b.map((v, k) => v - a[k]), f = c.map((v, k) => v - a[k]);
      const n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]];
      const o = outward ? outward(a) : [a[0], 0, a[2]];
      vote += n[0] * o[0] + n[1] * o[1] + n[2] * o[2];
    }
    quads.forEach((q, k) => {
      const r = vote < 0 ? [0, 3, 2, 1] : [0, 1, 2, 3];
      // Alternate the diagonals.
      for (const c of k & 1 ? [0, 1, 2, 0, 2, 3] : [0, 1, 3, 1, 2, 3]) {
        this.tri.push(q[r[c]]);
        this.corner.push(q[4][r[c]]);
      }
    });
    return P;
  }
}

/** Runs the cloth; opt: { frames, sub, fields: [{sdf, joint?, angle?(t), side?}], pins: Map(i -> (t) => [x,y,z]), hooks: [(x, t, k)], thick, self, friction, damp } */
export function simulate(cloth, opt) {
  const n = cloth.x.length;
  const sub = opt.sub ?? 12;
  const dt = 1 / 60 / sub;
  const x = new Float64Array(n * 3);
  cloth.x.forEach((p, i) => x.set(p, i * 3));
  const p = Float64Array.from(x);
  const w = new Float32Array(n).fill(1);
  const nc = cloth.con.length / 4;
  const A = new Int32Array(nc), B = new Int32Array(nc), L = new Float32Array(nc), K = new Float32Array(nc);
  for (let c = 0; c < nc; c++) {
    A[c] = cloth.con[c * 4];
    B[c] = cloth.con[c * 4 + 1];
    L[c] = cloth.con[c * 4 + 2];
    K[c] = cloth.con[c * 4 + 3];
  }
  const linked = new Set();
  for (let c = 0; c < nc; c++) linked.add(Math.min(A[c], B[c]) * n + Math.max(A[c], B[c]));
  const pins = [...(opt.pins ?? new Map())];
  const thick = opt.thick ?? 0.005;
  const mu = opt.friction ?? 0.25;
  const self = opt.self ?? 0.008;
  const g = [0, 0, 0];
  let pairs = new Int32Array(0), np = 0;
  const cell = self * 1.6;
  const H = 1 << 16;
  const head = new Int32Array(H), next = new Int32Array(n);
  const hash = (a, b, c) => ((a * 73856093) ^ (b * 19349663) ^ (c * 83492791)) & (H - 1);
  const findPairs = () => {
    head.fill(-1);
    np = 0;
    const out = [];
    for (let i = 0; i < n; i++) {
      const a = Math.floor(x[i * 3] / cell), b = Math.floor(x[i * 3 + 1] / cell), c = Math.floor(x[i * 3 + 2] / cell);
      for (let dx = -1; dx <= 1; dx++)
        for (let dy = -1; dy <= 1; dy++)
          for (let dz = -1; dz <= 1; dz++)
            for (let j = head[hash(a + dx, b + dy, c + dz)]; j >= 0; j = next[j]) {
              const d2 = (x[i * 3] - x[j * 3]) ** 2 + (x[i * 3 + 1] - x[j * 3 + 1]) ** 2 + (x[i * 3 + 2] - x[j * 3 + 2]) ** 2;
              if (d2 > cell * cell) continue;
              if (cloth.piece[i] === cloth.piece[j] && Math.hypot(cloth.pat[i][0] - cloth.pat[j][0], cloth.pat[i][1] - cloth.pat[j][1]) < self * 2.5) continue;
              if (linked.has(Math.min(i, j) * n + Math.max(i, j))) continue;
              out.push(i, j);
            }
      const h = hash(a, b, c);
      next[i] = head[h];
      head[h] = i;
    }
    pairs = Int32Array.from(out);
    np = out.length / 2;
  };
  const frames = opt.frames ?? 240;
  const vmax = (opt.vmax ?? 3) * dt;
  for (let f = 0; f < frames; f++) {
    for (let q = 0; q < sub; q++) {
      const t = f / 60 + q * dt;
      const damp = Math.max(0, 1 - (typeof opt.damp === 'function' ? opt.damp(t) : opt.damp ?? 2) * dt);
      const G = -9.8 * dt * dt;
      for (let i = 0; i < n * 3; i += 3) {
        let vx = (x[i] - p[i]) * damp, vy = (x[i + 1] - p[i + 1]) * damp + G, vz = (x[i + 2] - p[i + 2]) * damp;
        const l = Math.hypot(vx, vy, vz);
        if (l > vmax) {
          vx *= vmax / l;
          vy *= vmax / l;
          vz *= vmax / l;
        }
        p[i] = x[i];
        p[i + 1] = x[i + 1];
        p[i + 2] = x[i + 2];
        x[i] += vx;
        x[i + 1] += vy;
        x[i + 2] += vz;
      }
      for (const [i, target] of pins) {
        const T = target(t);
        x[i * 3] = p[i * 3] = T[0];
        x[i * 3 + 1] = p[i * 3 + 1] = T[1];
        x[i * 3 + 2] = p[i * 3 + 2] = T[2];
        w[i] = 0;
      }
      // Alternate the sweep's direction, so no side of the cloth is favoured.
      for (let e = 0; e < nc; e++) {
        const c = q & 1 ? nc - 1 - e : e;
        const a = A[c] * 3, b = B[c] * 3;
        const ws = w[A[c]] + w[B[c]];
        if (ws === 0) continue;
        const dx = x[b] - x[a], dy = x[b + 1] - x[a + 1], dz = x[b + 2] - x[a + 2];
        const l = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (l < 1e-9) continue;
        const m = (K[c] * (l - L[c])) / (l * ws);
        const wa = w[A[c]] * m, wb = w[B[c]] * m;
        x[a] += dx * wa;
        x[a + 1] += dy * wa;
        x[a + 2] += dz * wa;
        x[b] -= dx * wb;
        x[b + 1] -= dy * wb;
        x[b + 2] -= dz * wb;
      }
      if (self > 0) {
        if (q % 6 === 0) findPairs();
        for (let k = 0; k < np; k++) {
          const a = pairs[k * 2] * 3, b = pairs[k * 2 + 1] * 3;
          const dx = x[b] - x[a], dy = x[b + 1] - x[a + 1], dz = x[b + 2] - x[a + 2];
          const l2 = dx * dx + dy * dy + dz * dz;
          if (l2 >= self * self || l2 < 1e-12) continue;
          const ws = w[a / 3] + w[b / 3];
          if (ws === 0) continue;
          const l = Math.sqrt(l2);
          const m = (0.6 * (l - self)) / (l * ws);
          for (let c = 0; c < 3; c++) {
            const dd = (c === 0 ? dx : c === 1 ? dy : dz) * m;
            x[a + c] += dd * w[a / 3];
            x[b + c] -= dd * w[b / 3];
          }
        }
      }
      opt.hook?.(x, t, p);
      for (const F of opt.fields) {
        const ang = F.angle ? F.angle(t) : 0;
        const hold = F.friction ?? mu;
        const ca = Math.cos(ang), sa = Math.sin(ang);
        const [jx, jy] = F.joint ?? [0, 0];
        for (let i = 0; i < n * 3; i += 3) {
          if (w[i / 3] === 0) continue;
          let px = x[i], py = x[i + 1];
          if (ang) {
            const rx = px - jx, ry = py - jy;
            px = jx + rx * ca + ry * sa;
            py = jy - rx * sa + ry * ca;
          }
          const d = F.sdf.at(px, py, x[i + 2], g) - thick;
          if (d >= 0) continue;
          const l = Math.hypot(g[0], g[1], g[2]);
          if (l < 1e-9) continue;
          let gx = g[0] / l, gy = g[1] / l;
          const gz = g[2] / l;
          if (ang) {
            const rx = gx;
            gx = rx * ca - gy * sa;
            gy = rx * sa + gy * ca;
          }
          const push = Math.min(-d, 0.004);
          x[i] += gx * push;
          x[i + 1] += gy * push;
          x[i + 2] += gz * push;
          // Friction: hold back the move along the surface.
          let tx = x[i] - p[i], ty = x[i + 1] - p[i + 1], tz = x[i + 2] - p[i + 2];
          const nn = tx * gx + ty * gy + tz * gz;
          tx -= nn * gx;
          ty -= nn * gy;
          tz -= nn * gz;
          x[i] -= tx * hold;
          x[i + 1] -= ty * hold;
          x[i + 2] -= tz * hold;
        }
      }
    }
    if (opt.log && f % 60 === 59) opt.log(`  ${f + 1}/${frames}`);
  }
  return Float32Array.from(x);
}
