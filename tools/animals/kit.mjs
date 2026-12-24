/** Turns a sculpted animal (ox.mjs, mule.mjs, …) into skinned triangles at a few levels of detail. Used by build.mjs. */
import { MeshoptSimplifier } from 'meshoptimizer';
import { Sculpt, V, clamp, smooth, surface } from './sdf.mjs';

/** Fixed colours (pal): their places in COAT_PALETTE of src/npc/animals/coat.ts. */
export const PAL = { horn: 0, hoof: 1, eye: 2, nose: 3, leather: 4, wood: 5, bronze: 6, pad: 7, mouth: 8, beak: 9 };

export function rigOf(A) {
  const list = [];
  for (const [name, parent, at] of A.bones) {
    if (name.includes('#')) for (const [s, k] of [['L', 1], ['R', -1]]) list.push({ name: name.replace('#', s), parent: parent.replace('#', s), at: [at[0] * k, at[1], at[2]] });
    else list.push({ name, parent, at });
  }
  const ix = Object.fromEntries(list.map((b, i) => [b.name, i]));
  return { bones: list.map((b) => ({ name: b.name, parent: b.parent === null ? -1 : ix[b.parent], at: b.at.map((v) => +v.toFixed(4)) })), ix };
}

/** Vertices with everything a corner needs; `tri` holds three of them each. */
class Soup {
  constructor() {
    this.v = [];
    this.idx = [];
  }
  put(v) {
    this.v.push(v);
    return this.v.length - 1;
  }
}

export async function assemble(A, { voxel, tris, seg, strapSeg }) {
  await MeshoptSimplifier.ready;
  const S = new Sculpt(A.shapes);
  const { ix } = rigOf(A);
  const top4 = (w) => {
    const l = Object.entries(w).map(([b, k]) => {
      if (ix[b] === undefined) throw new Error(`no bone ${b}`);
      return [ix[b], k];
    }).sort((a, b) => b[1] - a[1]).slice(0, 4);
    const sum = l.reduce((s, q) => s + q[1], 0) || 1;
    return l.length ? l.map(([b, k]) => [b, k / sum]) : [[0, 1]];
  };

  // ---- the skin, thinned out: small features (the head above all) weigh more than their size.
  const raw = A.raw?.[voxel] ?? surface(S, A.box, voxel);
  (A.raw ??= {})[voxel] = raw;
  const nv = raw.pos.length / 3;
  const pos = new Float32Array(raw.pos);
  const attr = new Float32Array(nv * 6);
  const nrm = [];
  const cache = (A.info ??= {})[voxel] ?? ((A.info[voxel] = []));
  for (let i = 0; i < nv; i++) {
    const p = [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]];
    const c = (cache[i] ??= { n: S.grad(...p, 0.003), paint: A.paint(p, S.grad(...p, 0.003)) });
    nrm.push(c.n);
    const k = A.weight?.(p) ?? 1;
    attr.set([c.n[0], c.n[1], c.n[2], p[0] * (k - 1), p[1] * (k - 1), p[2] * (k - 1)], i * 6);
  }
  const res = MeshoptSimplifier.simplifyWithAttributes(new Uint32Array(raw.idx), pos, 3, attr, 6, [0.012, 0.012, 0.012, 1, 1, 1].map((w, j) => (j < 3 ? w * 2 : w)), null, tris * 3, 1, ['LockBorder'].filter(() => false));
  const idx = res[0];
  const soup = new Soup();

  // Hair charts: planar pieces whose v runs along the hair (body, neck, head, leg), seen from the side, the front/top.
  const axes = Object.values(A.hair.axes);
  const chartOf = (f, n) => {
    let best = 0, b = -1;
    axes.forEach((a, i) => {
      const s = Math.abs(V.dot(f, a)) - Math.abs(V.dot(n, a)) * 0.9;
      if (s > b) ((b = s), (best = i));
    });
    const a = axes[best];
    const side = [1, 0, 0], top = V.norm(V.cross(a, side));
    return best * 2 + (Math.abs(n[0]) >= Math.abs(V.dot(n, top)) ? 0 : 1);
  };
  const uvOf = (p, c) => {
    const a = axes[c >> 1];
    const top = V.norm(V.cross(a, [1, 0, 0]));
    return c & 1 ? [p[0], V.dot(p, a)] : [V.dot(p, top), V.dot(p, a)];
  };
  const made = new Map();
  const vert = (i, c) => {
    const K = i * 32 + c;
    if (made.has(K)) return made.get(K);
    const p = [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]];
    const info = cache[i];
    info.skin ??= S.skin(...p);
    info.ao ??= occlusion(S, p, info.n);
    const m = info.paint;
    const id = soup.put({ p, n: info.n, uv: uvOf(p, c).map((q) => q * (A.fine ?? 1)), w: top4(info.skin.w), dark: m.dark, light: m.light, patch: patches(p, A.fine ?? 1), ao: info.ao, pal: m.pal, rough: m.rough, hair: m.hair });
    made.set(K, id);
    return id;
  };
  for (let t = 0; t < idx.length; t += 3) {
    const v = [idx[t], idx[t + 1], idx[t + 2]];
    let n = [0, 0, 0], f = [0, 0, 0];
    for (const i of v) {
      cache[i].skin ??= S.skin(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
      n = V.add(n, cache[i].n);
      f = V.add(f, cache[i].skin.flow);
    }
    const c = chartOf(V.norm(f), V.norm(n));
    soup.idx.push(vert(v[0], c), vert(v[1], c), vert(v[2], c));
  }

  // ---- what is not skin
  const mirror = (f) => {
    f(1);
    f(-1);
  };
  const kit = {
    S, seg, PAL, ix: (b) => ix[b],
    /** Weights for a named bone, or what the skin has at `p`. */
    grid(rows, cols, at, flip) {
      const id = [];
      for (let i = 0; i <= rows; i++) for (let j = 0; j <= cols; j++) id.push(soup.put(at(i / rows, j / cols)));
      const g = (i, j) => id[i * (cols + 1) + j];
      for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
        const q = [g(i, j), g(i + 1, j), g(i, j + 1), g(i + 1, j + 1)];
        if (flip) soup.idx.push(q[0], q[2], q[1], q[1], q[2], q[3]);
        else soup.idx.push(q[0], q[1], q[2], q[1], q[3], q[2]);
      }
    },
    /** A round tube along stations {p, r}, closed by its last radius: horns, cheek pieces, reins. */
    tube(o) {
      const n = Math.max(2, Math.round((o.st.length - 1) * (seg >= 8 ? 2 : seg >= 5 ? 1 : 0.7)));
      const round = Math.max(3, o.round ?? seg);
      const path = (u) => {
        const f = u * (o.st.length - 1), i = Math.min(o.st.length - 2, Math.floor(f)), t = f - i;
        const g = [o.st[Math.max(0, i - 1)], o.st[i], o.st[i + 1], o.st[Math.min(o.st.length - 1, i + 2)]];
        const c = (h) => 0.5 * (2 * h(g[1]) + (h(g[2]) - h(g[0])) * t + (2 * h(g[0]) - 5 * h(g[1]) + 4 * h(g[2]) - h(g[3])) * t * t + (3 * h(g[1]) - h(g[0]) - 3 * h(g[2]) + h(g[3])) * t ** 3);
        return { p: [0, 1, 2].map((j) => c((q) => q.p[j])), r: Math.max(0.001, c((q) => q.r)) };
      };
      const one = (sx) => {
        const ref = o.ref ?? [0, 0, 1];
        kit.grid(n, round, (u, v) => {
          const { p, r } = path(u);
          const T = V.norm(V.sub(path(Math.min(1, u + 0.01)).p, path(Math.max(0, u - 0.01)).p));
          const X = V.norm(V.cross(ref, T)), Y = V.cross(T, X);
          const a = v * Math.PI * 2;
          const N = V.add(V.mul(X, Math.cos(a)), V.mul(Y, Math.sin(a)));
          const q = V.add(p, V.mul(N, r));
          const m = (e) => [e[0] * sx, e[1], e[2]];
          return { p: m(q), n: m(N), uv: [v * 0.1, u * 0.4], w: o.skin ? top4(S.skin(...m(q)).w) : top4({ [o.bone.replace('#', sx > 0 ? 'L' : 'R')]: 1 }), dark: o.darkFrom === undefined ? (o.dark ?? 0) : smooth(o.darkFrom, 1, u), light: 0, patch: 0, ao: o.ao ?? 1, pal: o.pal, rough: o.rough ?? 0.6, hair: 0 };
        }, sx < 0);
      };
      if (o.both) mirror(one);
      else one(1);
    },
    /** An eyeball with its lid (a cap that turns on the bone `lid`). */
    eye(o) {
      mirror((sx) => {
        const m = (e) => [e[0] * sx, e[1], e[2]];
        const rows = seg >= 8 ? 8 : 4, cols = seg >= 8 ? 12 : 6;
        const c = o.at;
        // Which way it looks: straight out to the side, or a little forward.
        const X = o.out ?? [1, 0, 0], U = o.up, A2 = V.norm(V.sub(o.axis, V.mul(X, V.dot(o.axis, X))));
        const at = (th, ph, r) => V.add(V.mul(X, Math.cos(th) * r), V.add(V.mul(A2, Math.sin(th) * Math.cos(ph) * r), V.mul(U, Math.sin(th) * Math.sin(ph) * r)));
        kit.grid(rows, cols, (u, v) => {
          const e = at(u * 1.75, v * Math.PI * 2, 1);
          // The dark, level bar of the pupil in a brown iris; the white shows only at the corners.
          const along = V.dot(e, A2), high = V.dot(e, U);
          const pupil = 1 - smooth(0.8, 1.25, Math.hypot(along / 0.62, high / 0.42));
          return { p: m(V.add(c, V.mul(e, o.r))), n: m(e), uv: [0, 0], w: top4({ head: 1 }), dark: pupil, light: smooth(0.72, 0.95, Math.abs(along)), patch: 0, ao: 0.9, pal: PAL.eye, rough: 0.06, hair: 0 };
        }, sx > 0);
        if (seg < 8) return;
        // Upper lid, folded back under the brow until the bone turns it down.
        kit.grid(4, 8, (u, v) => {
          const a = (0.62 + u * 1.25) * 1, b = (v - 0.5) * Math.PI * 0.98;
          const e = V.add(V.mul(A2, Math.sin(b)), V.add(V.mul(U, Math.cos(b) * Math.sin(a)), V.mul(X, Math.cos(b) * Math.cos(a))));
          return { p: m(V.add(c, V.mul(e, o.r * 1.09))), n: m(e), uv: [v * 0.05, u * 0.04], w: top4({ lid: 1 }), dark: 1, light: 0, patch: 0, ao: 0.7, pal: -1, rough: 0.7, hair: 0.5 };
        }, sx < 0);
      });
    },
    /**
     * A strap laid on the skin: `path(u)` gives a place outside and the way in to the skin; the band is `width` wide
     * across the path. `loop` closes it.
     */
    strap(o) {
      const n = Math.max(6, Math.round(o.n * (strapSeg ?? 1)));
      const pts = [];
      for (let i = 0; i <= n; i++) {
        const { from, dir } = o.path(i / n);
        const hit = S.cast(from, dir, o.reach ?? 1.4);
        if (!hit) continue;
        const g = S.grad(...hit, 0.012);
        pts.push({ p: hit, n: g });
      }
      if (pts.length < 3) throw new Error(`strap ${o.name} misses the animal`);
      const lay = o.thick ?? 0.007;
      const prof = [[-1, 0], [-0.9, 1], [0.9, 1], [1, 0]];
      const at = (i, j) => {
        const q = pts[i];
        const a = pts[o.loop && i === 0 ? pts.length - 2 : Math.max(0, i - 1)], b = pts[o.loop && i === pts.length - 1 ? 1 : Math.min(pts.length - 1, i + 1)];
        const T = V.norm(V.sub(b.p, a.p));
        const X = V.norm(V.cross(q.n, T));
        const [s, h] = prof[j];
        const e = V.add(q.p, V.add(V.mul(X, (s * o.width) / 2), V.mul(q.n, h * lay + 0.002)));
        const N = h ? V.norm(V.add(q.n, V.mul(X, s * 0.35))) : V.mul(X, s);
        // The weights of the skin under the middle of the band: it does not tear off its animal.
        return { p: e, n: N, uv: [s * o.width, i * 0.05], w: o.bone ? top4({ [o.bone]: 1 }) : (q.w ??= top4(S.skin(...q.p).w)), dark: o.dark ?? 0, light: 0, patch: 0, ao: h ? 1 : 0.6, pal: o.pal ?? PAL.leather, rough: 0.6, hair: 0 };
      };
      kit.grid(pts.length - 1, 3, (u, v) => at(Math.round(u * (pts.length - 1)), Math.round(v * 3)), o.flip);
      return pts;
    },
  };
  A.extras?.(kit);
  const bare = soup.idx.length;
  A.harness?.(kit);
  return { v: soup.v, idx: soup.idx, bare, error: res[1] };
}

/** How open the place is to the sky and round about (1 open, 0 shut in): soft shade under the belly and between the legs. */
function occlusion(S, p, n) {
  let o = 0, m = 0;
  for (const [a, b] of [[0, 0], [0.8, 0], [0.8, 2.09], [0.8, 4.19]]) {
    const t = V.norm(V.cross(Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], n)), bt = V.cross(n, t);
    const d = V.norm(V.add(V.mul(n, Math.cos(a)), V.add(V.mul(t, Math.sin(a) * Math.cos(b)), V.mul(bt, Math.sin(a) * Math.sin(b)))));
    for (const r of [0.02, 0.06, 0.14, 0.28]) {
      const q = V.add(p, V.mul(d, r));
      o += clamp((r * 0.75 - S.d(...q)) / r) / (1 + r * 3);
      m += 1 / (1 + r * 3);
    }
  }
  const ground = smooth(0.6, 0, p[1]) * 0.12 + smooth(-0.2, -1, n[1]) * 0.12;
  return clamp(1 - (o / m) * 0.95 - ground, 0.15, 1);
}

/** A slow field over the body, about even in 0–1: where a pied coat has its patches (coat.ts draws the line). */
function patches([x, y, z], k) {
  const a = x * k, b = y * k, c = z * k;
  const f = Math.sin(a * 5.1 + b * 2.3 + 1.1) + Math.sin(c * 6.3 - b * 3.1 + 0.4) + 0.7 * Math.sin(b * 7.7 + c * 3.7 + a * 4.1 + 2.2);
  return clamp(0.5 + f * 0.24);
}
