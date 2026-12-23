/**
 * The baked cloth library: garments settled offline by a cloth solver (tools/characters/drape/) on the reference
 * bodies, loaded from public/models/garments/<sex>.glb, and bound once per (sex, garment, LOD) to the reference
 * body of the same LOD (bind.ts). fit.ts fits them to each person.
 *
 * GLB contract (one file per sex): meshes `<id>_lod<k>` (k = 0..2) in the reference bind pose (game space) with
 * TEXCOORD_0 = pattern coordinates (on the flat cloth), TEXCOORD_1 = (distance to the nearest bordered edge,
 * ambient occlusion), TEXCOORD_2 = (part id, 1 on the turned hem's rim). Packed (KHR_mesh_quantization): positions
 * are int16 in 1/16384 m (the node's scale), pattern coordinates and border distances unorm16 of 8 m.
 */
import { refRig } from '../refs';
import type * as THREE from 'three';
import type { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { Sex } from '../../../appearance';
import { B } from '../../rig';
import type { BodyArrays } from '../morph';
import { TriGrid, bindGarment, coverMask, transferWeights, type Binding, type CoverOptions, type WeightPolicy, type BindOptions } from './bind';

export const BAKED_IDS = ['top', 'slip', 'tunic_short', 'tunic_knee', 'tunic_long', 'toga', 'toga_velata', 'stola', 'palla', 'paenula', 'sagum', 'lacerna'] as const;
export type BakedId = (typeof BAKED_IDS)[number];

export interface BakedMesh {
  position: Float32Array;
  normal: Float32Array;
  index: Uint16Array | Uint32Array;
  /** Pattern coordinates (u, v) in metres. */
  pattern: Float32Array;
  /** Distance to the nearest bordered edge (m; 9 where the garment has none). */
  border: Float32Array;
  ao: Float32Array;
  part: Uint8Array;
  rim: Uint8Array;
}

/** The reference body of a sex at a LOD (RealBody hands these over once its templates are loaded). */
export type TemplateSource = (sex: Sex, lod: number) => { body: BodyArrays; index: ArrayLike<number> } | null;

const meshes = new Map<string, BakedMesh>();
let templateOf: TemplateSource | null = null;
let loaded = false;
/** The rules of each garment (fit.ts registers them when it loads), so the bindings can be made at load time. */
let warmUp: (() => Iterable<unknown>) | null = null;

/** Work that fills the caches of the common outfits a step at a time (shells.ts). */
export function registerWarmUp(fn: () => Iterable<unknown>) {
  warmUp = fn;
}

let rulesOf: ((sex: Sex, id: BakedId) => GarmentRules) | null = null;

export function registerGarmentRules(fn: (sex: Sex, id: BakedId) => GarmentRules) {
  rulesOf = fn;
}

const key = (sex: Sex, id: BakedId, lod: number) => `${sex}:${id}:${lod}`;

/** `?cloth=procedural` keeps the C3a procedural garments (A/B comparisons). */
function disabled(): boolean {
  try {
    return new URLSearchParams(globalThis.location?.search ?? '').get('cloth') === 'procedural';
  } catch {
    return false;
  }
}

/**
 * Load the baked garments of both sexes. Missing files are fine (every garment then falls back to its
 * procedural shell). Called from loadRealBodies once the body templates exist.
 */
export async function loadBakedGarments(loader: GLTFLoader, baseUrl: string, templates: TemplateSource): Promise<void> {
  templateOf = templates;
  if (disabled()) return;
  await Promise.all(
    (['male', 'female'] as const).map(async (sex) => {
      let scene: THREE.Object3D;
      try {
        scene = (await loader.loadAsync(`${baseUrl}models/garments/${sex}.glb`)).scene;
      } catch {
        return;
      }
      scene.traverse((o) => {
        const m = /^([a-z_]+)_lod([0-2])$/.exec(o.name);
        const mesh = o as THREE.Mesh;
        if (!m || !mesh.isMesh || !(BAKED_IDS as readonly string[]).includes(m[1])) return;
        meshes.set(key(sex, m[1] as BakedId, Number(m[2])), readMesh(mesh.geometry, mesh.scale.x));
      });
    }),
  );
  loaded = true;
  // Bind everything now, a garment at a time between frames (10 to 35 ms each at LOD 0, half a second all told):
  // done on first use instead, the first toga in view would stall a frame.
  if (rulesOf)
    for (const k of [...meshes.keys()]) {
      const [sex, id, lod] = k.split(':');
      boundGarment(sex as Sex, id as BakedId, Number(lod), rulesOf(sex as Sex, id as BakedId));
      await new Promise((r) => setTimeout(r, 0));
    }
  // The rest (which layer hides which, the shoes) is not waited for.
  void (async () => {
    for (const _ of warmUp?.() ?? []) await new Promise((r) => setTimeout(r, 4));
  })();
}

/** Metres of the packed pattern coordinates' and border distances' full range (tools/characters/drape/finish.mjs). */
const PATTERN_RANGE = 8;

function readMesh(g: THREE.BufferGeometry, scale: number): BakedMesh {
  const pos = g.getAttribute('position');
  const nrm = g.getAttribute('normal');
  const n = pos.count;
  const uv0 = g.getAttribute('uv');
  const uv1 = g.getAttribute('uv1');
  const uv2 = g.getAttribute('uv2');
  const position = new Float32Array(n * 3);
  const normal = new Float32Array(n * 3);
  const pattern = new Float32Array(n * 2);
  const border = new Float32Array(n);
  const ao = new Float32Array(n);
  const part = new Uint8Array(n);
  const rim = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    position[i * 3] = pos.getX(i) * scale;
    position[i * 3 + 1] = pos.getY(i) * scale;
    position[i * 3 + 2] = pos.getZ(i) * scale;
    const l = Math.hypot(nrm.getX(i), nrm.getY(i), nrm.getZ(i)) || 1;
    normal[i * 3] = nrm.getX(i) / l;
    normal[i * 3 + 1] = nrm.getY(i) / l;
    normal[i * 3 + 2] = nrm.getZ(i) / l;
    pattern[i * 2] = uv0.getX(i) * PATTERN_RANGE;
    pattern[i * 2 + 1] = uv0.getY(i) * PATTERN_RANGE;
    border[i] = uv1.getX(i) * PATTERN_RANGE;
    ao[i] = uv1.getY(i);
    part[i] = uv2.getX(i);
    rim[i] = uv2.getY(i);
  }
  return { position, normal, index: Uint16Array.from(g.index!.array as ArrayLike<number>), pattern, border, ao, part, rim };
}

export function bakedLoaded(): boolean {
  return loaded;
}

export function hasBaked(sex: Sex, id: BakedId, lod: number): boolean {
  return meshes.has(key(sex, id, lod)) && !!templateOf?.(sex, lod);
}

/** The triangles of a reference body (every morphed body of that sex and LOD shares them). */
export function bodyIndex(sex: Sex, lod: number): ArrayLike<number> | null {
  return templateOf?.(sex, lod)?.index ?? null;
}

/** The reference body itself. */
export function bodyTemplate(sex: Sex, lod: number) {
  return templateOf?.(sex, lod) ?? null;
}

/** For tests and tools: register a garment mesh and the template source directly. */
export function registerBaked(sex: Sex, id: BakedId, lod: number, mesh: BakedMesh, templates?: TemplateSource) {
  meshes.set(key(sex, id, lod), mesh);
  if (templates) templateOf = templates;
  loaded = true;
}

// ------------------------------------------------------------------------------------------------ binding cache

export interface BoundGarment {
  id: BakedId;
  mesh: BakedMesh;
  binding: Binding;
  skinIndex: Uint8Array;
  skinWeight: Float32Array;
  /** Reference body vertices this garment covers (per body vertex of the LOD). */
  hide: Uint8Array;
  /** The reference body's triangle index (the morphed body shares it). */
  bodyIndex: ArrayLike<number>;
  triangles: number;
}

export interface GarmentRules {
  bind?: BindOptions;
  /** Which skin a part of the garment hangs on: a sleeve only on the arm, a tunic's body never (any, when absent). */
  hangsOn?: (part: number) => 'arm' | 'trunk' | null;
  weights: (body: BodyArrays, mesh: BakedMesh) => WeightPolicy;
  cover: (body: BodyArrays, mesh: BakedMesh) => Omit<CoverOptions, 'eligible'> & { eligible: (v: number) => boolean };
}

const bound = new Map<string, BoundGarment>();
const grids = new Map<string, TriGrid>();

const ARM_BONES = new Set([B.upperArmL, B.forearmL, B.handL, B.fingersL, B.indexL, B.upperArmR, B.forearmR, B.handR, B.fingersR, B.indexR]);

/** Per triangle of a body: 1 where it is mostly the arm's. */
function armTriangles(body: BodyArrays, index: ArrayLike<number>): Uint8Array {
  const out = new Uint8Array(index.length / 3);
  for (let t = 0; t < out.length; t++) {
    let w = 0;
    for (let c = 0; c < 3; c++) for (let q = 0; q < 4; q++) if (ARM_BONES.has(body.skinIndex[index[t * 3 + c] * 4 + q])) w += body.skinWeight[index[t * 3 + c] * 4 + q];
    out[t] = w > 1.5 ? 1 : 0;
  }
  return out;
}

/** The garment bound to its reference body (computed on first use, then shared by every person). */
export function boundGarment(sex: Sex, id: BakedId, lod: number, rules: GarmentRules): BoundGarment | null {
  const k = key(sex, id, lod);
  let b = bound.get(k);
  if (b) return b;
  const mesh = meshes.get(k);
  const tpl = templateOf?.(sex, lod);
  if (!mesh || !tpl) return null;
  const gk = `${sex}:${lod}`;
  let grid = grids.get(gk);
  if (!grid) {
    grid = new TriGrid(tpl.body.position, tpl.index, 0.035);
    grids.set(gk, grid);
  }
  let bind = rules.bind;
  if (rules.hangsOn) {
    const arm = armTriangles(tpl.body, tpl.index);
    const on = rules.hangsOn;
    bind = {
      ...bind,
      filterOf: (i) => {
        const w = on(mesh.part[i]);
        return w === null ? undefined : (t) => arm[t] === (w === 'arm' ? 1 : 0);
      },
    };
  }
  const binding = bindGarment({ position: mesh.position, normal: mesh.normal, index: mesh.index }, { position: tpl.body.position, normal: tpl.body.normal, index: tpl.index }, grid, bind);
  const w = transferWeights(binding, tpl.body, tpl.index, 25, rules.weights(tpl.body, mesh));
  const cover = rules.cover(tpl.body, mesh);
  const gGrid = new TriGrid(mesh.position, mesh.index, 0.04);
  const hide = coverMask({ position: tpl.body.position, normal: tpl.body.normal, index: tpl.index }, gGrid, cover);
  b = { id, mesh, binding, skinIndex: w.skinIndex, skinWeight: w.skinWeight, hide, bodyIndex: tpl.index, triangles: mesh.index.length / 3 };
  bound.set(k, b);
  return b;
}

// ------------------------------------------------------------------------------------------------ layers

const covered = new Map<string, Uint8Array>();
const outers = new Map<string, { grid: TriGrid; position: Float32Array; normal: Float32Array; index: number[] } | null>();

/** The cloth worn over a garment (or its own outer parts) as one searchable surface. */
function outerGrid(sex: Sex, id: BakedId, lod: number, outer: BakedId[], outerParts?: number) {
  const k = `${outerParts === undefined ? '' : key(sex, id, lod)}|${sex}:${lod}|${outer.join(',')}|${outerParts ?? ''}`;
  let g = outers.get(k);
  if (g !== undefined) return g;
  const pos: number[] = [];
  const nrm: number[] = [];
  const idx: number[] = [];
  const add = (m: BakedMesh, keepTri: (t: number) => boolean) => {
    const base = pos.length / 3;
    for (let i = 0; i < m.position.length; i++) {
      pos.push(m.position[i]);
      nrm.push(m.normal[i]);
    }
    for (let t = 0; t < m.index.length / 3; t++) if (keepTri(t)) idx.push(base + m.index[t * 3], base + m.index[t * 3 + 1], base + m.index[t * 3 + 2]);
  };
  const own = meshes.get(key(sex, id, lod));
  if (own && outerParts !== undefined) add(own, (t) => own.part[own.index[t * 3]] >= outerParts);
  for (const o of outer) {
    const m = meshes.get(key(sex, o, lod));
    if (m) add(m, () => true);
  }
  const position = new Float32Array(pos);
  g = idx.length ? { grid: new TriGrid(position, idx, 0.04), position, normal: new Float32Array(nrm), index: idx } : null;
  outers.set(k, g);
  return g;
}

/** How far (m, on the reference body) an inner layer is kept behind the cloth over it. */
const TUCK = 0.016;
const tucks = new Map<string, Float32Array>();

/**
 * Per vertex of an inner layer, the step (m, reference body) that brings it TUCK behind the cloth worn over it. The
 * solver settles the layers a few millimetres apart; decimated, fitted to another body and walking, that is not enough,
 * and slivers of a tunic came through the palla.
 */
export function tuckUnder(sex: Sex, id: BakedId, lod: number, outer: BakedId[], outerParts?: number): Float32Array | null {
  const k = `${key(sex, id, lod)}|${outer.join(',')}|${outerParts ?? ''}`;
  let out = tucks.get(k);
  if (out) return out;
  const inner = meshes.get(key(sex, id, lod));
  const o = inner && outerGrid(sex, id, lod, outer, outerParts);
  if (!inner || !o) return null;
  const p = inner.position;
  out = new Float32Array(p.length);
  const h = { tri: 0, u: 0, v: 0, d2: 0 };
  const neck = refRig(sex).joints[B.neck * 3 + 1];
  for (let v = 0; v < p.length / 3; v++) {
    if (outerParts !== undefined && inner.part[v] >= outerParts) continue;
    const x = p[v * 3], y = p[v * 3 + 1], z = p[v * 3 + 2];
    let dx = 0, dy = 0, dz = 0;
    // Twice: a step away from one fold can bring it near the next.
    for (let pass = 0; pass < 2; pass++) {
      if (!o.grid.nearest(x + dx, y + dy, z + dz, 0.04, h)) break;
      const w = [1 - h.u - h.v, h.u, h.v];
      let nx = 0, ny = 0, nz = 0, qx = 0, qy = 0, qz = 0;
      for (let c = 0; c < 3; c++) {
        const t = o.index[h.tri * 3 + c] * 3;
        nx += o.normal[t] * w[c];
        ny += o.normal[t + 1] * w[c];
        nz += o.normal[t + 2] * w[c];
        qx += o.position[t] * w[c];
        qy += o.position[t + 1] * w[c];
        qz += o.position[t + 2] * w[c];
      }
      // Outward from the body's middle (a folded-over sheet turns its back out).
      const flip = nx * (x - Math.max(-0.1, Math.min(0.1, x))) + ny * 0.05 + nz * z < 0 ? -1 : 1;
      const l = flip * (Math.hypot(nx, ny, nz) || 1);
      nx /= l;
      ny /= l;
      nz /= l;
      const ex = x + dx - qx, ey = y + dy - qy, ez = z + dz - qz;
      const d = ex * nx + ey * ny + ez * nz;
      // Beside the outer cloth's edge, not behind it.
      if (Math.hypot(ex - nx * d, ey - ny * d, ez - nz * d) > 0.012) break;
      if (d <= -TUCK) break;
      dx -= nx * (d + TUCK);
      dy -= ny * (d + TUCK);
      dz -= nz * (d + TUCK);
    }
    // Round the neck there is no room for it: the tunic was pressed onto the skin, which came through at the neckline's
    // corners. A third there; the outer layer's depth (LAYER_DEPTH) does the rest.
    const k = outerParts === undefined && y > neck - 0.13 && Math.abs(x) < 0.17 ? 0.33 : 1;
    out[v * 3] = dx * k;
    out[v * 3 + 1] = dy * k;
    out[v * 3 + 2] = dz * k;
  }
  tucks.set(k, out);
  return out;
}

/** The height of the seat on the reference bodies (m). */
const SEAT = 0.86;

/**
 * Vertices of a garment (or of its inner parts) lying well under another layer: a ray out along the vertex normal
 * and four tilted ones all meet the outer cloth within 6 cm. Their triangles are dropped from the inner layer: they
 * cannot be seen, and decimating the two layers apart lets a chord of the outer cloth dip under a fold of the inner
 * one (a patch of the toga's wrap showed through its mantle). A 2 marks covered cloth that stays. `outer` lists other garments worn over this one;
 * `outerParts` instead takes this garment's own parts at or above that id (the toga's mantle over its wrap).
 */
export function coveredVertices(sex: Sex, id: BakedId, lod: number, outer: BakedId[], outerParts?: number): Uint8Array | null {
  const k = `${key(sex, id, lod)}|${outer.join(',')}|${outerParts ?? ''}`;
  let c = covered.get(k);
  if (c) return c;
  const inner = meshes.get(key(sex, id, lod));
  const grid = inner && outerGrid(sex, id, lod, outer, outerParts)?.grid;
  if (!inner || !grid) return null;
  c = coverMask({ position: inner.position, normal: inner.normal, index: inner.index }, grid, {
    maxDist: 0.06,
    tilt: 0.5,
    eligible: (v) => !inner.rim[v] && (outerParts === undefined || inner.part[v] < outerParts),
  });
  // Also what the outer cloth walls off all round: seen level from outside, a hand to either side, above and below, it
  // is always behind the outer layer, however far that stands off (a bell cloak's sides).
  const p = inner.position;
  for (let v = 0; v < c.length; v++) {
    if (c[v] || inner.rim[v] || (outerParts !== undefined && inner.part[v] >= outerParts)) continue;
    const x = p[v * 3], y = p[v * 3 + 1], z = p[v * 3 + 2];
    const th = Math.atan2(z, x);
    let ok = true;
    for (let r = 0; ok && r < 9; r++) {
      const a = th + ((r % 3) - 1) * 0.6;
      // From a little inside: here and there the two layers cross by a millimetre.
      ok = grid.raycast(x - 0.03 * Math.cos(a), y + [0, 0.08, -0.12][(r / 3) | 0], z - 0.03 * Math.sin(a), Math.cos(a), 0, Math.sin(a), 0.4) >= 0;
    }
    if (ok) c[v] = 1;
  }
  // The back of a skirt below the hip shows from within, between the knees, on whoever sits down: close by it stays whole.
  if (lod === 0 && outerParts === undefined) for (let v = 0; v < c.length; v++) if (c[v] && p[v * 3 + 1] < SEAT && p[v * 3 + 2] < 0) c[v] = 2;
  // Nor what lies round the neck: a mantle's neckline stands open, and one looks down into it.
  if (outerParts === undefined) {
    const neck = refRig(sex).joints[B.neck * 3 + 1];
    for (let v = 0; v < c.length; v++) if (p[v * 3 + 1] > neck - 0.11 && Math.abs(p[v * 3]) < 0.16) c[v] = 0;
  }
  covered.set(k, c);
  return c;
}
