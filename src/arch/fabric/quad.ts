/**
 * Lots that are not rectangles (pure maths, plus the bending of a finished building).
 *
 * The generators (insula, domus, horrea) build a rectangle: front on −z, `width` × `depth`. Rome's
 * blocks are not rectangles, and rectangles stood round them leave wedges of daylight at every bend
 * and corner of a street. So a lot is a convex quad with its front on the property line: its sides
 * may lean, to share a party wall with the next house round a bend or to follow a side street at a
 * corner. The building is generated straight and then bent into the quad: the front edge keeps its
 * length (doors, shop fronts and everything in the street before them stay as built), the sides and
 * the back follow.
 */
import * as THREE from 'three';
import type { ColliderSpec, MeshBuilder } from '../../gfx/MeshBuilder';
import { clipHalfPlane, obbCorners, pointInPolygon, polygonBounds, segmentsIntersect, type OBB } from './polygon';
import type { BuildingOutput, Polygon, Vec2 } from './types';

/** Front left, front right, back right, back left (seen from above, u to the right, v into the lot). */
export type Quad = [Vec2, Vec2, Vec2, Vec2];

/** Anything with a footprint: a lot (its quad, when it is not its box) or a back building. */
export interface Footprint {
  obb: OBB;
  quad?: Quad;
}

export function lotPoly(l: Footprint): Quad {
  return l.quad ?? (obbCorners(l.obb) as Quad);
}

/** The straight box a quad's building is generated in: its front, and the mean depth of its sides. */
export function quadBox(q: Quad): OBB {
  const w = Math.hypot(q[1][0] - q[0][0], q[1][1] - q[0][1]);
  const u: Vec2 = [(q[1][0] - q[0][0]) / w, (q[1][1] - q[0][1]) / w], v: Vec2 = [-u[1], u[0]];
  const dep = (a: Vec2, b: Vec2) => (b[0] - a[0]) * v[0] + (b[1] - a[1]) * v[1];
  const d = (dep(q[0], q[3]) + dep(q[1], q[2])) / 2;
  return { c: [(q[0][0] + q[1][0]) / 2 + (v[0] * d) / 2, (q[0][1] + q[1][1]) / 2 + (v[1] * d) / 2], u, v, hu: w / 2, hv: d / 2 };
}

/** Is the quad its own box (to `eps` m)? */
export function isBox(q: Quad, eps = 0.02): boolean {
  const c = obbCorners(quadBox(q));
  return q.every((p, i) => Math.hypot(p[0] - c[i][0], p[1] - c[i][1]) < eps);
}

/** Is p inside the footprint, or within `pad` of it (pad < 0: that far inside)? */
export function pointInLot(p: Vec2, l: Footprint, pad = 0): boolean {
  const q = lotPoly(l);
  for (let i = 0; i < 4; i++) {
    const a = q[i], b = q[(i + 1) % 4];
    const dx = b[0] - a[0], dz = b[1] - a[1];
    // Inside a positive polygon = left of every edge.
    if (dx * (p[1] - a[1]) - dz * (p[0] - a[0]) < (pad === 0 ? 0 : -pad * (Math.sqrt(dx * dx + dz * dz) || 1))) return false;
  }
  return true;
}

export function isConvexQuad(q: Polygon): boolean {
  for (let i = 0; i < q.length; i++) {
    const a = q[i], b = q[(i + 1) % q.length], c = q[(i + 2) % q.length];
    if ((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]) < 1e-6) return false;
  }
  return true;
}

/** Do two convex polygons overlap by more than `margin` (touching is allowed)? */
export function convexOverlap(a: Polygon, b: Polygon, margin = 0.05): boolean {
  for (const poly of [a, b]) {
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i], q = poly[(i + 1) % poly.length];
      const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (l < 1e-6) continue;
      const nx = (q[1] - p[1]) / l, nz = -(q[0] - p[0]) / l;
      let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
      for (const c of a) { const d = c[0] * nx + c[1] * nz; if (d < a0) a0 = d; if (d > a1) a1 = d; }
      for (const c of b) { const d = c[0] * nx + c[1] * nz; if (d < b0) b0 = d; if (d > b1) b1 = d; }
      if (a1 - margin <= b0 || b1 - margin <= a0) return false;
    }
  }
  return true;
}

/** Convex `q` inside the simple polygon (to `eps` m)? */
export function polygonContains(poly: Polygon, q: Polygon, eps = 0.05): boolean {
  let cx = 0, cz = 0;
  for (const p of q) { cx += p[0] / q.length; cz += p[1] / q.length; }
  const s = q.map((p) => {
    const l = Math.hypot(p[0] - cx, p[1] - cz) || 1;
    const k = Math.max(0, 1 - (eps * 1.5) / l);
    return [cx + (p[0] - cx) * k, cz + (p[1] - cz) * k] as Vec2;
  });
  for (const p of s) if (!pointInPolygon(p, poly)) return false;
  for (let i = 0; i < s.length; i++)
    for (let j = 0; j < poly.length; j++) if (segmentsIntersect(s[i], s[(i + 1) % s.length], poly[j], poly[(j + 1) % poly.length])) return false;
  return true;
}

/** Does the convex quad meet the simple polygon at all? */
export function quadMeets(q: Polygon, poly: Polygon): boolean {
  const a = polygonBounds(q), b = polygonBounds(poly);
  if (a.maxX <= b.minX || a.minX >= b.maxX || a.maxZ <= b.minZ || a.minZ >= b.maxZ) return false;
  let rest = poly;
  for (let i = 0; i < q.length && rest.length >= 3; i++) rest = clipHalfPlane(rest, q[i], q[(i + 1) % q.length], true);
  if (rest.length < 3) return false;
  let area = 0;
  for (let i = 0; i < rest.length; i++) { const p = rest[i], r = rest[(i + 1) % rest.length]; area += p[0] * r[1] - r[0] * p[1]; }
  return Math.abs(area) > 0.02;
}

// ---------------------------------------------------------------- bending a building into its quad

/** The bend from a building's straight frame (its box, floor at y = 0, front at z = −hv) into its quad, in the same frame. */
export interface Bend {
  hu: number;
  hv: number;
  /** Back left and back right corners, in the frame. */
  bl: Vec2;
  br: Vec2;
}

/** The bend of a footprint, or null when it is a plain box. */
export function bendOf(l: Footprint): Bend | null {
  if (!l.quad || isBox(l.quad)) return null;
  const { c, u, v, hu, hv } = l.obb;
  const loc = (p: Vec2): Vec2 => [(p[0] - c[0]) * u[0] + (p[1] - c[1]) * u[1], (p[0] - c[0]) * v[0] + (p[1] - c[1]) * v[1]];
  return { hu, hv, bl: loc(l.quad[3]), br: loc(l.quad[2]) };
}

/** Where the bend puts (x, z). In front of the building nothing moves. */
export function bendPoint(b: Bend, x: number, z: number): Vec2 {
  const t = (z + b.hv) / (2 * b.hv);
  if (t <= 0) return [x, z];
  const s = (x + b.hu) / (2 * b.hu);
  const bx = b.bl[0] + (b.br[0] - b.bl[0]) * s, bz = b.bl[1] + (b.br[1] - b.bl[1]) * s;
  return [x + (bx - x) * t, -b.hv + (bz + b.hv) * t];
}

/** The bend's derivative at (x, z): columns d/dx = [a, c], d/dz = [b, d]. */
function jacobian(b: Bend, x: number, z: number): [number, number, number, number] {
  const t = (z + b.hv) / (2 * b.hv);
  if (t <= 0) return [1, 0, 0, 1];
  const s = (x + b.hu) / (2 * b.hu);
  const bx = b.bl[0] + (b.br[0] - b.bl[0]) * s, bz = b.bl[1] + (b.br[1] - b.bl[1]) * s;
  return [
    1 + ((b.br[0] - b.bl[0]) / (2 * b.hu) - 1) * t, (bx - x) / (2 * b.hv),
    ((b.br[1] - b.bl[1]) / (2 * b.hu)) * t, (bz + b.hv) / (2 * b.hv),
  ];
}

/** Bend a finished building (its meshes, colliders, spots and doors) into its lot's quad. */
export function bendBuilding(out: BuildingOutput, bend: Bend) {
  const builder = out.builder;
  builder.mapGeometry((g) => bendGeometry(g, bend), (p) => {
    const [x, z] = bendPoint(bend, p.x, p.z);
    p.set(x, p.y, z);
  });
  for (let i = 0; i < builder.colliders.length; i++) builder.colliders[i] = bendCollider(builder.colliders[i], bend);
  for (const s of out.spots) {
    const [a, b, c, d] = jacobian(bend, s.position.x, s.position.z);
    const fx = Math.sin(s.facing), fz = Math.cos(s.facing);
    // A spot at a wall faces square to it: the normal's transform, not the direction's.
    s.facing = Math.atan2(d * fx - c * fz, -b * fx + a * fz);
    const [x, z] = bendPoint(bend, s.position.x, s.position.z);
    s.position.set(x, s.position.y, z);
  }
  for (const door of out.doors ?? []) {
    const e = door.matrix.elements;
    const [x, z] = bendPoint(bend, e[12], e[14]);
    e[12] = x;
    e[14] = z;
  }
}

/** `bendPoint` and `jacobian` over every vertex, written out: as calls they were a fifth of all the garbage of a walk through the city (2.4 GB a minute). */
export function bendGeometry(g: THREE.BufferGeometry, bend: Bend) {
  const pos = g.getAttribute('position').array as Float32Array, nor = g.getAttribute('normal').array as Float32Array;
  const { hu, hv } = bend, [blx, blz] = bend.bl, [brx, brz] = bend.br;
  for (let i = 0; i < pos.length; i += 3) {
    const x = pos[i], z = pos[i + 2];
    const t = (z + hv) / (2 * hv);
    if (z <= -hv || t <= 0) continue;
    const s = (x + hu) / (2 * hu);
    const bx = blx + (brx - blx) * s, bz = blz + (brz - blz) * s;
    pos[i] = x + (bx - x) * t;
    pos[i + 2] = -hv + (bz + hv) * t;
    const nx = nor[i], ny = nor[i + 1], nz = nor[i + 2];
    if (nx === 0 && nz === 0) continue;
    const a = 1 + ((brx - blx) / (2 * hu) - 1) * t, b = (bx - x) / (2 * hv);
    const c = ((brz - blz) / (2 * hu)) * t, d = (bz + hv) / (2 * hv);
    const mx = d * nx - c * nz, my = (a * d - b * c) * ny, mz = -b * nx + a * nz;
    // (the length of a normal says how open the place is to the sky: kept)
    const k = Math.sqrt((nx * nx + ny * ny + nz * nz) / (mx * mx + my * my + mz * mz || 1));
    nor[i] = mx * k;
    nor[i + 1] = my * k;
    nor[i + 2] = mz * k;
  }
  g.boundingBox = null;
  g.boundingSphere = null;
}

const _x = new THREE.Vector3(), _z = new THREE.Vector3();

/** A collider in the bent building: a turned box where one fits to 4 cm, else the bent box as a solid prism. */
function bendCollider(s: ColliderSpec, bend: Bend): ColliderSpec {
  if (s.kind === 'trimesh') return s;
  const [cx, cz] = bendPoint(bend, s.center.x, s.center.z);
  if (s.kind === 'cylinder') return { ...s, center: new THREE.Vector3(cx, s.center.y, cz) };
  const q = s.rotation ?? new THREE.Quaternion();
  _x.set(s.half.x, 0, 0).applyQuaternion(q);
  _z.set(0, 0, s.half.z).applyQuaternion(q);
  // (a box tilted out of the level is a prop's: small, moved whole)
  if (Math.abs(_x.y) > 1e-3 || Math.abs(_z.y) > 1e-3) return { ...s, center: new THREE.Vector3(cx, s.center.y, cz) };
  const at = (i: number, k: number): Vec2 => [s.center.x + _x.x * i + _z.x * k, s.center.z + _x.z * i + _z.z * k];
  const from = [at(-1, -1), at(1, -1), at(1, 1), at(-1, 1)];
  if (from.every((p) => p[1] <= -bend.hv)) return s;
  const to = from.map((p) => bendPoint(bend, p[0], p[1])) as Quad;
  // The best turned box: along the quad's longer pair of sides.
  const mx = (to[0][0] + to[1][0] + to[2][0] + to[3][0]) / 4, mz = (to[0][1] + to[1][1] + to[2][1] + to[3][1]) / 4;
  const ax: Vec2 = [(to[1][0] + to[2][0] - to[0][0] - to[3][0]) / 4, (to[1][1] + to[2][1] - to[0][1] - to[3][1]) / 4];
  const az: Vec2 = [(to[2][0] + to[3][0] - to[0][0] - to[1][0]) / 4, (to[2][1] + to[3][1] - to[0][1] - to[1][1]) / 4];
  const lx = Math.hypot(ax[0], ax[1]), lz = Math.hypot(az[0], az[1]);
  const u: Vec2 = lx >= lz ? [ax[0] / lx, ax[1] / lx] : [az[1] / lz, -az[0] / lz];
  const area = Math.abs(ax[0] * az[1] - ax[1] * az[0]);
  const hx = lx >= lz ? lx : area / lz, hz = lx >= lz ? area / lx : lz;
  let off = 0;
  for (const [i, sx, sz] of [[0, -1, -1], [1, 1, -1], [2, 1, 1], [3, -1, 1]]) {
    off = Math.max(off, Math.hypot(mx + u[0] * hx * sx - u[1] * hz * sz - to[i][0], mz + u[1] * hx * sx + u[0] * hz * sz - to[i][1]));
  }
  if (off < 0.04) {
    return { kind: 'box', center: new THREE.Vector3(mx, s.center.y, mz), half: new THREE.Vector3(hx, s.half.y, hz), rotation: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(-u[1], u[0])) };
  }
  const geometry = prism(to, s.center.y - s.half.y, s.center.y + s.half.y);
  // (as a hollow mesh its inside read as open floor to the nav grid, and people walked into the walls)
  geometry.userData.solid = true;
  return { kind: 'trimesh', geometry };
}

/** A closed prism over a quad (12 triangles, faces outward). */
export function prism(q: Polygon, y0: number, y1: number): THREE.BufferGeometry {
  const n = q.length;
  const pos: number[] = [];
  for (const y of [y0, y1]) for (const p of q) pos.push(p[0], y, p[1]);
  const idx: number[] = [];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    idx.push(i, i + n, j + n, i, j + n, j);
  }
  // (positive in (x, z) runs clockwise seen from above)
  for (let i = 1; i + 1 < n; i++) idx.push(0, i, i + 1, n, n + i + 1, n + i);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}
