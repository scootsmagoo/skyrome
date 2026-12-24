/** A plain software picture of a built animal (no browser): node tools/animals/preview.mjs ox [lod] → .shots/animals/<kind>-<lod>.png */
import { writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { V, clamp } from './sdf.mjs';

const COATS = { ox: [[0.72, 0.69, 0.63], [0.2, 0.18, 0.165], [0.85, 0.83, 0.78]], mule: [[0.3, 0.2, 0.13], [0.07, 0.05, 0.04], [0.6, 0.5, 0.38]], dog: [[0.55, 0.36, 0.18], [0.12, 0.08, 0.06], [0.8, 0.68, 0.5]], goose: [[0.9, 0.9, 0.87], [0.6, 0.6, 0.58], [1, 1, 1]] };
const PALC = [[[0.8, 0.74, 0.6], [0.06, 0.05, 0.05]], [[0.13, 0.11, 0.1], [0.05, 0.04, 0.04]], [[0.16, 0.08, 0.035], [0.01, 0.01, 0.01]], [[0.055, 0.05, 0.05], [0.03, 0.03, 0.03]], [[0.3, 0.15, 0.07], [0.12, 0.06, 0.03]], [[0.4, 0.27, 0.15], [0.2, 0.12, 0.07]], [[0.6, 0.42, 0.18], [0.3, 0.2, 0.1]], [[0.55, 0.12, 0.08], [0.3, 0.06, 0.05]], [[0.5, 0.25, 0.24], [0.2, 0.1, 0.1]], [[0.88, 0.45, 0.12], [0.4, 0.2, 0.05]]];

export function png(w, h, rgb) {
  const crcT = Array.from({ length: 256 }, (_, n) => {
    for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
    return n >>> 0;
  });
  const chunk = (t, d) => {
    const b = Buffer.concat([Buffer.from(t), d]);
    let c = 0xffffffff;
    for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8);
    const o = Buffer.alloc(8 + b.length);
    o.writeUInt32BE(d.length, 0);
    b.copy(o, 4);
    o.writeUInt32BE((c ^ 0xffffffff) >>> 0, 4 + b.length);
    return o;
  };
  const ih = Buffer.alloc(13);
  ih.writeUInt32BE(w, 0);
  ih.writeUInt32BE(h, 4);
  ih[8] = 8;
  ih[9] = 2;
  const raw = Buffer.alloc(h * (w * 3 + 1));
  for (let y = 0; y < h; y++) rgb.copy(raw, y * (w * 3 + 1) + 1, y * w * 3, (y + 1) * w * 3);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

/** Views: [yaw, pitch, centre, span]. */
export function render(mesh, kind, views, W = 640, H = 520, cols = 2, clay = false) {
  const rows = Math.ceil(views.length / cols);
  const buf = Buffer.alloc(W * cols * H * rows * 3, 70);
  views.forEach(([yaw, pitch, c, span], vi) => {
    const ox = (vi % cols) * W, oy = Math.floor(vi / cols) * H;
    const f = [-Math.sin(yaw) * Math.cos(pitch), -Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];
    const r = V.norm(V.cross(f, [0, 1, 0])), u = V.cross(r, f);
    const k = W / span;
    const z = new Float32Array(W * H).fill(1e9);
    const L = V.norm(V.add(V.mul(r, -0.5), V.add([0, 0.9, 0], V.mul(f, -0.6))));
    const P = mesh.v.map((v) => {
      const q = V.sub(v.p, c);
      return [W / 2 + V.dot(q, r) * k, H / 2 - V.dot(q, u) * k, V.dot(q, f)];
    });
    const coat = COATS[kind] ?? COATS.ox;
    const col = mesh.v.map((v) => {
      if (clay) return [0.6, 0.57, 0.53];
      if (v.pal >= 0) return V.lerp(PALC[v.pal][0], PALC[v.pal][1], v.dark);
      return V.lerp(V.lerp(coat[0], coat[2], v.light), coat[1], v.dark);
    });
    for (let t = 0; t < mesh.idx.length; t += 3) {
      const [a, b, d] = [mesh.idx[t], mesh.idx[t + 1], mesh.idx[t + 2]];
      const A = P[a], B = P[b], D = P[d];
      const area = (B[0] - A[0]) * (D[1] - A[1]) - (B[1] - A[1]) * (D[0] - A[0]);
      if (area >= 0) continue; // faces away
      for (let y = Math.max(0, Math.floor(Math.min(A[1], B[1], D[1]))); y <= Math.min(H - 1, Math.max(A[1], B[1], D[1])); y++)
        for (let x = Math.max(0, Math.floor(Math.min(A[0], B[0], D[0]))); x <= Math.min(W - 1, Math.max(A[0], B[0], D[0])); x++) {
          const w0 = ((B[0] - x) * (D[1] - y) - (B[1] - y) * (D[0] - x)) / area, w1 = ((D[0] - x) * (A[1] - y) - (D[1] - y) * (A[0] - x)) / area, w2 = 1 - w0 - w1;
          if (w0 < 0 || w1 < 0 || w2 < 0) continue;
          const zz = A[2] * w0 + B[2] * w1 + D[2] * w2;
          if (zz >= z[y * W + x]) continue;
          z[y * W + x] = zz;
          const mix = (g) => g(a) * w0 + g(b) * w1 + g(d) * w2;
          const n = V.norm([0, 1, 2].map((j) => mix((i) => mesh.v[i].n[j])));
          const ao = mix((i) => mesh.v[i].ao);
          const gl = 1 - mix((i) => mesh.v[i].rough);
          const h = V.norm(V.sub(L, f));
          const li = (0.35 + 0.25 * n[1]) * ao + 0.85 * Math.max(0, V.dot(n, L)) * (0.5 + 0.5 * ao);
          const sp = gl * gl * 1.2 * Math.max(0, V.dot(n, h)) ** (10 + gl * 200);
          const o = ((oy + y) * W * cols + ox + x) * 3;
          for (let j = 0; j < 3; j++) buf[o + j] = 255 * clamp(mix((i) => col[i][j]) * li + sp) ** (1 / 2.2);
        }
    }
  });
  return png(W * cols, H * rows, buf);
}

export const VIEWS = (A) => {
  const [lo, hi] = A.box;
  const c = [0, (lo[1] + hi[1]) / 2 - 0.02, (lo[2] + hi[2]) / 2];
  const span = (hi[2] - lo[2]) * 1.08;
  const h = A.eye ? [0, A.eye[1] - 0.06, A.eye[2] + 0.02] : c;
  const hs = A.headSpan ?? 0.75;
  return [[Math.PI / 2, 0.05, c, span], [0.75, 0.18, c, span], [0, 0.1, c, span * 0.75], [Math.PI * 0.82, 0.2, c, span], [Math.PI / 2, 0.02, h, hs], [0.6, 0.12, h, hs]];
};

export function save(mesh, A, kind, name, opts = {}) {
  mkdirSync('.shots/animals', { recursive: true });
  writeFileSync(`.shots/animals/${name}.png`, render(mesh, kind, opts.views ?? VIEWS(A), opts.W, opts.H, opts.cols, opts.clay));
}
