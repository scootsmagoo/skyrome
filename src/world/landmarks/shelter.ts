/**
 * How much open air each corner of a public building sees, baked once when it is built.
 *
 * The fill light (sky probe and environment map) is the same everywhere, so the back wall of a
 * portico, the inside of an arch and the front that faces the square were all lit alike, and a facade in
 * shade was one pale sheet (the screen-space AO reaches half a metre and fades out by 70 m). Here the
 * landmark's own triangles fill a coarse grid of cells, rays run from each vertex through it, and the
 * share of the sky they reach is kept as the LENGTH of the vertex normal: no new attribute, no
 * memory, no draw. The shader reads it as `vSkShelter` (textures/shelterPatch.ts) and dims the fill light only;
 * sunlight has its shadow map. Whatever renormalises a normal just goes back to "open".
 *
 * Columns and statues are instances of one shape, so they carry no shelter of their own: they stay light
 * before a darker wall, which is how a colonnade reads from afar. They do shade what is behind them.
 */
import * as THREE from 'three';
import { SHELTER_MIN } from '../../gfx/textures/shelterPatch';

/** Cell size (m; coarser for the minor buildings), and the most cells one landmark may take (the cells grow to fit). */
const CELL = 0.7;
export const COARSE_CELL = 0.9;
const MAX_CELLS = 2_500_000;
const MAX_CELL = 1.3;
/** How far a ray looks (m). */
const REACH = 14;
/** Every cell near the wall, then in longer strides: what stands further off weighs less. */
const STRIDES = [1, 2, 3, 4, 5, 6, 8, 10, 12, 15, 18, 21];
/** What a blocked direction still gives: light off the lit walls and floor around. */
const BOUNCE = 0.12;
/** How far below a ceiling its floor may be (m). */
const FLOOR = 24;
/** Not masonry: it neither shades nor is shaded. */
const SOFT = /fabric|foliage|leaf|ivy|grass|water|glow|flame|window|inscription|interior/i;

/** Ray directions: low, middle and straight up, and a low ring looking down for ceilings and soffits. */
const DIRS: [number, number, number][] = [[0, 1, 0]];
for (const [el, n] of [[-0.25, 5], [0.2, 7], [0.8, 7]] as const)
  for (let k = 0; k < n; k++) {
    const a = ((k + 0.5) / n) * Math.PI * 2;
    DIRS.push([Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el)]);
  }

/** The same, flat: x y z, and one over each (what is left of the box divided by the step). */
const D = Float64Array.from(DIRS.flatMap(([x, y, z]) => [x, y, z, 1 / (Math.abs(x) + 1e-9), 1 / (Math.abs(y) + 1e-9), 1 / (Math.abs(z) + 1e-9)]));

/** Square of the distance between two corners. */
function dist2(p: ArrayLike<number>, a: number, b: number): number {
  const x = p[a] - p[b], y = p[a + 1] - p[b + 1], z = p[a + 2] - p[b + 2];
  return x * x + y * y + z * z;
}

/** A box of cells, filled where there is masonry. */
export class CellGrid {
  readonly nx: number;
  readonly ny: number;
  readonly nz: number;
  readonly data: Uint8Array;
  // One answer per cell and rough facing: a cell's first question gives it 27 places in `known`.
  private readonly slot: Int32Array;
  private known = new Float32Array(27 * 1024).fill(-2);
  private slots = 1;
  private readonly strides: number[];
  private readonly hops: Int32Array;
  constructor(readonly box: THREE.Box3, readonly cell: number) {
    const s = box.getSize(new THREE.Vector3());
    this.nx = Math.ceil(s.x / cell) + 3;
    this.ny = Math.ceil(s.y / cell) + 3;
    this.nz = Math.ceil(s.z / cell) + 3;
    this.data = new Uint8Array(this.nx * this.ny * this.nz);
    this.slot = new Int32Array(this.data.length);
    this.strides = STRIDES.filter((n) => n * cell <= REACH);
    const S = this.strides.length;
    this.hops = new Int32Array(DIRS.length * S);
    DIRS.forEach(([x, y, z], r) => {
      this.strides.forEach((n, s) => (this.hops[r * S + s] = (Math.round(z * n) * this.ny + Math.round(y * n)) * this.nx + Math.round(x * n)));
    });
  }
  /** Index of the cell at a point, or −1 outside. */
  at(x: number, y: number, z: number): number {
    const i = Math.floor((x - this.box.min.x) / this.cell) + 1;
    const j = Math.floor((y - this.box.min.y) / this.cell) + 1;
    const k = Math.floor((z - this.box.min.z) / this.cell) + 1;
    if (i < 0 || j < 0 || k < 0 || i >= this.nx || j >= this.ny || k >= this.nz) return -1;
    return (k * this.ny + j) * this.nx + i;
  }
  fill(x: number, y: number, z: number) {
    const c = this.at(x, y, z);
    if (c >= 0) this.data[c] = 1;
  }
  /** Fill the cells a triangle passes through (points in rows parallel to its longest edge). */
  triangle(p: ArrayLike<number>, a: number, b: number, c: number) {
    const ab = dist2(p, a, b), bc = dist2(p, b, c), ca = dist2(p, c, a);
    const most = Math.max(ab, bc, ca);
    // Most of a building's triangles are smaller than a cell: its corners will do.
    if (most < this.cell * this.cell) {
      this.fill(p[a], p[a + 1], p[a + 2]);
      this.fill(p[b], p[b + 1], p[b + 2]);
      this.fill(p[c], p[c + 1], p[c + 2]);
      return;
    }
    const len = Math.sqrt(most);
    const u = most === ab ? a : most === bc ? b : c;
    const v = most === ab ? b : most === bc ? c : a;
    const w = most === ab ? c : most === bc ? a : b;
    const step = this.cell * 0.7;
    const ux = p[v] - p[u], uy = p[v + 1] - p[u + 1], uz = p[v + 2] - p[u + 2];
    const wx = p[w] - p[u], wy = p[w + 1] - p[u + 1], wz = p[w + 2] - p[u + 2];
    const cx = uy * wz - uz * wy, cy = uz * wx - ux * wz, cz = ux * wy - uy * wx;
    const rows = Math.ceil(Math.sqrt(cx * cx + cy * cy + cz * cz) / len / step);
    for (let r = 0; r <= rows; r++) {
      const t = rows ? r / rows : 0;
      const n = Math.ceil((len * (1 - t)) / step);
      for (let i = 0; i <= n; i++) {
        const s = n ? (i / n) * (1 - t) : 0;
        this.fill(p[u] + ux * s + wx * t, p[u + 1] + uy * s + wy * t, p[u + 2] + uz * s + wz * t);
      }
    }
  }
  /** Share of the open air (0..1) that a face with normal n sees from the cell of a point just off it, or −1 inside masonry. */
  open(x: number, y: number, z: number, nx: number, ny: number, nz: number): number {
    const c = this.at(x, y, z);
    if (c < 0) return 1;
    if (this.data[c]) return -1;
    let at = this.slot[c];
    if (!at) {
      at = this.slot[c] = this.slots++;
      if (this.slots * 27 > this.known.length) {
        const more = new Float32Array(this.known.length * 2).fill(-2);
        more.set(this.known);
        this.known = more;
      }
    }
    at = at * 27 + (nx > 0.38 ? 18 : nx < -0.38 ? 0 : 9) + (ny > 0.38 ? 6 : ny < -0.38 ? 0 : 3) + (nz > 0.38 ? 2 : nz < -0.38 ? 0 : 1);
    if (this.known[at] > -2) return this.known[at];
    // The ray's cells are the same few hops from any cell: a flat list of index offsets per direction.
    const { strides, hops, data } = this;
    const S = strides.length;
    const far = REACH / this.cell + 1;
    const i = c % this.nx;
    const j = Math.floor(c / this.nx) % this.ny;
    const k = Math.floor(c / this.nx / this.ny);
    let sum = 0;
    let all = 0;
    const x0 = i + 0.49, x1 = this.nx - 1.5 - i, y0 = j + 0.49, y1 = this.ny - 1.5 - j, z0 = k + 0.49, z1 = this.nz - 1.5 - k;
    for (let r = 0, q = 0; r < DIRS.length; r++, q += 6) {
      const cos = D[q] * nx + D[q + 1] * ny + D[q + 2] * nz;
      if (cos < 0.12) continue;
      all += cos;
      // Steps left before the ray leaves the box (nothing stands outside it).
      const out = Math.min((D[q] > 0 ? x1 : x0) * D[q + 3], (D[q + 1] > 0 ? y1 : y0) * D[q + 4], (D[q + 2] > 0 ? z1 : z0) * D[q + 5]);
      let hit = 0;
      for (let s = 0; s < S && strides[s] <= out; s++)
        if (data[c + hops[r * S + s]]) {
          hit = 1 - (strides[s] / far) ** 2;
          break;
        }
      sum += cos * (1 - hit * (1 - BOUNCE));
    }
    let v = all > 0 ? sum / all : 1;
    // A ceiling has its light off the floor below: as much as that floor sees of the sky.
    if (ny < -0.5)
      for (let s = 1; s * this.cell < FLOOR; s++) {
        const o = this.at(x, y - s * this.cell, z);
        if (o < 0) break;
        if (!this.data[o]) continue;
        if (s > 1) v *= 0.4 + 0.6 * Math.max(0, this.open(x, y - (s - 1) * this.cell, z, 0, 1, 0));
        break;
      }
    return (this.known[at] = v); // (asking for the floor may have moved `known`: `at` is an index, not a view)
  }
  /**
   * The same for a point ON a face. A wall behind a relief, an inscription or a half column is inside filled cells
   * just off its surface: step out until there is air (what stands there is thin; the wall is as open as its front).
   */
  openOf(x: number, y: number, z: number, nx: number, ny: number, nz: number): number {
    for (let k = 1.05; k < 3.2; k++) {
      const d = k * this.cell;
      const o = this.open(x + nx * d, y + ny * d, z + nz * d, nx, ny, nz);
      if (o >= 0) return o;
    }
    return -1;
  }
}

/** Shelter from the open share: a face that sees half the sky is clearly darker, none is black. */
export const shelterOf = (open: number) => {
  const x = Math.min(1, Math.max(0, open));
  return SHELTER_MIN + (1 - SHELTER_MIN) * x * (0.75 + 0.25 * x);
};

const done = new WeakSet<THREE.BufferGeometry>();
const v = new THREE.Vector3();

/** An attribute's numbers as plain floats, xyz (its own array where it can be: do not write to it). */
function xyz(a: THREE.BufferAttribute): Float32Array {
  if (a.array instanceof Float32Array && a.itemSize === 3 && !(a as unknown as { isInterleavedBufferAttribute?: boolean }).isInterleavedBufferAttribute) return a.array;
  const out = new Float32Array(a.count * 3);
  for (let i = 0; i < a.count; i++) (out[i * 3] = a.getX(i)), (out[i * 3 + 1] = a.getY(i)), (out[i * 3 + 2] = a.getZ(i));
  return out;
}

/** Vertex positions of a mesh in the frame of `inv`. */
function positions(mesh: THREE.Mesh, inv: THREE.Matrix4): Float32Array {
  const p = xyz(mesh.geometry.getAttribute('position') as THREE.BufferAttribute);
  const m = new THREE.Matrix4().multiplyMatrices(inv, mesh.matrixWorld).elements;
  const out = new Float32Array(p.length);
  for (let i = 0; i < p.length; i += 3) {
    const x = p[i], y = p[i + 1], z = p[i + 2];
    out[i] = m[0] * x + m[4] * y + m[8] * z + m[12];
    out[i + 1] = m[1] * x + m[5] * y + m[9] * z + m[13];
    out[i + 2] = m[2] * x + m[6] * y + m[10] * z + m[14];
  }
  return out;
}

export const shelterStats = { ms: 0, landmarks: 0, vertices: 0 };

/** Bake the shelter of every plain mesh under `root` into its normals. Returns the vertices touched. */
export function bakeShelter(root: THREE.Object3D, size = CELL): number {
  const t0 = performance.now();
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const parts: { mesh: THREE.Mesh; p: Float32Array }[] = [];
  const posts: { x: number; z: number; y0: number; y1: number }[] = [];
  const box = new THREE.Box3();
  const im = new THREE.Matrix4();
  const walk = (o: THREE.Object3D) => {
    if (!o.visible || o.name === 'forest' || o.name.includes(':lod') || o.name.includes('grove')) return;
    const mesh = o as THREE.Mesh;
    const mat = mesh.material as THREE.Material | undefined;
    if (mesh.isMesh && mat && !Array.isArray(mat) && !mat.transparent && !SOFT.test(mat.name) && !(mesh as THREE.SkinnedMesh).isSkinnedMesh) {
      const g = mesh.geometry;
      const inst = o as THREE.InstancedMesh;
      if (inst.isInstancedMesh) {
        if (!g.boundingBox) g.computeBoundingBox();
        const b = g.boundingBox!;
        // Tall and slim: a column. It stands as a post of cells.
        if (b.max.y - b.min.y > 2.5 * Math.max(b.max.x - b.min.x, b.max.z - b.min.z))
          for (let i = 0; i < inst.count; i++) {
            inst.getMatrixAt(i, im);
            im.premultiply(mesh.matrixWorld).premultiply(inv);
            v.set((b.min.x + b.max.x) / 2, b.min.y, (b.min.z + b.max.z) / 2).applyMatrix4(im);
            const [x, y0, z] = [v.x, v.y, v.z];
            v.set((b.min.x + b.max.x) / 2, b.max.y, (b.min.z + b.max.z) / 2).applyMatrix4(im);
            if (v.y - y0 > 2) {
              posts.push({ x, z, y0, y1: v.y });
              box.expandByPoint(v);
            }
          }
      } else if (g.getAttribute('position')?.array && g.getAttribute('normal')?.array && !done.has(g)) {
        const p = positions(mesh, inv);
        parts.push({ mesh, p });
        const { min, max } = box;
        for (let i = 0; i < p.length; i += 3) {
          const x = p[i], y = p[i + 1], z = p[i + 2];
          if (x < min.x) min.x = x;
          if (x > max.x) max.x = x;
          if (y < min.y) min.y = y;
          if (y > max.y) max.y = y;
          if (z < min.z) min.z = z;
          if (z > max.z) max.z = z;
        }
      }
    }
    for (const c of o.children) walk(c);
  };
  walk(root);
  let touched = 0;
  if (parts.length && box.max.y - box.min.y > 2) {
    const s = box.getSize(new THREE.Vector3());
    const cell = Math.max(size, Math.cbrt((s.x * s.y * s.z) / MAX_CELLS));
    if (cell <= MAX_CELL) {
      const grid = new CellGrid(box, cell);
      for (const { mesh, p } of parts) {
        const ix = mesh.geometry.index?.array;
        const n = ix ? ix.length : p.length / 3;
        for (let i = 0; i < n; i += 3) grid.triangle(p, (ix ? ix[i] : i) * 3, (ix ? ix[i + 1] : i + 1) * 3, (ix ? ix[i + 2] : i + 2) * 3);
      }
      for (const c of posts) for (let y = c.y0; y < c.y1; y += cell * 0.7) grid.fill(c.x, y, c.z);
      for (const { mesh, p } of parts) touched += shade(mesh, p, grid, inv);
    }
  }
  shelterStats.ms += performance.now() - t0;
  shelterStats.landmarks++;
  shelterStats.vertices += touched;
  return touched;
}

/** What a triangle sunk in other pieces altogether is given (seldom seen; a dark one would show if it were). */
const BURIED = 0.6;
/** A triangle longer than this (m) is asked along its edges too, at these shares. */
const LONG = 4;
const ALONG = [0.35, 0.65];

/** One number for a corner's place (2 cm) and facing: two 26-bit hashes side by side. */
function cornerKey(p: Float32Array, N: Float32Array, q: number): number {
  let h = 17, l = 5381;
  for (let k = 0; k < 6; k++) {
    const v = Math.round((k < 3 ? p[q + k] : N[q + k - 3]) * 50);
    h = Math.imul(h ^ v, 0x5bd1e995) ^ (h >>> 13);
    l = Math.imul(l, 33) + Math.imul(v, 0x9e3779b1);
    l ^= l >>> 15;
  }
  return (h >>> 6) * 0x4000000 + (l >>> 6);
}

function shade(mesh: THREE.Mesh, p: Float32Array, grid: CellGrid, inv: THREE.Matrix4): number {
  const g = mesh.geometry;
  done.add(g);
  const nor = g.getAttribute('normal') as THREE.BufferAttribute;
  const ix = g.index?.array;
  const verts = p.length / 3;
  const n = ix ? ix.length : verts;
  // Normals in the landmark's frame (mostly the mesh's own).
  const raw = xyz(nor);
  const m = new THREE.Matrix3().getNormalMatrix(new THREE.Matrix4().multiplyMatrices(inv, mesh.matrixWorld)).elements;
  let N = raw;
  if (m.some((v, i) => Math.abs(v - (i % 4 ? 0 : 1)) > 1e-3)) {
    N = new Float32Array(verts * 3);
    for (let i = 0; i < N.length; i += 3) {
      const x = raw[i], y = raw[i + 1], z = raw[i + 2];
      const X = m[0] * x + m[3] * y + m[6] * z, Y = m[1] * x + m[4] * y + m[7] * z, Z = m[2] * x + m[5] * y + m[8] * z;
      const l = Math.sqrt(X * X + Y * Y + Z * Z) || 1; // not Math.hypot: it allocates
      (N[i] = X / l), (N[i + 1] = Y / l), (N[i + 2] = Z / l);
    }
  }
  const sum = new Float32Array(verts);
  const cnt = new Uint16Array(verts);
  const o = [0, 0, 0];
  const metal = ((mesh.material as THREE.MeshStandardMaterial).metalness ?? 0) > 0.5;
  // Per way a small triangle can face: where one was asked last, and the answer.
  const last = new Float64Array(24).fill(NaN);
  const near = (grid.cell * 0.3) ** 2;
  // The two halves of a long wall lean on their own means: what they give a corner they share is averaged, or the diagonal shows.
  const shared = new Map<number, { f: number; n: number; at: number[] }>();
  for (let i = 0; i < n; i += 3) {
    const a = (ix ? ix[i] : i) * 3, b = (ix ? ix[i + 1] : i + 1) * 3, c = (ix ? ix[i + 2] : i + 2) * 3;
    const cx = (p[a] + p[b] + p[c]) / 3, cy = (p[a + 1] + p[b + 1] + p[c + 1]) / 3, cz = (p[a + 2] + p[b + 2] + p[c + 2]) / 3;
    const size = Math.sqrt(Math.max(dist2(p, a, b), dist2(p, b, c), dist2(p, c, a)));
    // Not a metal's rounded faces (a gilded horse, a ram): on their polish every step between cells shows as a patch.
    if (metal && dist2(N, a, b) + dist2(N, a, c) > 1e-4) {
      sum[a / 3]++, cnt[a / 3]++;
      sum[b / 3]++, cnt[b / 3]++;
      sum[c / 3]++, cnt[c / 3]++;
      continue;
    }
    // A piece of ornament smaller than half a cell is asked once.
    if (size < grid.cell * 0.5) {
      const x = N[a], y = N[a + 1], z = N[a + 2], ax = Math.abs(x), ay = Math.abs(y), az = Math.abs(z);
      // (facing the nearest of six ways, and the last answer again a hand's breadth on: a capital is thousands of these)
      const way = ay >= ax && ay >= az ? (y > 0 ? 2 : 3) : ax >= az ? (x > 0 ? 0 : 1) : z > 0 ? 4 : 5;
      const e = way * 4;
      const dx = cx - last[e], dy = cy - last[e + 1], dz = cz - last[e + 2];
      if (!(dx * dx + dy * dy + dz * dz < near)) {
        const w = grid.openOf(cx, cy, cz, way < 2 ? 1 - way * 2 : 0, way === 2 ? 1 : way === 3 ? -1 : 0, way > 3 ? 9 - way * 2 : 0);
        (last[e] = cx), (last[e + 1] = cy), (last[e + 2] = cz), (last[e + 3] = shelterOf(w >= 0 ? w : BURIED));
      }
      const f = last[e + 3];
      (sum[a / 3] += f), cnt[a / 3]++;
      (sum[b / 3] += f), cnt[b / 3]++;
      (sum[c / 3] += f), cnt[c / 3]++;
      continue;
    }
    let good = 0;
    let mean = 0;
    const ask = (x: number, y: number, z: number, q: number) => {
      const w = grid.openOf(x, y, z, N[q], N[q + 1], N[q + 2]);
      if (w >= 0) (mean += w), good++;
      return w;
    };
    for (let k = 0; k < 3; k++) {
      const q = k === 0 ? a : k === 1 ? b : c;
      const dx = cx - p[q], dy = cy - p[q + 1], dz = cz - p[q + 2];
      // A little in from the corner, which is often sunk in the next piece of the building.
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      const t = d > 1e-4 ? Math.min(0.35, 0.5 / d) : 0;
      o[k] = ask(p[q] + dx * t, p[q + 1] + dy * t, p[q + 2] + dz * t, q);
    }
    // A long triangle (a course of ashlar the length of a wall) knows only its ends: ask along it too, and lean on the mean.
    const long = size > LONG;
    if (long)
      for (let k = 0; k < 3; k++) {
        const q = k === 0 ? a : k === 1 ? b : c, r = k === 0 ? b : k === 1 ? c : a;
        for (const t of ALONG) ask(cx * 0.2 + (p[q] * (1 - t) + p[r] * t) * 0.8, cy * 0.2 + (p[q + 1] * (1 - t) + p[r + 1] * t) * 0.8, cz * 0.2 + (p[q + 2] * (1 - t) + p[r + 2] * t) * 0.8, q);
      }
    mean = good ? mean / good : BURIED;
    for (let k = 0; k < 3; k++) {
      const j = (k === 0 ? a : k === 1 ? b : c) / 3;
      const w = o[k] < 0 ? mean : long ? o[k] * 0.3 + mean * 0.7 : o[k];
      const f = shelterOf(w);
      if (!long) {
        (sum[j] += f), cnt[j]++;
        continue;
      }
      const q = j * 3;
      const key = cornerKey(p, N, q);
      const c0 = shared.get(key);
      if (c0) (c0.f += f), c0.n++, c0.at.push(j);
      else shared.set(key, { f, n: 1, at: [j] });
    }
  }
  for (const { f, n, at } of shared.values()) for (const j of at) (sum[j] += f / n), cnt[j]++;
  for (let i = 0; i < verts; i++) {
    if (!cnt[i]) continue;
    const x = raw[i * 3], y = raw[i * 3 + 1], z = raw[i * 3 + 2];
    const l = Math.sqrt(x * x + y * y + z * z) || 1;
    // (times the length it came with: AddOptions.shelter)
    const f = Math.max(SHELTER_MIN, (Math.min(1, l) * sum[i]) / cnt[i]) / l;
    nor.setXYZ(i, x * f, y * f, z * f);
  }
  nor.needsUpdate = true;
  return verts;
}
