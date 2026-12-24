#!/usr/bin/env node
/**
 * Builds the animals: node tools/animals/build.mjs [ox mule dog …]  →  public/models/animals/<kind>.bin
 * (about 20 s each; the same input gives the same file). The shapes are in <kind>.mjs, the method in sdf.mjs and kit.mjs.
 *
 * File: gzip of  u32 header length | header JSON | byte planes. Each level of detail holds its vertices column by
 * column (delta coded, low bytes then high bytes) and its triangles; `bare` of them are the animal, the rest its harness.
 * Read by src/npc/animals/asset.ts.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { MeshoptEncoder } from 'meshoptimizer';
import { assemble, rigOf } from './kit.mjs';
import { save, VIEWS } from './preview.mjs';
import { clamp } from './sdf.mjs';

const LEVELS = [
  { tris: 6600, seg: 8, strapSeg: 1 },
  { tris: 1700, seg: 5, strapSeg: 0.6 },
  { tris: 520, seg: 4, strapSeg: 0.4 },
];
/** The first matrices of the bone texture carry the coat (src/npc/animals/coat.ts). */
const COAT_ROWS = 2;

const kinds = process.argv.slice(2).filter((a) => !a.startsWith('-'));
await MeshoptEncoder.ready;
for (const kind of kinds.length ? kinds : ['ox', 'mule', 'dog']) {
  const A = { ...(await import(`./${kind}.mjs`)) };
  const { bones } = rigOf(A);
  const planes = [];
  const lods = [];
  const made = [];
  for (const L of A.levels ?? LEVELS) made.push(order(await assemble(A, { voxel: A.voxel ?? 0.009, ...L })));
  // The box of all that was made, not of the skin alone: horns and ears stand out of that.
  const lo = [0, 1, 2].map((j) => Math.min(...made.map((m) => m.v.reduce((a, v) => Math.min(a, v.p[j]), Infinity))));
  const hi = [0, 1, 2].map((j) => Math.max(...made.map((m) => m.v.reduce((a, v) => Math.max(a, v.p[j]), -Infinity))));
  for (const [li, m] of made.entries()) {
    if (process.argv.includes('--pictures')) save(m, A, kind, `${kind}-lod${li}`, { views: VIEWS(A) });
    const n = m.v.length;
    if (n > 65535) throw new Error('too many vertices');
    const cols = [];
    const col = (bits, f) => cols.push([bits, m.v.map(f)]);
    for (let j = 0; j < 3; j++) col(16, (v) => Math.round(clamp((v.p[j] - lo[j]) / (hi[j] - lo[j])) * 65535));
    for (let j = 0; j < 3; j++) col(8, (v) => Math.round(clamp(v.n[j], -1, 1) * 127) & 255);
    for (let j = 0; j < 2; j++) col(16, (v) => Math.round(clamp(v.uv[j] / 4, -1, 1) * 32767) & 65535);
    for (const k of ['dark', 'light', 'patch', 'ao']) col(8, (v) => Math.round(clamp(v[k]) * 255));
    col(8, (v) => v.pal + 1);
    col(8, (v) => Math.round(clamp(v.rough) * 255));
    col(8, (v) => Math.round(clamp(v.hair) * 255));
    const w = m.v.map((v) => {
      const q = [0, 1, 2, 3].map((i) => v.w[i] ?? [0, 0]);
      const b = q.map((e) => Math.round(e[1] * 255));
      b[0] += 255 - b.reduce((s, e) => s + e, 0);
      return { i: q.map((e, i) => (b[i] ? e[0] + COAT_ROWS : 0)), b };
    });
    for (let j = 0; j < 4; j++) cols.push([8, w.map((e) => e.i[j])]);
    for (let j = 0; j < 3; j++) cols.push([8, w.map((e) => e.b[j])]);
    for (const [bits, a] of cols) planes.push(...pack(bits, a));
    planes.push(...pack(16, m.idx));
    lods.push({ v: n, i: m.idx.length, bare: m.bare });
    console.log(`${kind} lod${li}: ${m.bare / 3} triangles, harness ${(m.idx.length - m.bare) / 3}, ${n} vertices`);
  }
  const r = (a) => a.map((v) => +v.toFixed(4));
  const head = JSON.stringify({ kind, bones, box: [r(lo), r(hi)], lods, feet: A.feet, mouth: r(A.socket.mouth), collar: r(A.socket.collar ?? [0, 0, 0]) });
  const h = Buffer.from(head);
  const len = Buffer.alloc(4);
  len.writeUInt32LE(h.length, 0);
  const file = gzipSync(Buffer.concat([len, h, ...planes]), { level: 9 });
  file[9] = 255; // the system byte: the same file from any machine
  mkdirSync('public/models/animals', { recursive: true });
  writeFileSync(`public/models/animals/${kind}.bin`, file);
  console.log(`${kind}: ${bones.length} bones, ${(file.length / 1024).toFixed(1)} KB`);
}

function pack(bits, a) {
  const lo = Buffer.alloc(a.length), hi = bits === 16 ? Buffer.alloc(a.length) : null;
  const M = bits === 16 ? 65535 : 255;
  let p = 0;
  a.forEach((v, i) => {
    let d = (v - p) & M;
    if (bits === 16) d = ((d << 1) ^ (d & 0x8000 ? 0xffff : 0)) & M; // small steps either way stay small numbers
    p = v;
    lo[i] = d & 255;
    if (hi) hi[i] = d >> 8;
  });
  return hi ? [lo, hi] : [lo];
}

/** Triangles and vertices in the order the GPU likes; the animal first, then its harness. */
function order(m) {
  const out = { ...m, v: [], idx: [] };
  for (const part of [m.idx.slice(0, m.bare), m.idx.slice(m.bare)]) {
    if (!part.length) continue;
    const used = new Map();
    const src = [];
    const local = part.map((i) => {
      if (!used.has(i)) {
        used.set(i, src.length);
        src.push(m.v[i]);
      }
      return used.get(i);
    });
    const ix = new Uint32Array(local);
    const [remap, unique] = MeshoptEncoder.reorderMesh(ix, true, true);
    const base = out.v.length;
    const v = new Array(unique);
    src.forEach((e, i) => remap[i] !== 0xffffffff && (v[remap[i]] = e));
    out.v.push(...v);
    for (const i of ix) out.idx.push(base + i);
  }
  return out;
}
