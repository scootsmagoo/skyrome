#!/usr/bin/env node
/**
 * Pictures of settled garments on the reference body, before the game sees them:
 *   node tools/characters/drape/preview.mjs male:top,tunic_knee,paenula/female:slip,stola out.png [--zoom=2 --mid=1.3]
 * One row per outfit: front, quarter, side and back. Drawn in plain Node (a depth buffer, a sun with a shadow map and
 * a sky), so it needs neither a browser nor a graphics card.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { deflateSync } from 'node:zlib';
import { ROOT, readGlb } from './body.mjs';

const [list, out] = process.argv.slice(2);
const opt = (k, d) => Number(process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d);
const zoom = opt('zoom', 1), mid = opt('mid', 0.92);
const W = 480, H = 860, SS = 2;
const COLORS = [[0.8, 0.75, 0.63], [0.66, 0.56, 0.4], [0.36, 0.25, 0.16], [0.82, 0.8, 0.74]];

function raster(meshes, project, w, h, frag) {
  const depth = new Float32Array(w * h).fill(Infinity);
  for (const m of meshes) {
    const n = m.position.length / 3;
    const p = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) project(m.position, i * 3, p);
    for (let t = 0; t < m.index.length; t += 3) {
      const [a, b, c] = [m.index[t], m.index[t + 1], m.index[t + 2]];
      const ax = p[a * 3], ay = p[a * 3 + 1], bx = p[b * 3], by = p[b * 3 + 1], cx = p[c * 3], cy = p[c * 3 + 1];
      const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
      if (Math.abs(area) < 1e-9) continue;
      const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx))), x1 = Math.min(w - 1, Math.floor(Math.max(ax, bx, cx)));
      const y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy))), y1 = Math.min(h - 1, Math.floor(Math.max(ay, by, cy)));
      for (let y = y0; y <= y1; y++)
        for (let x = x0; x <= x1; x++) {
          const u = ((x - ax) * (cy - ay) - (cx - ax) * (y - ay)) / area;
          const v = ((bx - ax) * (y - ay) - (x - ax) * (by - ay)) / area;
          if (u < 0 || v < 0 || u + v > 1) continue;
          const z = p[a * 3 + 2] * (1 - u - v) + p[b * 3 + 2] * u + p[c * 3 + 2] * v;
          if (z >= depth[y * w + x]) continue;
          depth[y * w + x] = z;
          frag?.(x, y, m, a, b, c, u, v);
        }
    }
  }
  return depth;
}

function view(meshes, deg) {
  const a = (deg * Math.PI) / 180;
  const R = [Math.cos(a), 0, -Math.sin(a)], F = [Math.sin(a), 0, Math.cos(a)];
  const k = ((H * SS) / 1.98) * zoom;
  // The sun from the viewer's upper left, with its shadow map.
  const sa = a - 0.8, S = [Math.sin(sa) * 0.72, 0.69, Math.cos(sa) * 0.72];
  const sr = [Math.cos(sa), 0, -Math.sin(sa)], su = [S[1] * sr[2], S[2] * sr[0] - S[0] * sr[2], -S[1] * sr[0]];
  const N = 1400, sk = N / 2.4;
  const sun = (p, i, o) => {
    const x = p[i], y = p[i + 1] - 0.9, z = p[i + 2];
    o[i] = N / 2 + (x * sr[0] + z * sr[2]) * sk;
    o[i + 1] = N / 2 - (x * su[0] + y * su[1] + z * su[2]) * sk;
    o[i + 2] = -(x * S[0] + y * S[1] + z * S[2]);
  };
  const shadow = raster(meshes, sun, N, N);
  const w = W * SS, h = H * SS;
  const img = new Float32Array(w * h * 3);
  for (let i = 0; i < w * h; i++) img.set([0.25, 0.28, 0.32], i * 3);
  const q = new Float32Array(3), sp = new Float32Array(3);
  raster(meshes, (p, i, o) => {
    o[i] = w / 2 + (p[i] * R[0] + p[i + 2] * R[2]) * k;
    o[i + 1] = h / 2 - (p[i + 1] - mid) * k;
    o[i + 2] = -(p[i] * F[0] + p[i + 2] * F[2]);
  }, w, h, (x, y, m, A, B, C, u, v) => {
    const at = (f, c) => f[A * 3 + c] * (1 - u - v) + f[B * 3 + c] * u + f[C * 3 + c] * v;
    let n = [at(m.normal, 0), at(m.normal, 1), at(m.normal, 2)];
    const l = Math.hypot(...n) || 1;
    const back = n[0] * F[0] + n[2] * F[2] < 0 && m.cloth ? -1 : 1;
    n = n.map((e) => (e / l) * back);
    for (let c = 0; c < 3; c++) q[c] = at(m.position, c) + n[c] * 0.006;
    sun(q, 0, sp);
    let lit = 0;
    for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      const i = Math.floor(sp[1] + dy) * N + Math.floor(sp[0] + dx);
      if (!(shadow[i] < sp[2] - 0.004)) lit += 0.25;
    }
    const d = Math.max(0, n[0] * S[0] + n[1] * S[1] + n[2] * S[2]) * lit;
    const sky = 0.22 + 0.14 * n[1];
    for (let c = 0; c < 3; c++) img[(y * w + x) * 3 + c] = m.color[c] * (d * [1.0, 0.94, 0.86][c] + sky * [0.9, 1, 1.15][c]) * (back < 0 ? 0.6 : 1);
  });
  return img;
}

const rows = list.split('/').map((o) => {
  const [sex, ids] = o.split(':');
  const { json, accessor } = readGlb(join(ROOT, 'public', 'models', 'people', `${sex}.glb`));
  const pr = json.meshes[json.nodes.find((n) => n.name === `${sex}_lod0`).mesh].primitives[0];
  const meshes = [{ position: accessor(pr.attributes.POSITION), normal: accessor(pr.attributes.NORMAL), index: accessor(pr.indices), color: [0.5, 0.31, 0.2] }];
  ids.split(',').forEach((id, k) => {
    const m = JSON.parse(readFileSync(join(ROOT, '.cache', 'garments', `${sex}_${id}.json`), 'utf8'));
    meshes.push({ ...m, color: COLORS[k % 4], cloth: true });
  });
  return [0, 40, 90, 180].map((d) => view(meshes, d));
});

const PW = W * 4, PH = H * rows.length;
const raw = Buffer.alloc((PW * 3 + 1) * PH);
rows.forEach((views, r) => views.forEach((img, c) => {
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++)
      for (let k = 0; k < 3; k++) {
        let s = 0;
        for (let j = 0; j < SS; j++) for (let i = 0; i < SS; i++) s += img[((y * SS + j) * W * SS + x * SS + i) * 3 + k];
        raw[(r * H + y) * (PW * 3 + 1) + 1 + (c * W + x) * 3 + k] = Math.min(255, 255 * (s / (SS * SS)) ** (1 / 2.2));
      }
}));
const crcT = Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});
const chunk = (type, data) => {
  const b = Buffer.concat([Buffer.from(type), data]);
  let c = 0xffffffff;
  for (const v of b) c = crcT[(c ^ v) & 255] ^ (c >>> 8);
  const o = Buffer.alloc(b.length + 8);
  o.writeUInt32BE(data.length, 0);
  b.copy(o, 4);
  o.writeUInt32BE((c ^ 0xffffffff) >>> 0, b.length + 4);
  return o;
};
const head = Buffer.alloc(13);
head.writeUInt32BE(PW, 0);
head.writeUInt32BE(PH, 4);
head.set([8, 2, 0, 0, 0], 8);
writeFileSync(resolve(out), Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
