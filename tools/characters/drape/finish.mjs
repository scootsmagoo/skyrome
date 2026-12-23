/** From settled cloth to game meshes: smoothing, occlusion, levels of detail, turned hems and the packed GLB. */
import { writeFileSync } from 'node:fs';
import { MeshoptSimplifier } from 'three/examples/jsm/libs/meshopt_simplifier.module.js';
import { rng } from './solver.mjs';

function normals(position, index) {
  const n = new Float32Array(position.length);
  for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = [index[t] * 3, index[t + 1] * 3, index[t + 2] * 3];
    const e = [0, 1, 2].map((k) => position[b + k] - position[a + k]);
    const f = [0, 1, 2].map((k) => position[c + k] - position[a + k]);
    const m = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]];
    for (const v of [a, b, c]) for (let k = 0; k < 3; k++) n[v + k] += m[k];
  }
  for (let i = 0; i < n.length; i += 3) {
    const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1;
    for (let k = 0; k < 3; k++) n[i + k] /= l;
  }
  return n;
}

function neighbours(count, tri) {
  const nb = Array.from({ length: count }, () => new Set());
  const edge = new Map();
  for (let t = 0; t < tri.length; t += 3)
    for (let k = 0; k < 3; k++) {
      const a = tri[t + k], b = tri[t + ((k + 1) % 3)];
      nb[a].add(b);
      nb[b].add(a);
      const key = Math.min(a, b) * 1e6 + Math.max(a, b);
      edge.set(key, (edge.get(key) ?? 0) + 1);
    }
  const rim = Array.from({ length: count }, () => null);
  for (const [key, c] of edge) {
    if (c !== 1) continue;
    const a = Math.floor(key / 1e6), b = key % 1e6;
    (rim[a] ??= []).push(b);
    (rim[b] ??= []).push(a);
  }
  return { nb, rim };
}

/** Taubin smoothing: takes out waves of a cell or two and keeps the folds. Hems are smoothed along themselves. */
function taubin(x, tri, count, passes) {
  const { nb, rim } = neighbours(count, tri);
  const step = (f) => {
    const y = Float32Array.from(x);
    for (let i = 0; i < count; i++) {
      const L = rim[i] ?? [...nb[i]];
      if (!L.length) continue;
      for (let k = 0; k < 3; k++) {
        let s = 0;
        for (const j of L) s += x[j * 3 + k];
        y[i * 3 + k] += (s / L.length - x[i * 3 + k]) * f;
      }
    }
    x.set(y);
  };
  for (let p = 0; p < passes; p++) {
    step(0.5);
    step(-0.52);
  }
}

/** Cloth settled with the arms `deg` out: turned back about the shoulders by the share of the arm in the skin under it. */
function lowerArms(x, tri, n, body, deg, TriGrid) {
  const posed = Float32Array.from(body.pos);
  const turn = (p, i, w, a) => {
    const sx = p[i] > 0 ? 1 : -1;
    const J = body.J[sx > 0 ? 'upperArmL' : 'upperArmR'];
    const c = Math.cos(sx * a * w), s = Math.sin(sx * a * w);
    const dx = p[i] - J[0], dy = p[i + 1] - J[1];
    p[i] = J[0] + dx * c - dy * s;
    p[i + 1] = J[1] + dx * s + dy * c;
  };
  const a = (deg * Math.PI) / 180;
  for (let v = 0; v < body.arm.length; v++) turn(posed, v * 3, body.arm[v], a);
  const grid = new TriGrid(posed, body.index, 0.03);
  const hit = { tri: 0, u: 0, v: 0, d2: 0 };
  let w = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    grid.nearest(x[i * 3], x[i * 3 + 1], x[i * 3 + 2], 0.6, hit);
    const [p, q, r] = [0, 1, 2].map((k) => body.arm[body.index[hit.tri * 3 + k]]);
    w[i] = p * (1 - hit.u - hit.v) + q * hit.u + r * hit.v;
  }
  const { nb } = neighbours(n, tri);
  for (let k = 0; k < 12; k++) w = w.map((v, i) => (nb[i].size ? 0.5 * v + (0.5 * [...nb[i]].reduce((s, j) => s + w[j], 0)) / nb[i].size : v));
  for (let i = 0; i < n; i++) turn(x, i * 3, w[i], -a);
}

export const finish = {
  /** The settled cloth as a mesh: one vertex per particle and pattern position (sewn seams split). */
  settle(cloth, x, g, layers, body, unpose, TriGrid) {
    const n = x.length / 3;
    taubin(x, cloth.tri, n, g.smooth ?? 4);
    // Smoothing may have drawn a fold into what lies under it.
    const q = [0, 0, 0];
    for (let i = 0; i < n; i++) {
      const d = layers.at(x[i * 3], x[i * 3 + 1], x[i * 3 + 2], q) - (g.gap ?? 0.004);
      const l = Math.hypot(...q);
      if (d < 0 && l > 1e-9) for (let k = 0; k < 3; k++) x[i * 3 + k] -= (q[k] / l) * Math.max(d, -0.01);
    }
    if (unpose) {
      lowerArms(x, cloth.tri, n, body, unpose, TriGrid);
      // Turned back with the arm, the cloth at the sides went into the ribs: out of them again, its neighbours with it.
      const trunk = body.trunk();
      const { nb } = neighbours(n, cloth.tri);
      for (let pass = 0; pass < 6; pass++) {
        let push = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) {
          const d = trunk.at(x[i * 3], x[i * 3 + 1], x[i * 3 + 2], q) - (g.gap ?? 0.004) - 0.004;
          const l = Math.hypot(...q);
          if (d < 0 && l > 1e-9) for (let k = 0; k < 3; k++) push[i * 3 + k] = (-q[k] / l) * d;
        }
        const own = push;
        for (let r = 0; r < 3; r++) {
          const next = Float32Array.from(push);
          for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) {
            let m = 0;
            for (const j of nb[i]) m += push[j * 3 + k];
            m = (m / (nb[i].size || 1)) * 0.9;
            if (Math.abs(m) > Math.abs(next[i * 3 + k])) next[i * 3 + k] = m;
          }
          push = next;
        }
        for (let i = 0; i < x.length; i++) x[i] += Math.abs(own[i]) > 0 ? own[i] : push[i];
      }
    }
    const nrm = normals(x, cloth.tri);
    const map = new Map();
    const position = [], normal = [], uv = [], border = [], part = [], weld = [];
    const index = cloth.tri.map((v, t) => {
      const c = cloth.corner[t];
      const key = `${v}|${c[0].toFixed(4)}|${c[1].toFixed(4)}`;
      let i = map.get(key);
      if (i === undefined) {
        map.set(key, (i = weld.length));
        weld.push(v);
        position.push(x[v * 3], x[v * 3 + 1], x[v * 3 + 2]);
        normal.push(nrm[v * 3], nrm[v * 3 + 1], nrm[v * 3 + 2]);
        uv.push(c[0], c[1]);
        border.push(c[2]);
        part.push(c[3]);
      }
      return i;
    });
    return { position: Float32Array.from(position), normal: Float32Array.from(normal), uv, border, part, weld, index: Uint32Array.from(index) };
  },

  /** Two settled meshes as one garment (the toga's wrap and its mantle). */
  join(a, b) {
    const n = a.position.length / 3, w = Math.max(...a.weld) + 1;
    return {
      position: Float32Array.from([...a.position, ...b.position]), normal: Float32Array.from([...a.normal, ...b.normal]),
      uv: [...a.uv, ...b.uv], border: [...a.border, ...b.border], part: [...a.part, ...b.part],
      weld: [...a.weld, ...b.weld.map((v) => v + w)], index: Uint32Array.from([...a.index, ...Array.from(b.index, (i) => i + n)]),
    };
  },

  /** Occlusion by the garment itself, the body and what is worn under it: cosine-weighted rays, the lighter face. */
  occlusion(m, body, under, TriGrid, rays = 40, dist = 0.22) {
    const pos = [], idx = [];
    const add = (p, ix) => {
      const base = pos.length / 3;
      for (const v of p) pos.push(v);
      for (const i of ix) idx.push(i + base);
    };
    add(m.position, m.index);
    add(body.pos, body.trunkIndex);
    for (const u of under) add(u.position, u.index);
    const grid = new TriGrid(Float32Array.from(pos), Uint32Array.from(idx), 0.03);
    const r = rng(7);
    const D = Array.from({ length: rays }, () => {
      const a = r(), f = r() * Math.PI * 2;
      return [Math.sqrt(a) * Math.cos(f), Math.sqrt(a) * Math.sin(f), Math.sqrt(1 - a)];
    });
    const count = m.position.length / 3;
    const ao = new Float32Array(count);
    for (let v = 0; v < count; v++) {
      const N = [m.normal[v * 3], m.normal[v * 3 + 1], m.normal[v * 3 + 2]];
      let t = Math.abs(N[1]) > 0.9 ? [1, 0, 0] : [-N[2], 0, N[0]];
      const l = Math.hypot(...t) || 1;
      t = t.map((q) => q / l);
      const b = [N[1] * t[2] - N[2] * t[1], N[2] * t[0] - N[0] * t[2], N[0] * t[1] - N[1] * t[0]];
      let hit = 0;
      for (const d of D) {
        const e = [0, 1, 2].map((k) => t[k] * d[0] + b[k] * d[1] + N[k] * d[2]);
        const h = grid.raycast(m.position[v * 3] + N[0] * 0.004, m.position[v * 3 + 1] + N[1] * 0.004, m.position[v * 3 + 2] + N[2] * 0.004, ...e, dist);
        if (h >= 0) hit += 1 - 0.6 * (h / dist);
      }
      ao[v] = 1 - hit / rays;
    }
    return ao;
  },

  async lods(id, m, g, body, under, TriGrid) {
    await MeshoptSimplifier.ready;
    const count = m.position.length / 3;
    if (id === 'palla') smoothBack(m, body);
    const ao = this.occlusion(m, body, under, TriGrid);
    // One value per particle, softened over the cloth.
    const W = Math.max(...m.weld) + 1;
    const tri = m.index.length ? Array.from(m.index, (i) => m.weld[i]) : [];
    let a = new Float32Array(W);
    for (let v = 0; v < count; v++) a[m.weld[v]] = ao[v];
    const { nb } = neighbours(W, tri);
    for (let p = 0; p < 2; p++) a = a.map((x, i) => (nb[i].size ? 0.5 * x + (0.5 * [...nb[i]].reduce((s, j) => s + a[j], 0)) / nb[i].size : x));
    for (let v = 0; v < count; v++) ao[v] = a[m.weld[v]];
    // Two waves up the hanging cloth keep a vertex every hand's breadth of a skirt: a knee has to lift the cloth where it
    // is, and a triangle as tall as the skirt stood up through the mantle over it.
    const attr = new Float32Array(count * 6);
    for (let v = 0; v < count; v++) {
      const y = m.position[v * 3 + 1];
      const hang = Math.min(1, Math.max(0, (1 - y) / 0.15));
      const w = (y * 2 * Math.PI) / 0.4;
      attr.set([m.normal[v * 3], m.normal[v * 3 + 1], m.normal[v * 3 + 2], ao[v], hang * Math.sin(w), hang * Math.cos(w)], v * 6);
    }
    const out = [];
    for (let k = 0; k < 3; k++) {
      const [ix, err] = MeshoptSimplifier.simplifyWithAttributes(m.index, m.position, 3, attr, 6, [0.012, 0.012, 0.012, 0.006, 0.02, 0.02].map((v) => v * (k === 2 ? 0.5 : 1)), null, g.tris[k] * 3, 1, ['ErrorAbsolute']);
      out.push({ name: `${id}_lod${k}`, ...compact(m, ao, ix, k < 2 ? (g.rim ?? 0.005) : 0) });
      if (k === 2 && !g.over) clearSkin(out[k], body.coarse(k), TriGrid, body.L.belt + 0.12);
      console.log(`  ${id} lod${k}: ${out[k].index.length / 3} triangles, ${out[k].position.length / 3} vertices, error ${(err * 1000).toFixed(1)} mm`);
    }
    return out;
  },
};

/** A knot of the bloused tunic under a mantle stands out in its back as a button: the back below the shoulders is evened out along its normals. */
function smoothBack(m, body, passes = 40) {
  const { L } = body;
  const W = Math.max(...m.weld) + 1;
  const { nb } = neighbours(W, Array.from(m.index, (i) => m.weld[i]));
  const P = new Float64Array(W * 3), N = new Float64Array(W * 3);
  m.weld.forEach((w, v) => {
    for (let k = 0; k < 3; k++) {
      P[w * 3 + k] = m.position[v * 3 + k];
      N[w * 3 + k] = m.normal[v * 3 + k];
    }
  });
  const ramp = (a, b, x) => Math.min(1, Math.max(0, (x - a) / (b - a)));
  const keep = Float64Array.from({ length: W }, (_, i) => {
    const [x, y] = [P[i * 3], P[i * 3 + 1]];
    return ramp(L.belt - 0.02, L.belt + 0.08, y) * ramp(L.shoulder - 0.05, L.shoulder - 0.13, y) * ramp(0.17, 0.11, Math.abs(x)) * (P[i * 3 + 2] < body.axis(y) ? 1 : 0);
  });
  for (let pass = 0; pass < passes; pass++) {
    const Q = Float64Array.from(P);
    for (let i = 0; i < W; i++) {
      if (!keep[i] || !nb[i].size) continue;
      let d = 0;
      for (const j of nb[i]) for (let k = 0; k < 3; k++) d += (Q[j * 3 + k] - Q[i * 3 + k]) * N[i * 3 + k];
      for (let k = 0; k < 3; k++) P[i * 3 + k] += N[i * 3 + k] * (d / nb[i].size) * 0.6 * keep[i];
    }
  }
  const moved = new Float32Array(m.position);
  m.weld.forEach((w, v) => {
    if (keep[w]) for (let k = 0; k < 3; k++) moved[v * 3 + k] = P[w * 3 + k];
  });
  m.position = moved;
  m.normal = Float32Array.from(m.normal);
  const nn = new Float64Array(W * 3);
  for (let t = 0; t < m.index.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => m.weld[m.index[t + k]] * 3);
    const [ux, uy, uz, vx, vy, vz] = [P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2], P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]];
    for (const q of [a, b, c]) {
      nn[q] += uy * vz - uz * vy;
      nn[q + 1] += uz * vx - ux * vz;
      nn[q + 2] += ux * vy - uy * vx;
    }
  }
  m.weld.forEach((w, v) => {
    if (!keep[w]) return;
    const l = Math.hypot(nn[w * 3], nn[w * 3 + 1], nn[w * 3 + 2]) || 1;
    const q = [0, 1, 2].map((k) => m.normal[v * 3 + k] * (1 - keep[w]) + (nn[w * 3 + k] / l) * keep[w]);
    const r = Math.hypot(...q) || 1;
    for (let k = 0; k < 3; k++) m.normal[v * 3 + k] = q[k] / r;
  });
}

/**
 * Far cloth and far skin are both a few big triangles, and a flat back cut through a round one in patches: wherever the
 * middle of a skin triangle or edge stands in front of the cloth, the cloth's triangle there moves out over it (from the
 * ribs up: the belt and the skirt stand off as they are).
 */
function clearSkin(o, skin, TriGrid, above, gap = 0.004) {
  const same = new Map();
  const at = [];
  for (let v = 0; v < o.position.length / 3; v++) {
    const k = [0, 1, 2].map((c) => Math.round(o.position[v * 3 + c] * 1e4)).join();
    if (!same.has(k)) same.set(k, []);
    same.get(k).push(v);
    at.push(same.get(k));
  }
  const S = [];
  for (let t = 0; t < skin.index.length; t += 3) {
    const P = [0, 1, 2].map((k) => skin.pos.subarray(skin.index[t + k] * 3, skin.index[t + k] * 3 + 3));
    for (const w of [[1, 0, 0], [0, 1, 0], [0, 0, 1], [0.5, 0.5, 0], [0, 0.5, 0.5], [0.5, 0, 0.5], [1 / 3, 1 / 3, 1 / 3]]) S.push([0, 1, 2].map((c) => w[0] * P[0][c] + w[1] * P[1][c] + w[2] * P[2][c]));
  }
  const hit = { tri: -1, u: 0, v: 0, d2: 0 };
  for (let pass = 0; pass < 6; pass++) {
    const pos = Float32Array.from(o.position);
    const grid = new TriGrid(pos, Uint32Array.from(o.index), 0.04);
    const move = new Map();
    for (const p of S) {
      if (p[1] < above || !grid.nearest(...p, 0.03, hit)) continue;
      const q = [0, 1, 2].map((k) => o.index[hit.tri * 3 + k]);
      const w = [1 - hit.u - hit.v, hit.u, hit.v];
      const N = [0, 1, 2].map((c) => w[0] * o.normal[q[0] * 3 + c] + w[1] * o.normal[q[1] * 3 + c] + w[2] * o.normal[q[2] * 3 + c]);
      const l = Math.hypot(...N) || 1;
      const d = [0, 1, 2].map((c) => p[c] - (w[0] * pos[q[0] * 3 + c] + w[1] * pos[q[1] * 3 + c] + w[2] * pos[q[2] * 3 + c]));
      const out = (d[0] * N[0] + d[1] * N[1] + d[2] * N[2]) / l;
      // Beside the cloth's edge the skin is bare, not in front of it.
      if (out + gap <= 0 || (out > 0 && out < 0.7 * Math.hypot(...d))) continue;
      const ww = w[0] ** 2 + w[1] ** 2 + w[2] ** 2;
      for (let k = 0; k < 3; k++) {
        const m = ((out + gap) * w[k]) / ww;
        const id = at[q[k]];
        if (m > (move.get(id)?.m ?? 0)) move.set(id, { m, N: N.map((x) => x / l) });
      }
    }
    if (!move.size) break;
    for (const [vs, { m, N }] of move) for (const v of vs) for (let c = 0; c < 3; c++) o.position[v * 3 + c] += Math.min(m, 0.02) * N[c];
  }
}

/** The vertices in use, and along every free edge a narrow strip turned back under the cloth (the hem). */
function compact(m, ao, ix, rim) {
  const map = new Map();
  const o = { position: [], normal: [], uv: [], border: [], ao: [], part: [], rim: [], index: [] };
  const push = (v, back) => {
    for (let k = 0; k < 3; k++) {
      o.position.push(m.position[v * 3 + k] - (back ? m.normal[v * 3 + k] * rim : 0));
      o.normal.push(m.normal[v * 3 + k]);
    }
    o.uv.push(m.uv[v * 2], m.uv[v * 2 + 1]);
    o.border.push(m.border[v]);
    o.ao.push(ao[v] * (back ? 0.7 : 1));
    o.part.push(m.part[v]);
    o.rim.push(back ? 1 : 0);
    return o.part.length - 1;
  };
  for (const v of ix) {
    if (!map.has(v)) map.set(v, push(v, false));
    o.index.push(map.get(v));
  }
  if (rim > 0) {
    const n = new Map();
    for (let t = 0; t < ix.length; t += 3)
      for (let k = 0; k < 3; k++) {
        const a = ix[t + k], b = ix[t + ((k + 1) % 3)];
        const wa = m.weld[a], wb = m.weld[b];
        const key = Math.min(wa, wb) * 1e6 + Math.max(wa, wb);
        const e = n.get(key);
        if (e) e.c++;
        else n.set(key, { c: 1, a, b });
      }
    const back = new Map();
    const B = (v) => {
      if (!back.has(m.weld[v])) back.set(m.weld[v], push(v, true));
      return back.get(m.weld[v]);
    };
    for (const e of n.values()) {
      if (e.c !== 1) continue;
      const a = map.get(e.a), b = map.get(e.b), c = B(e.b), d = B(e.a);
      o.index.push(b, a, d, b, d, c);
    }
  }
  return o;
}

/** Units of the packed positions and pattern coordinates (baked.ts reads the same). */
export const PACK = { pos: 16384, pat: 8 };

/** A plain GLB with packed attributes (KHR_mesh_quantization): 24 bytes a vertex instead of 48. */
export function writeGlb(path, meshes) {
  const json = { asset: { version: '2.0', generator: 'skyrome drape' }, extensionsUsed: ['KHR_mesh_quantization'], extensionsRequired: ['KHR_mesh_quantization'], scene: 0, scenes: [{ nodes: [] }], nodes: [], meshes: [], accessors: [], bufferViews: [], buffers: [{ byteLength: 0 }] };
  const parts = [];
  let off = 0;
  const view = (arr, stride, target) => {
    const b = Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength);
    json.bufferViews.push({ buffer: 0, byteOffset: off, byteLength: b.length, ...(stride ? { byteStride: stride } : {}), target });
    parts.push(b);
    off += b.length;
    if (off % 4) {
      parts.push(Buffer.alloc(4 - (off % 4)));
      off += 4 - (off % 4);
    }
    return json.bufferViews.length - 1;
  };
  const acc = (v, componentType, type, count, extra = {}) => json.accessors.push({ bufferView: v, componentType, type, count, ...extra }) - 1;
  const c01 = (v) => Math.min(1, Math.max(0, v));
  for (const m of meshes) {
    const n = m.part.length;
    const pos = new Int16Array(n * 4), nor = new Int8Array(n * 4), uv = new Uint16Array(n * 2), at = new Uint16Array(n * 2), pt = new Uint8Array(n * 4);
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < 3; k++) {
        const p = Math.round(m.position[i * 3 + k] * PACK.pos);
        pos[i * 4 + k] = p;
        lo[k] = Math.min(lo[k], p);
        hi[k] = Math.max(hi[k], p);
        nor[i * 4 + k] = Math.round(m.normal[i * 3 + k] * 127);
      }
      for (let k = 0; k < 2; k++) uv[i * 2 + k] = Math.round(c01(m.uv[i * 2 + k] / PACK.pat) * 65535);
      at[i * 2] = Math.round(c01(m.border[i] / PACK.pat) * 65535);
      at[i * 2 + 1] = Math.round(c01(m.ao[i]) * 65535);
      pt[i * 4] = m.part[i];
      pt[i * 4 + 1] = m.rim[i];
    }
    const idx = Uint16Array.from(m.index);
    const attributes = {
      POSITION: acc(view(pos, 8, 34962), 5122, 'VEC3', n, { min: lo, max: hi }),
      NORMAL: acc(view(nor, 4, 34962), 5120, 'VEC3', n, { normalized: true }),
      TEXCOORD_0: acc(view(uv, 0, 34962), 5123, 'VEC2', n, { normalized: true }),
      TEXCOORD_1: acc(view(at, 0, 34962), 5123, 'VEC2', n, { normalized: true }),
      TEXCOORD_2: acc(view(pt, 4, 34962), 5121, 'VEC2', n),
    };
    json.meshes.push({ name: m.name, primitives: [{ attributes, indices: acc(view(idx, 0, 34963), 5123, 'SCALAR', idx.length) }] });
    json.scenes[0].nodes.push(json.nodes.push({ name: m.name, mesh: json.meshes.length - 1, scale: [1 / PACK.pos, 1 / PACK.pos, 1 / PACK.pos] }) - 1);
  }
  json.buffers[0].byteLength = off;
  let js = Buffer.from(JSON.stringify(json));
  js = Buffer.concat([js, Buffer.alloc((4 - (js.length % 4)) % 4, 0x20)]);
  const bin = Buffer.concat(parts);
  const head = Buffer.alloc(20);
  head.writeUInt32LE(0x46546c67, 0);
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(28 + js.length + bin.length, 8);
  head.writeUInt32LE(js.length, 12);
  head.writeUInt32LE(0x4e4f534a, 16);
  const bh = Buffer.alloc(8);
  bh.writeUInt32LE(bin.length, 0);
  bh.writeUInt32LE(0x004e4942, 4);
  writeFileSync(path, Buffer.concat([head, js, bh, bin]));
  console.log(`${path}: ${meshes.length} meshes, ${((28 + js.length + bin.length) / 1024).toFixed(0)} KB`);
}
