/**
 * Geometry toolkit for plants: value noise, tapered tubes for trunks and limbs, and merging
 * with baked vertex colours. Leaves: leaves.ts.
 * All outputs are non-indexed BufferGeometries with position / normal / color / uv.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mergeVertices } from '../../gfx/weld';
import { boxProjectUVs } from '../../gfx/uv';

// ------------------------------------------------------------------ noise

function hash3(x: number, y: number, z: number, seed: number): number {
  let h = (seed ^ Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1274126177)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Smooth 3D value noise in [0, 1). */
export function noise3(x: number, y: number, z: number, seed = 0): number {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const xf = x - xi, yf = y - yi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf);
  // (Written out: the city asks this for every other cell of its plan, and two closures a call were 90 MB of garbage.)
  const a = hash3(xi, yi, zi, seed), b = hash3(xi, yi + 1, zi, seed), c = hash3(xi, yi, zi + 1, seed), d = hash3(xi, yi + 1, zi + 1, seed);
  const ab = a + (hash3(xi + 1, yi, zi, seed) - a) * u, bb = b + (hash3(xi + 1, yi + 1, zi, seed) - b) * u;
  const cb = c + (hash3(xi + 1, yi, zi + 1, seed) - c) * u, db = d + (hash3(xi + 1, yi + 1, zi + 1, seed) - d) * u;
  const p = ab + (bb - ab) * v, q = cb + (db - cb) * v;
  return p + (q - p) * w;
}

/** 2D fractal noise in [0, 1) (two octaves). */
export function fbm2(x: number, z: number, seed = 0): number {
  return noise3(x, 0.5, z, seed) * 0.65 + noise3(x * 2.1, 3.7, z * 2.1, seed + 17) * 0.35;
}

// ------------------------------------------------------------------ tubes

/**
 * A tube through `path` with per-point radii (rings oriented by parallel transport). Open ends.
 * `shade(t)` returns the vertex colour brightness along the tube (0 = start). Its uv (library units, 2 m) wrap round it and run
 * along it, whole repeats of the bark round a trunk, so the furrows follow the limb and there is no seam.
 */
export function taperedTube(path: THREE.Vector3[], radii: number[], radial = 6, shade: (t: number) => number = () => 1, wobble = 0, seed = 0): THREE.BufferGeometry {
  const n = path.length;
  const pos: number[] = [], col: number[] = [], uv: number[] = [];
  const BARK = 0.7; // library units to one repeat of the bark (catalog.ts: 1.4 m)
  const rounds = (2 * Math.PI * Math.max(...radii)) / 2 / BARK;
  const wrap = (rounds > 0.5 ? Math.max(1, Math.round(rounds)) : rounds) * BARK;
  let along = 0;
  const tangents: THREE.Vector3[] = [];
  for (let i = 0; i < n; i++) {
    const a = path[Math.max(0, i - 1)], b = path[Math.min(n - 1, i + 1)];
    tangents.push(b.clone().sub(a).normalize());
  }
  let normal = new THREE.Vector3(1, 0, 0);
  if (Math.abs(tangents[0].x) > 0.9) normal.set(0, 0, 1);
  normal = normal.sub(tangents[0].clone().multiplyScalar(normal.dot(tangents[0]))).normalize();
  const rings: THREE.Vector3[][] = [];
  for (let i = 0; i < n; i++) {
    if (i > 0) {
      const axis = new THREE.Vector3().crossVectors(tangents[i - 1], tangents[i]);
      const s = axis.length();
      if (s > 1e-6) normal.applyAxisAngle(axis.normalize(), Math.asin(Math.min(1, s)));
    }
    const bin = new THREE.Vector3().crossVectors(tangents[i], normal).normalize();
    const ring: THREE.Vector3[] = [];
    for (let k = 0; k < radial; k++) {
      const a = (k / radial) * Math.PI * 2;
      const r = radii[i] * (1 + (wobble ? (noise3(i * 0.9, k * 0.7, seed) - 0.5) * wobble : 0));
      ring.push(path[i].clone().addScaledVector(normal, Math.cos(a) * r).addScaledVector(bin, Math.sin(a) * r));
    }
    rings.push(ring);
  }
  for (let i = 0; i < n - 1; i++) {
    const c0 = shade(i / (n - 1)), c1 = shade((i + 1) / (n - 1));
    const v0 = along, v1 = (along += path[i].distanceTo(path[i + 1]) / 2);
    for (let k = 0; k < radial; k++) {
      const k1 = (k + 1) % radial, u0 = (k / radial) * wrap, u1 = ((k + 1) / radial) * wrap;
      uv.push(u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1);
      const a = rings[i][k], b = rings[i][k1], c = rings[i + 1][k1], d = rings[i + 1][k];
      pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z, a.x, a.y, a.z, c.x, c.y, c.z, d.x, d.y, d.z);
      col.push(c0, c0, c0, c0, c0, c0, c1, c1, c1, c0, c0, c0, c1, c1, c1, c1, c1, c1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  // Smooth normals around the tube.
  const ig = mergeVertices(g, 1e-4);
  ig.computeVertexNormals();
  const out = ig.toNonIndexed();
  out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return out;
}

/** Merge parts (all must have position/normal/color). World-scale box UVs, unless `keepUv` (tubes bring their own). */
export function mergeParts(parts: THREE.BufferGeometry[], uvScale = 1.5, keepUv = false): THREE.BufferGeometry {
  const clean = parts.map((g) => {
    const c = g.index ? g.toNonIndexed() : g;
    for (const name of Object.keys(c.attributes)) if (name !== 'position' && name !== 'normal' && name !== 'color' && !(keepUv && name === 'uv')) c.deleteAttribute(name);
    if (!c.getAttribute('color')) {
      const col = new Float32Array(c.getAttribute('position').count * 3).fill(1);
      c.setAttribute('color', new THREE.BufferAttribute(col, 3));
    }
    return c;
  });
  const merged = mergeGeometries(clean, false)!;
  // boxProjectUVs reads normals per triangle; it keeps existing attributes.
  const withUv = keepUv ? merged : boxProjectUVs(merged, uvScale);
  withUv.computeBoundingSphere();
  withUv.computeBoundingBox();
  return withUv;
}

/** Scale an existing colour attribute (tint a part). */
export function tintGeometry(g: THREE.BufferGeometry, r: number, gg: number, b: number) {
  const c = g.getAttribute('color') as THREE.BufferAttribute;
  for (let i = 0; i < c.count; i++) c.setXYZ(i, c.getX(i) * r, c.getY(i) * gg, c.getZ(i) * b);
  return g;
}
