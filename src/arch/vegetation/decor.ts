/**
 * Static greenery that merges into city-block MeshBuilders (no wind): ivy on walls, vines over pergolas with hanging grapes,
 * clipped box hedges, bushes in beds and tubs, the crops of a kitchen garden. All of it is sprays of the leaf atlas (leaves.ts)
 * in one material, `foliage_leaves`, over a dark inside where a plant is too dense to see through.
 */
import * as THREE from 'three';
import type { Rng } from '../../core/Rng';
import type { Draw } from '../fabric/draw';
import { noise3 } from './geom';
import { LeafBuilder, type LeafKind } from './leaves';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** A small generator of its own: what grows here must not shift what a building draws next from its own Rng. */
function dice(seed: number) {
  let s = (Math.imul(seed + 7, 2654435761) >>> 0) || 1;
  const next = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
  return { next, range: (a: number, b: number) => a + (b - a) * next() };
}

/** A seed from a builder's own Rng, `n` numbers further on: as many as this greenery has always used, so what the builder draws after it stays. */
function skip(rng: Rng, n: number) {
  const seed = Math.floor(rng.next() * 9999);
  for (let i = 1; i < n; i++) rng.next();
  return seed;
}

/** Halton's numbers: with bases 2 and 3 a pair covers a face evenly without rows. */
const halton = (i: number, k: number) => { let f = 1, v = 0; for (let j = i; j > 0; j = Math.floor(j / k)) { f /= k; v += f * (j % k); } return v; };

const G = new THREE.Vector3(), F = new THREE.Vector3(), B = new THREE.Vector3();

/** One spray: from `base` along `grow`, its face as near to `face` as it can be; `shade(along)` 0.3..1. */
function spray(b: LeafBuilder, kind: LeafKind, base: THREE.Vector3, grow: THREE.Vector3, face: THREE.Vector3, length: number, r: () => number, soft: THREE.Vector3, shade: (along: number) => number, o: { aspect?: number; droop?: number; segments?: 1 | 2 } = {}) {
  G.copy(grow).normalize();
  F.copy(face).addScaledVector(G, -face.dot(G));
  if (F.lengthSq() < 0.02) F.set(G.z, 0, -G.x).lengthSq() < 0.02 ? F.set(1, 0, 0) : F;
  F.normalize();
  B.copy(base);
  b.spray({ kind, base: B, grow: G, face: F, length, aspect: o.aspect ?? 0.5, droop: o.droop, segments: o.segments ?? 1, flip: r() < 0.5 }, (_, along, out) => {
    out.copy(soft).addScaledVector(F, 0.5).normalize();
    return shade(along);
  });
}

/** Hands what was built to a block's MeshBuilder. */
export function emitLeaves(d: Draw, b: LeafBuilder) {
  if (!b.triangles) return;
  const { geometry, shade } = b.buildStill();
  d.geo(geometry, 'foliage_leaves', 0, 0, 0, { keepUV: true, shadow: false, shelter: (_, i) => shade[i] });
}

/** Ivy sprays over the part of a wall face (z = 0, outside −z) where `thick(x, y)` is above nothing: `n` of them tried in the box. */
function mat(b: LeafBuilder, x0: number, y0: number, w: number, h: number, n: number, r: () => number, thick: (x: number, y: number) => number) {
  const base = V(0, 0, 0), grow = V(0, 0, 0), face = V(0, 0, 0), soft = V(0, 0, 0);
  for (let i = 1; i <= n; i++) {
    const x = x0 + halton(i, 2) * w, y = y0 + halton(i, 3) * h, t = thick(x, y);
    if (t <= 0) continue;
    // It climbs: up, and out to whichever side; the outer leaves stand off the wall more than those beneath.
    const a = (r() - 0.5) * 2.6, out = r(), L = 0.3 + 0.2 * r();
    base.set(x - Math.sin(a) * L * 0.5, Math.max(y0 - 0.05, y - Math.cos(a) * L * 0.5), -0.015 - out * Math.min(0.12, 0.03 + t * 0.3));
    grow.set(Math.sin(a), Math.cos(a), -0.1 - 0.3 * r());
    face.set((r() - 0.5) * 0.9, 0.25 + 0.4 * r(), -1);
    soft.set((r() - 0.5) * 0.5, 0.35, -1);
    const own = 0.62 + 0.3 * out + 0.12 * r();
    spray(b, 'ivy', base, grow, face, L, r, soft, (k) => own * (0.75 + 0.3 * k));
  }
}

/**
 * Ivy on a wall face (wall frame: face at z = 0, outside −z): a patch `w` wide rising from `y0`
 * to about `h`, densest at the bottom with a ragged top and trailing tendrils.
 */
export function ivy(d: Draw, x0: number, w: number, y0: number, h: number, rng: Rng) {
  const seed = skip(rng, Math.round(w * h * 7) * 3), b = new LeafBuilder();
  mat(b, x0, y0, w, h, Math.round(w * h * 26), dice(seed).next, (x, y) => {
    const top = h * (0.4 + 0.6 * noise3(x * 0.9, 0, 0, seed)), n = noise3(x * 1.7, y * 1.7, 3, seed);
    return Math.min(1, (top - (y - y0)) * 0.6, (x - x0) * 1.4 + 0.1, (x0 + w - x) * 1.4 + 0.1) + (n - 0.55) * 0.9;
  });
  emitLeaves(d, b);
}

/**
 * A creeper flat on a wall face (wall frame as `ivy`): one leafy mat that spreads from its root at (0, 0) up to about `h`,
 * `w` wide at most, with tongues at the top and its brown stems at the foot. Some 40 triangles a square metre.
 */
export function creeper(d: Draw, w: number, h: number, seed: number) {
  const lean = noise3(seed * 0.37, 1, 2, 5) - 0.5, b = new LeafBuilder();
  // How thick it is at a point: a stem at the foot, wide in the middle, tongues at the top.
  mat(b, -w / 2, 0, w, h, Math.round(w * h * 30), dice(seed).next, (x, y) => {
    const u = x / w, v = y / h;
    const half = 0.12 + 0.4 * Math.min(1, v * 2.2) - 0.14 * v;
    const n = noise3(x * 1.5 + seed, y * 1.2, seed * 0.7, 11), f = noise3(x * 4.2, y * 4.2 + seed, seed, 12);
    return half - Math.abs(u - lean * v * 0.5) + (n - 0.5) * 0.5 + (f - 0.5) * 0.24 - Math.max(0, v - 0.6) * 0.9;
  });
  const r = dice(seed + 31);
  for (let i = 0; i < 3; i++) d.rod('bark', { x: r.range(-0.08, 0.08), y: -0.05, z: -0.02 }, { x: r.range(-0.3, 0.3) + lean * 0.3, y: h * r.range(0.35, 0.6), z: -0.02 }, 0.014, 3);
  emitLeaves(d, b);
}

/** Vine leaves lying over a pergola's laths (centred, at height y) and hanging from its rim. */
function vineTop(b: LeafBuilder, cx: number, cz: number, w: number, l: number, y: number, seed: number) {
  const r = dice(seed), n = Math.round(w * l * 9), base = V(0, 0, 0), grow = V(0, 0, 0), face = V(0, 0, 0), soft = V(0, 0, 0);
  for (let i = 0; i < n; i++) {
    const x = r.range(-w / 2, w / 2), z = r.range(-l / 2, l / 2), a = r.next() * 6.2832, L = r.range(0.45, 0.85);
    // (thicker here, open there: light falls through a vine)
    if (noise3(x * 0.9 + seed, z * 0.9, 1, 9) < 0.3) continue;
    const rim = Math.max(Math.abs(x) / (w / 2), Math.abs(z) / (l / 2)), hang = r.next() < 0.07 + 0.22 * Math.max(0, rim - 0.75) * 4;
    base.set(cx + x, y + r.range(0.02, 0.16), cz + z);
    if (hang) {
      grow.set(Math.cos(a) * 0.35, -1, Math.sin(a) * 0.35);
      face.set(Math.cos(a), 0.2, Math.sin(a));
    } else {
      base.x -= Math.cos(a) * L * 0.5;
      base.z -= Math.sin(a) * L * 0.5;
      grow.set(Math.cos(a), r.range(-0.12, 0.3), Math.sin(a));
      face.set(r.range(-0.4, 0.4), 1, r.range(-0.4, 0.4));
    }
    soft.set(x / w, hang ? 0.3 : 1, z / l);
    const own = hang ? r.range(0.5, 0.7) : r.range(0.7, 0.98);
    spray(b, 'plane', base, grow, face, L, r.next, soft, (k) => own * (0.82 + 0.2 * k), { droop: 0.12 });
  }
}

/** Vine leaves alone, over the rectangle (x0, z0)-(x1, z1) at height y: part of a pergola. */
export function vineLeaves(d: Draw, x0: number, z0: number, x1: number, z1: number, y: number, seed: number) {
  const b = new LeafBuilder();
  vineTop(b, (x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0, y, seed);
  emitLeaves(d, b);
}

/** Vine canopy over a pergola top (centred, at height y) with bunches of grapes hanging under it. */
export function vineCanopy(d: Draw, w: number, l: number, y: number, rng: Rng) {
  const b = new LeafBuilder();
  vineTop(b, 0, 0, w, l, y, skip(rng, Math.round(w * l * 1.6) * 5));
  emitLeaves(d, b);
  for (let i = 0; i < Math.round(w * l * 0.25); i++) {
    const x = rng.range(-w / 2 + 0.3, w / 2 - 0.3), z = rng.range(-l / 2 + 0.3, l / 2 - 0.3);
    d.ellipsoid('fabric_purple', x, y - 0.25, z, 0.07, 0.13, 0.07, { seg: [6, 5], shadow: false });
  }
}

/**
 * Clipped box hedge from (x0, z0) to (x1, z1), height h: leaf sprays laid like shingles over the top, the sides and the ends
 * of a dark core. A long one gets longer sprays, so it stays near 240 of them (2 triangles each), 420 at the very most: the landmark builders
 * have triangle budgets.
 */
export function hedge(d: Draw, x0: number, z0: number, x1: number, z1: number, h: number, seed = 1, kind: LeafKind = 'laurel') {
  const b = new LeafBuilder(), r = dice(seed);
  const w = Math.abs(x1 - x0), l = Math.abs(z1 - z0), cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const inset = Math.min(0.1, w * 0.2, l * 0.2, h * 0.25);
  const core = new THREE.BoxGeometry(w - inset * 2, h - inset, l - inset * 2);
  core.translate(cx, (h - inset) / 2, cz);
  b.core(core, 0.75);
  const area = 2 * h * (w + l) + w * l;
  const L = Math.max(Math.min(0.36, h * 1.1), Math.min(0.7, Math.sqrt((area * 3) / 240)));
  const n = Math.min(420, Math.ceil((area * 3) / (L * L)));
  const base = V(0, 0, 0), grow = V(0, 0, 0), face = V(0, 0, 0), soft = V(0, 0, 0);
  for (let i = 0; i < n; i++) {
    // A face by its share of the whole, then a place on it.
    let q = ((i + r.next()) / n) * area;
    const len = L * r.range(0.8, 1.15), u = halton(i + 1, 2) - 0.5, v = halton(i + 1, 3);
    let y = h;
    if ((q -= w * l) < 0) {
      const a = r.next() * 6.2832;
      base.set(cx + u * w, h, cz + (v - 0.5) * l);
      grow.set(Math.cos(a), 0.25, Math.sin(a));
      face.set(r.range(-0.4, 0.4), 1, r.range(-0.4, 0.4));
      soft.set(u * 0.5, 1, (v - 0.5) * 0.5);
    } else {
      y = v * h;
      const along = q < 2 * h * w, s = (along ? q < h * w : q - 2 * h * w < h * l) ? 1 : -1;
      soft.set(along ? 0 : s, 0.3, along ? s : 0);
      base.set(along ? cx + u * w : cx + (s * w) / 2, y, along ? cz + (s * l) / 2 : cz + u * l);
      const a = r.range(-1.1, 1.1);
      grow.set((along ? Math.sin(a) : 0) + soft.x * 0.22, Math.cos(a), (along ? 0 : Math.sin(a)) + soft.z * 0.22);
      face.copy(soft).add(B.set(r.range(-0.45, 0.45), r.range(-0.1, 0.5), r.range(-0.45, 0.45)));
    }
    // The middle of the spray lies at the clipped face, and none sticks out of the top by much.
    base.addScaledVector(G.copy(grow).normalize(), -len * 0.5).addScaledVector(G.copy(soft).normalize(), -0.03);
    base.y = Math.max(0, Math.min(base.y, h + 0.03 - len * 0.72 * Math.max(0, grow.y)));
    const own = r.range(0.72, 0.96) * (0.62 + 0.38 * Math.min(1, y / h));
    spray(b, kind, base, grow, face, len, r.next, soft, (k) => own * (0.8 + 0.22 * k), { aspect: Math.min(0.8, 0.4 / len) });
  }
  emitLeaves(d, b);
}

/** A round bush, `r` in radius (a rose in its bed, a laurel clipped into a ball): `n` sprays about a dark middle. */
export function bush(b: LeafBuilder, x: number, y: number, z: number, rx: number, ry: number, n: number, seed: number, kind: LeafKind = 'laurel') {
  const r = dice(seed), core = new THREE.OctahedronGeometry(1, 0).scale(rx * 0.5, ry * 0.5, rx * 0.5).translate(x, y, z);
  core.deleteAttribute('normal');
  b.core(core);
  const dir = V(0, 0, 0), base = V(0, 0, 0), grow = V(0, 0, 0), face = V(0, 0, 0), L0 = Math.sqrt((9 * rx * (rx + 2 * ry)) / 3 / n) * 2.05;
  for (let i = 0; i < n; i++) {
    const v = 1 - (2 * (i + 0.5)) / n, a = i * 2.39996 + r.range(-0.3, 0.3), s = Math.sqrt(1 - v * v), len = L0 * r.range(0.8, 1.2);
    dir.set(Math.cos(a) * s, v, Math.sin(a) * s);
    const t = r.next() * 6.2832;
    grow.set(Math.cos(t), 0.55, Math.sin(t)).addScaledVector(dir, 0.35);
    grow.addScaledVector(dir, -0.75 * grow.dot(dir)).normalize();
    face.copy(dir).add(B.set(r.range(-0.4, 0.4), r.range(0, 0.4), r.range(-0.4, 0.4)));
    base.set(x + dir.x * rx * 0.92, y + dir.y * ry * 0.92, z + dir.z * rx * 0.92).addScaledVector(grow, -len * 0.5);
    const own = r.range(0.75, 0.98) * (0.78 + 0.22 * v);
    spray(b, kind, base, grow, face, len, r.next, dir, (k) => own * (0.8 + 0.22 * k));
  }
}

/** Something growing out of the ground: `n` sprays that lean out from one foot, `r` wide and `h` high (2 triangles each). */
export function tuft(b: LeafBuilder, x: number, y: number, z: number, r: number, h: number, seed: number, kind: LeafKind, n = 4) {
  const q = dice(seed), base = V(0, 0, 0), grow = V(0, 0, 0), face = V(0, 0, 0), soft = V(0, 0, 0), turn = q.next() * 6.2832;
  for (let i = 0; i < n; i++) {
    const a = turn + (i / n) * 6.2832 + q.range(-0.3, 0.3), c = Math.cos(a), s = Math.sin(a), k = q.range(0.8, 1.15);
    grow.set(c * r * k, h * k, s * r * k);
    const len = grow.length() * 1.15;
    base.set(x + c * r * 0.12, y - 0.02, z + s * r * 0.12);
    face.set(-c * h, r, -s * h);
    soft.set(c * 0.6, 1, s * 0.6);
    const own = q.range(0.75, 1);
    spray(b, kind, base, grow, face, len, q.next, soft, (along) => own * (0.55 + 0.45 * along), { aspect: Math.min(0.9, Math.max(0.32, (1.7 * r) / len)), droop: 0.08 });
  }
}
