/**
 * Realistic bodies: loading, per-appearance geometry, and the body of a HumanoidAvatar.
 *
 *   await loadRealBodies(game.renderer);       // GLBs + KTX2 maps (once; main.ts starts it at boot)
 *   const real = new RealBody(app, minLod);    // HumanoidAvatar does this: geometry for an appearance
 *   real.attach(avatar);                       // eyes, shells, head objects, correctives on its skeleton
 *
 * The GLB holds three LODs and the eyes in the bind pose of the reference rig (refs.ts), skinned to
 * the game's 25 bones by name. Only the vertex weights of the GLB skin are used: the avatar keeps
 * its own skeleton, so every animation, socket and IK target works unchanged. LOD 3 (about 400
 * triangles, for crowds far away) is made at load by vertex-cluster decimation of LOD 2.
 *
 * A body for an appearance is the template morphed to its rig (morph.ts), then dressed: the garment
 * rules of the procedural avatar are evaluated per vertex (garments/paint.ts) and the triangles are
 * assembled into a skin group and a cloth group (garments/assemble.ts). LOD 0 draws the two groups
 * with the realistic skin material and avatarMaterial; the far LODs are one avatarMaterial draw.
 * Geometry is cached per appearance (reference counted) and built per LOD on first need.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import type { Appearance, Sex } from '../../appearance';
import type { HumanoidAvatar } from '../HumanoidAvatar';
import { B, BONES, computeRig, type Rig } from '../rig';
import { avatarMaterial } from '../material';
import { realClothMaterial, realShellMaterial } from './garments/clothMaterial';
import { levels } from '../build/body';
import { buildArmorPieces } from '../build/armor';
import { buildLowerGarments } from '../build/garments';
import { buildCloak } from '../build/cloak';
import { headFrame } from '../build/head';
import { makeCtx, srgb } from '../build/common';
import { resolveOutfit } from '../build/outfit';
import { morphBody, type BodyArrays } from './morph';
import { refRig } from './refs';
import { eyeMaterial, IRIS_COLORS, skinMaterial } from './skin';
import { deformAttributes, deformTable, paramsOf, type DeformVertex } from './deform';
import { measureJaw } from './head/faceRig';
import { fitFace, setFaceRest, type FaceFit } from './head/faceFit';
import { applyFace, eyeShift, faceKey, faceOf, faceShapes, restingLids, type Face, type FaceShapes } from './head/identity';
import { farEyes, farFace } from './head/farFace';
import { headMeasureOf, measureHead } from './head/frame';
import { MOUTH } from './head/beard';
import { HandDriver } from '../anim/hands';
import { FaceDriver } from '../anim/face';
import { clusterDecimate, REAL_FAR_TRIS, realFarCells } from './decimate';
import { skinMarks, smoothGroin } from './bodyFit';
import { handParts, measureHand, reshapeHand, type HandMeasure, type HandParts } from './handShape';
import { paintBodySteps, type TorsoMeasure } from './garments/paint';
import { MeasuredProfile } from './garments/measured';
import { assembleBody } from './garments/assemble';
import { buildShells } from './garments/shells';
import { headCloth } from './garments/headCloth';
import { loadBakedGarments } from './garments/baked';
import { buildHead, type RealHead } from './head/index';
import { lite } from '../../../gfx/mobileLite';
import { dropTopMip, releaseCompressedAfterUpload } from '../../../gfx/release';
import { packSkinned } from './pack';
import { addCorrectives, updateCorrectives } from './corrective';
import type { RealContext } from './types';

/** Body LODs: 0 (11 k triangles), 1 (4 k), 2 (1.2 k), 3 (about 400, and 60 to 340 for the plain skirt, toga or cloak). */
export const REAL_LODS = 4;
/** LODs that have baked normal and AO maps. */
const MAP_LODS = 3;
/** Distances (m) beyond which LOD 1, 2 and 3 are used (with a little hysteresis). */
export const REAL_LOD_DISTANCE = [9, 22, 55] as const;
/** Eyes are a separate draw: only the LODs below this show them. */
const EYE_LODS = 1;
/** The LOD whose face is avatarMaterial's own pattern, with small eyes in its one draw (head/farFace.ts). */
const FACE_LOD = 1;
/** LODs that wear the painted face (a per-appearance skin material). */
const PAINT_LODS = 1;
/** LODs drawn as skin + cloth with the realistic skin material; the others are one avatarMaterial draw. */
const SPLIT_LODS = [true, false, false, false];
/**
 * Lazy LOD builds are spread out (all avatars): after a switch that built something (a body LOD,
 * hair) no avatar switches for this many milliseconds, counted from the END of that build, so two
 * 10–20 ms builds never land in one frame (perf audit 2026-10: they did, 30–40 ms frames).
 */
const BUILD_INTERVAL_MS = 24;
/** A switch that took longer than this built something. */
const BUILT_MS = 2;
/** The next finer LOD is built ahead (in stages) from this fraction of its distance... */
const PREBUILD_REACH = 1.15;
/** ...and a switch to it waits for that build down to this fraction (then it builds at once). */
const WAIT_UNTIL = 0.7;
/** Someone just made waits in the coarse body for their proper one and their head this long (ms), unless this near (m). */
const YOUNG_MS = 700;
const YOUNG_NEAR = 9;

interface Template {
  lods: BodyArrays[];
  uv: Float32Array[];
  index: (Uint16Array | Uint32Array)[];
  eyes: BodyArrays;
  eyeIndex: Uint16Array | Uint32Array;
  /** Eye centres in the reference pose (left, right). */
  eyeCenters: THREE.Vector3[];
  normalMaps: THREE.Texture[];
  aoMaps: THREE.Texture[];
  /** The measured hands (left, right) in the reference pose, and which digit each vertex of LOD 0..2 belongs to. */
  hands: (HandMeasure | null)[];
  handParts: HandParts[];
  /** LOD 0 vertices that bend in the shader (fingers, thumbs, jaw: real/deform.ts). */
  deform: Map<number, DeformVertex>;
  /** The face at rest: the eyes' opening, lids and lips (head/faceFit.ts). */
  face: FaceFit;
  /** The axes faces differ along, per LOD that has a face of its own (head/identity.ts). */
  shapes: FaceShapes[];
  /** What the skin shader does with each vertex of LOD 0 (bodyFit.ts). */
  marks: Float32Array;
}

const templates = new Map<Sex, Template>();
let loading: Promise<void> | null = null;
const readyListeners: (() => void)[] = [];
const baseUrl = (import.meta as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/';

export function realBodiesReady(): boolean {
  return templates.size === 2;
}

/** Call `cb` once the bodies are loaded (immediately when they are). */
export function whenRealBodiesReady(cb: () => void) {
  if (realBodiesReady()) cb();
  else readyListeners.push(cb);
}

/** `?avatar=classic` falls back to the procedural bodies everywhere. */
export function classicRequested(): boolean {
  try {
    return new URLSearchParams(globalThis.location?.search ?? '').get('avatar') === 'classic';
  } catch {
    return false;
  }
}

/** Load both bodies (GLB geometry + KTX2 maps). Safe to call repeatedly. */
export function loadRealBodies(renderer: THREE.WebGLRenderer): Promise<void> {
  loading ??= (async () => {
    const ktx2 = new KTX2Loader().setTranscoderPath(`${baseUrl}basis/`).setWorkerLimit(2).detectSupport(renderer);
    const gltf = new GLTFLoader();
    const loaded = await Promise.all(
      (['male', 'female'] as const).map(async (sex) => {
        const g = await gltf.loadAsync(`${baseUrl}models/people/${sex}.glb`);
        const tex = async (name: string) => {
          const t = await ktx2.loadAsync(`${baseUrl}textures/people/${sex}_${name}.ktx2`);
          t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
          t.colorSpace = THREE.NoColorSpace;
          // Shared by every skin material of the sex and LOD, never cloned: the transcoded levels
          // can go once uploaded (gfx/release; ~13 MB).
          releaseCompressedAfterUpload(t as THREE.Texture);
          // Phones: at 1024 px at most, and sent up now: a level nobody wears yet kept 17 MB of pixels for the whole play.
          if (lite.bodies) {
            if (t.image.width > 1024) dropTopMip(t);
            renderer.initTexture(t);
          }
          return t as THREE.Texture;
        };
        const normalMaps: THREE.Texture[] = [];
        const aoMaps: THREE.Texture[] = [];
        for (let i = 0; i < MAP_LODS; i++) {
          normalMaps.push(await tex(`n${i}`));
          aoMaps.push(await tex(`ao${i}`));
        }
        return [sex, extract(g.scene, normalMaps, aoMaps, sex)] as const;
      }),
    );
    for (const [sex, tpl] of loaded) templates.set(sex, tpl);
    // Baked cloth (garments/baked.ts), bound to these templates on first use.
    await loadBakedGarments(gltf, baseUrl, (sex, lod) => (lod < MAP_LODS && templates.get(sex) ? { body: templates.get(sex)!.lods[lod], index: templates.get(sex)!.index[lod] } : null));
    ktx2.dispose();
    for (const cb of readyListeners.splice(0)) cb();
  })();
  return loading;
}

function arrays(mesh: THREE.SkinnedMesh): BodyArrays {
  const geo = mesh.geometry;
  // The GLB's joint indices point into its own skin; remap them to the game's bone indices by name.
  const names = mesh.skeleton.bones.map((b) => b.name);
  const map = names.map((n) => (n in B ? B[n as keyof typeof B] : 0));
  const si = geo.getAttribute('skinIndex');
  const sw = geo.getAttribute('skinWeight');
  const idx = new Uint8Array(si.count * 4);
  const wt = new Float32Array(si.count * 4);
  for (let i = 0; i < si.count; i++) {
    for (let k = 0; k < 4; k++) {
      idx[i * 4 + k] = map[si.getComponent(i, k)];
      wt[i * 4 + k] = sw.getComponent(i, k);
    }
  }
  const tan = geo.getAttribute('tangent');
  return {
    position: Float32Array.from(geo.getAttribute('position').array as ArrayLike<number>),
    normal: Float32Array.from(geo.getAttribute('normal').array as ArrayLike<number>),
    tangent: tan ? Float32Array.from(tan.array as ArrayLike<number>) : undefined,
    skinIndex: idx,
    skinWeight: wt,
  };
}

function extract(scene: THREE.Object3D, normalMaps: THREE.Texture[], aoMaps: THREE.Texture[], sex: Sex): Template {
  scene.updateMatrixWorld(true);
  const find = (suffix: string) => {
    let found: THREE.SkinnedMesh | null = null;
    scene.traverse((o) => {
      if ((o as THREE.SkinnedMesh).isSkinnedMesh && o.name.endsWith(suffix)) found = o as THREE.SkinnedMesh;
    });
    if (!found) throw new Error(`real body: mesh ${suffix} missing in the GLB`);
    return found as THREE.SkinnedMesh;
  };
  const lods: BodyArrays[] = [];
  const uv: Float32Array[] = [];
  const index: (Uint16Array | Uint32Array)[] = [];
  for (let i = 0; i < MAP_LODS; i++) {
    const m = find(`lod${i}`);
    lods.push(arrays(m));
    uv.push(Float32Array.from(m.geometry.getAttribute('uv').array as ArrayLike<number>));
    index.push((m.geometry.index!.array as Uint16Array).slice());
  }
  // The hands, re-posed once for every LOD (handShape.ts): measured on LOD 0, the LODs share the bind pose.
  const hands: (HandMeasure | null)[] = [measureHand(lods[0], index[0], refRig(sex), 1), measureHand(lods[0], index[0], refRig(sex), -1)];
  const partsByLod: HandParts[] = [];
  for (let i = 0; i < MAP_LODS; i++) {
    const parts = handParts(lods[i].position.length / 3);
    for (const h of hands) if (h) reshapeHand(lods[i], h, refRig(sex), parts);
    partsByLod.push(parts);
  }
  if (sex === 'male') for (let i = 0; i < MAP_LODS; i++) smoothGroin(lods[i], index[i]);
  // The eyes and the face at rest (head/faceFit.ts), before anything is measured on or made from the heads.
  const em = find('eyes');
  const eyes = arrays(em);
  // Eye centres: the two clusters of the eye mesh (x > 0 is the figure's left).
  const c = [new THREE.Vector3(), new THREE.Vector3()];
  const n = [0, 0];
  for (let i = 0; i < eyes.position.length / 3; i++) {
    const k = eyes.position[i * 3] > 0 ? 0 : 1;
    c[k].x += eyes.position[i * 3];
    c[k].y += eyes.position[i * 3 + 1];
    c[k].z += eyes.position[i * 3 + 2];
    n[k]++;
  }
  c[0].divideScalar(n[0]);
  c[1].divideScalar(n[1]);
  let eyeR = 0;
  for (let i = 0; i < eyes.position.length / 3; i++)
    if (eyes.position[i * 3] > 0) eyeR = Math.max(eyeR, Math.hypot(eyes.position[i * 3] - c[0].x, eyes.position[i * 3 + 1] - c[0].y, eyes.position[i * 3 + 2] - c[0].z));
  const centers = c.map((v) => v.toArray());
  const m0 = measureHead(lods[0], sex);
  const face = fitFace(sex, lods, index[0], eyes, centers, eyeR, m0.chin + MOUTH.line * (m0.crown - m0.chin), m0.noseTip.z - 0.012);
  setFaceRest(sex, face);
  // LOD 3: decimated from LOD 2 (no maps, so no UVs or tangents).
  // Smaller cells on the head and the limbs keep their silhouette (a skull and a chin, legs with calves).
  const d = clusterDecimate(lods[2], index[2], REAL_FAR_TRIS, realFarCells());
  lods.push({ position: d.position, normal: d.normal, skinIndex: d.skinIndex, skinWeight: d.skinWeight });
  index.push(d.index);
  const jaw = measureJaw(lods[0], headMeasureOf(lods[0], sex), face);
  const deform = deformTable(hands, partsByLod[0], jaw, face, centers);
  return { lods, uv, index, eyes, eyeIndex: (em.geometry.index!.array as Uint16Array).slice(), eyeCenters: c, normalMaps, aoMaps, hands, handParts: partsByLod, deform, face, shapes: lods.slice(0, MAP_LODS).map((l) => faceShapes(l, sex, refRig(sex))), marks: skinMarks(sex, lods[0], refRig(sex)) };
}

// ---------------------------------------------------------------- per-appearance geometry

interface LodData {
  geometry: THREE.BufferGeometry;
  split: boolean;
  triangles: number;
  /** Shell garments for this LOD (geometry shared by every avatar with the entry), or null. */
  shells: THREE.BufferGeometry | null;
}

interface Entry {
  key: string;
  app: Appearance;
  rig: Rig;
  /** Whose face it is (head/identity.ts). */
  face: Face;
  eyes: THREE.BufferGeometry;
  /** Eye height of the morphed body (bind pose). */
  eyeY: number;
  lods: (LodData | null)[];
  refs: number;
  /** Whether a head module supplies the helmets (the rigid pieces then leave them out). */
  headHelmets: boolean;
  /** Bumped whenever `lods` is reset: a staged build begun before that is thrown away. */
  version: number;
}

const cache = new Map<string, Entry>();
/** LOD builds so far and their total time (ms), for the perf survey and the debug overlay. */
export const buildStats = { lods: 0, ms: 0, stageMax: { morph: 0, paint: 0, shells: 0, rigid: 0, assemble: 0, finish: 0, pack: 0 } };
/** Bodies kept for whoever comes along with the same one: fewer on a phone (half a megabyte each, and as much again on the GPU). */
const MAX_ENTRIES = lite.bodies ? 20 : 40;
let lastBuild = -Infinity;

/** Cache key: everything that changes the morph, the face or the painted garments (hair is the head module's). */
export function realKey(app: Appearance): string {
  // The hair's colour counts through the face it goes with (head/identity.ts), its cut does not.
  return JSON.stringify([faceKey(app), app.sex, app.age, app.build, Math.round(app.height * 1000), app.skin, app.garments, app.footwear ?? '', app.armor ?? null]);
}

/**
 * The template morphed to an entry's rig, per LOD (position, normal, tangent), for the newest few
 * entries only. Builds read them (paint, shells, head fitting) and nothing after: kept on every entry
 * they were ~40 MB at the Forum, plus the shell profiles keyed by them (~10 MB). Making one again is
 * a fraction of a millisecond and gives the same arrays (morphBody is deterministic); a staged build
 * keeps its own reference while it runs. Least recently used first (a Map keeps insertion order).
 */
const morphs = new Map<Entry, (BodyArrays | null)[]>();
const MAX_MORPHED = lite.bodies ? 4 : 12;

/** A template LOD with this person's own face (reference pose; the far LOD keeps the sculpt's). */
function withFace(tpl: Template, lod: number, e: Entry): BodyArrays {
  const src = tpl.lods[lod];
  const position = src.position.slice();
  const normal = src.normal.slice();
  applyFace(tpl.shapes[lod], e.face, position, normal);
  return { ...src, position, normal };
}

/**
 * Where each vertex of LOD 0 sits on the template's own head (metres from the head joint, before the person's
 * face and size): the painted face is drawn from it, so brows, lips and lids lie on the features wherever a
 * face has them. w is the vertex's skin mark (bodyFit.ts), always below 0.5: a geometry without the attribute reads 1.
 */
function facePositions(tpl: Template, sex: Sex, count: number): Float32Array {
  const p = tpl.lods[0].position;
  const J = refRig(sex).joints;
  const out = new Float32Array(count * 4);
  for (let v = 0; v < p.length / 3; v++) {
    out[v * 4] = Math.max(-1, Math.min(1, p[v * 3] - J[B.head * 3]));
    out[v * 4 + 1] = Math.max(-1, p[v * 3 + 1] - J[B.head * 3 + 1]);
    out[v * 4 + 2] = p[v * 3 + 2] - J[B.head * 3 + 2];
    out[v * 4 + 3] = tpl.marks[v];
  }
  return out;
}

function morphedBody(e: Entry, lod: number): BodyArrays {
  let list = morphs.get(e);
  if (list) {
    morphs.delete(e);
    morphs.set(e, list);
    const hit = list[lod];
    if (hit) return hit;
  } else {
    list = new Array<BodyArrays | null>(REAL_LODS).fill(null);
    morphs.set(e, list);
    if (morphs.size > MAX_MORPHED) morphs.delete(morphs.keys().next().value!);
  }
  const tpl = templates.get(e.app.sex)!;
  const src = tpl.lods[lod];
  const out = {
    position: new Float32Array(src.position.length),
    normal: new Float32Array(src.normal.length),
    tangent: src.tangent ? new Float32Array(src.tangent.length) : undefined,
  };
  morphBody(lod < MAP_LODS ? withFace(tpl, lod, e) : src, refRig(e.app.sex), e.rig, out);
  const b: BodyArrays = { position: out.position, normal: out.normal, tangent: out.tangent, skinIndex: src.skinIndex, skinWeight: src.skinWeight };
  list[lod] = b;
  return b;
}

function context(e: Entry, lod: 0 | 1 | 2): RealContext {
  return { app: e.app, rig: e.rig, sex: e.app.sex, lod, body: morphedBody(e, lod) };
}

/**
 * The rigid and lofted pieces on top of the painted body: armour (segmentata lames, galerus, cardiophylax,
 * scarf, helmets), belts, and, while no shell module supplies them, the procedural skirts, togas, pallae,
 * aprons and cloaks (the same lofts the classic avatar wears, anchored on the rig's joints). A head module
 * that supplies helmets replaces the procedural ones.
 */
function rigidPieces(e: Entry, lod: number, shells: boolean, torso: TorsoMeasure): THREE.BufferGeometry | null {
  const outfit = resolveOutfit(e.app);
  const a = outfit.armor;
  const o = e.headHelmets && a.helmet ? { ...outfit, armor: { ...a, helmet: undefined } } : outfit;
  const ctx = makeCtx(e.rig, e.app, o, lod === 0 ? 'high' : 'low');
  const L = levels(e.rig);
  const prof = new MeasuredProfile(ctx, L, torso);
  // The belt comes with the shells (garments/shells.ts), fitted to their cloth.
  if (!shells) {
    buildLowerGarments(ctx, L, prof);
    buildCloak(ctx, L, prof);
  }
  // The coarsest body wears its skirts and cloak, or it would walk about in its painted skin; no belts or armour.
  if (lod < 3) buildArmorPieces(ctx, L, prof, headFrame(ctx, L));
  if (lod === FACE_LOD) farEyes(ctx.b, e.app.sex, templates.get(e.app.sex)!.eyeCenters, e.face, refRig(e.app.sex), e.rig);
  if (ctx.b.triangleCount === 0) return null;
  return ctx.b.build();
}

/** Build a LOD now (all its stages in one go). */
function buildLod(e: Entry, lod: number): LodData {
  const it = buildLodSteps(e, lod);
  for (;;) {
    const r = it.next();
    if (r.done) return r.value;
  }
}

/**
 * A LOD build in stages (the painted body, the shells, the assembly, the rest), so a staged build
 * (`prebuild`, run a stage at a time by `stepRealBuilds`) never costs one frame the whole 15–25 ms
 * of LOD 0.
 */
function* buildLodSteps(e: Entry, lod: number): Generator<void, LodData, void> {
  let ms = 0;
  let t0 = performance.now();
  // The time of the stage that just ended (the longest of each kind is kept for the perf scripts).
  const stage = (kind: keyof typeof buildStats.stageMax) => {
    const now = performance.now();
    const d = now - t0;
    ms += d;
    if (d > buildStats.stageMax[kind]) buildStats.stageMax[kind] = d;
    t0 = now;
  };
  const tpl = templates.get(e.app.sex)!;
  const body = morphedBody(e, lod);
  const split = SPLIT_LODS[lod];
  stage('morph');
  yield;
  t0 = performance.now();
  // The paint yields every few thousand vertices: each of its steps is a step of this build.
  const paintSteps = paintBodySteps({ app: e.app, rig: e.rig, body, index: split ? tpl.index[lod] : undefined, lod });
  let painted = paintSteps.next();
  while (!painted.done) {
    stage('paint');
    yield;
    t0 = performance.now();
    painted = paintSteps.next();
  }
  const paint = painted.value;
  stage('paint');
  yield;
  t0 = performance.now();
  let shells: ReturnType<typeof buildShells> = null;
  if (lod <= 2) {
    shells = buildShells(context(e, lod as 0 | 1 | 2));
    stage('shells');
    yield;
    t0 = performance.now();
  }
  const rigid = rigidPieces(e, lod, !!shells, paint.torso);
  stage('rigid');
  yield;
  t0 = performance.now();
  const a = assembleBody({
    position: body.position,
    normal: body.normal,
    tangent: split ? body.tangent : undefined,
    uv: split ? tpl.uv[lod] : undefined,
    skinIndex: body.skinIndex,
    skinWeight: body.skinWeight,
    index: tpl.index[lod],
    paint,
    hide: shells?.hide ?? null,
    split,
    rigid,
  });
  stage('assemble');
  yield;
  t0 = performance.now();
  const geo = a.geometry;
  geo.name = `real:${e.app.sex}:lod${lod}`;
  if (lod <= 2) applyCorrectives(geo, a, context(e, lod as 0 | 1 | 2));
  if (lod === 3) farHead(geo, e);
  if (lod === FACE_LOD) farFace(e.app.sex, tpl.lods[lod], geo.getAttribute('surf').array as Uint8Array, refRig(e.app.sex));
  if (split) {
    // Fingers, thumbs and jaw bend in the skin shader (real/deform.ts); appended cloth copies stay still.
    const d = deformAttributes(tpl.deform, geo.getAttribute('position').count, refRig(e.app.sex), e.rig, eyeShift(e.face));
    geo.setAttribute('aDef0', new THREE.BufferAttribute(d.a0, 4));
    geo.setAttribute('aDef1', new THREE.BufferAttribute(d.a1, 4));
    geo.setAttribute('aFace', new THREE.BufferAttribute(facePositions(tpl, e.app.sex, geo.getAttribute('position').count), 4));
  }
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, e.rig.height * 0.5, 0), e.rig.height * 1.15);
  if (shells) shells.geometry.boundingSphere = geo.boundingSphere.clone();
  stage('finish');
  yield;
  t0 = performance.now();
  // Finished: smaller attributes on the CPU and the GPU alike (pack.ts; gore reads them through floatsOf).
  packSkinned(geo);
  if (shells) packSkinned(shells.geometry);
  stage('pack');
  buildStats.lods++;
  buildStats.ms += ms;
  return { geometry: geo, split, triangles: a.triangles, shells: shells?.geometry ?? null };
}

/** A LOD being built a stage per step ahead of need. */
interface StagedBuild {
  e: Entry;
  lod: number;
  version: number;
  it: Generator<void, LodData, void>;
}
const staged: StagedBuild[] = [];
/** People in the coarsest body (no hair, no headgear: `farHead` paints it) whose head will be wanted soon. */
const headless: RealBody[] = [];

/** Queue a staged build of an entry's LOD (no-op if it is built or queued already). */
function prebuild(e: Entry, lod: number) {
  if (e.lods[lod]) return;
  for (const j of staged) if (j.e === e && j.lod === lod && j.version === e.version) return;
  staged.push({ e, lod, version: e.version, it: buildLodSteps(e, lod) });
}

/** Keep a finished staged build if its entry still wants it; otherwise free it. */
function settle(j: StagedBuild, d: LodData) {
  if (cache.get(j.e.key) === j.e && j.version === j.e.version && !j.e.lods[j.lod]) {
    j.e.lods[j.lod] = d;
    return;
  }
  d.geometry.dispose();
  d.shells?.dispose();
}

/**
 * Run queued LOD builds for about `budgetMs` (one stage at least while any is queued). Called once
 * a frame (ActorSystem). Returns how many builds finished.
 */
export function stepRealBuilds(budgetMs: number): number {
  const t0 = performance.now();
  let done = 0;
  while (staged.length || headless.length) {
    if (!staged.length) {
      if (headless[0].stepHead()) headless.shift();
      if (performance.now() - t0 >= budgetMs) break;
      continue;
    }
    const j = staged[0];
    if (cache.get(j.e.key) !== j.e || j.version !== j.e.version || j.e.lods[j.lod]) {
      staged.shift(); // evicted, reset or built meanwhile
      continue;
    }
    const r = j.it.next();
    if (r.done) {
      staged.shift();
      settle(j, r.value);
      done++;
    }
    if (performance.now() - t0 >= budgetMs) break;
  }
  return done;
}

/** Staged builds waiting, bodies and heads (debug, tests). */
export function stagedBuilds(): number {
  return staged.length + headless.length;
}

/**
 * LOD 3 has no hair or headgear (the head objects stop at LOD 2): paint the crown of the head in the hair's
 * colour (or the helmet's metal, or the veil's cloth) so a far crowd keeps its dark heads and helmets.
 */
function farHead(geo: THREE.BufferGeometry, e: Entry) {
  const app = e.app;
  const veil = app.hair.style === 'veiled' || app.hair.style === 'vestal';
  if (app.hair.style === 'bald' && !app.armor?.helmet) return;
  const hex = app.armor?.helmet ? '#7d7b76' : veil ? app.garments.find((g) => g.kind === 'palla' || g.kind === 'toga')?.color ?? '#d8d0bf' : app.hair.color;
  const c = srgb(hex);
  const pos = geo.getAttribute('position');
  const col = geo.getAttribute('color');
  const si = geo.getAttribute('skinIndex');
  const sw = geo.getAttribute('skinWeight');
  const r = e.rig;
  const chin = r.height - r.headH;
  const jz = r.joints[B.head * 3 + 2];
  // A cap (helmet), or hair that comes down further at the back and sides than over the brow.
  // A veil falls from the head over the nape and the sides of the neck.
  const low = app.armor?.helmet ? 0.62 : veil ? -0.35 : 0.36;
  for (let v = 0; v < pos.count; v++) {
    let w = 0;
    for (let k = 0; k < 4; k++) if (si.getComponent(v, k) === B.head || (veil && si.getComponent(v, k) === B.neck)) w += sw.getComponent(v, k);
    if (w < 0.5) continue;
    const yf = (pos.getY(v) - chin) / r.headH;
    const front = Math.min(1, Math.max(0, (pos.getZ(v) - jz + 0.03 * r.s) / (0.11 * r.s)));
    const line = low + (0.8 - low) * front * front;
    if (yf < line) continue;
    col.setXYZ(v, c.r, c.g, c.b);
  }
}

/**
 * Let the corrective module add its morph targets to a template-ordered geometry, then carry them over to
 * the assembled one (appended copies take their source vertex's offsets, rigid pieces none).
 */
function applyCorrectives(geo: THREE.BufferGeometry, a: ReturnType<typeof assembleBody>, ctx: RealContext) {
  const t = new THREE.BufferGeometry();
  t.setAttribute('position', new THREE.BufferAttribute(ctx.body.position, 3));
  t.setAttribute('normal', new THREE.BufferAttribute(ctx.body.normal, 3));
  t.setAttribute('skinIndex', new THREE.BufferAttribute(Uint16Array.from(ctx.body.skinIndex as ArrayLike<number>), 4));
  t.setAttribute('skinWeight', new THREE.BufferAttribute(ctx.body.skinWeight as Float32Array, 4));
  addCorrectives(t, ctx);
  const total = geo.getAttribute('position').count;
  const morphs = t.morphAttributes as Record<string, THREE.BufferAttribute[]>;
  for (const key of Object.keys(morphs)) {
    (geo.morphAttributes as Record<string, THREE.BufferAttribute[]>)[key] = morphs[key].map((attr) => {
      const size = attr.itemSize;
      const out = new Float32Array(total * size);
      for (let v = 0; v < a.count; v++) for (let k = 0; k < size; k++) out[v * size + k] = attr.getComponent(v, k);
      for (let j = 0; j < a.source.length; j++) {
        const s = a.source[j];
        if (s >= 0) for (let k = 0; k < size; k++) out[(a.count + j) * size + k] = attr.getComponent(s, k);
      }
      const o = new THREE.BufferAttribute(out, size);
      o.name = attr.name;
      return o;
    });
  }
  geo.morphTargetsRelative = t.morphTargetsRelative;
  if (t.userData.morphTargetDictionary) geo.userData.morphTargetDictionary = t.userData.morphTargetDictionary;
}

/**
 * The eye attributes that are the same for every person of a sex (`eyeLocal`, skinning, triangles):
 * one attribute object each, so one CPU and one GPU copy, not one per look (memory audit, phase 3).
 */
const eyeShared = new Map<Sex, { eyeLocal: THREE.BufferAttribute; skinIndex: THREE.BufferAttribute; skinWeight: THREE.BufferAttribute; index: THREE.BufferAttribute }>();

function sharedEyes(sex: Sex, tpl: Template) {
  let s = eyeShared.get(sex);
  if (s) return s;
  // `eyeLocal` is the direction from the eye centre (pupil axis +z), from the template alone.
  const loc = new Float32Array(tpl.eyes.position.length);
  for (let i = 0; i < loc.length / 3; i++) {
    const c = tpl.eyeCenters[tpl.eyes.position[i * 3] > 0 ? 0 : 1];
    loc[i * 3] = tpl.eyes.position[i * 3] - c.x;
    loc[i * 3 + 1] = tpl.eyes.position[i * 3 + 1] - c.y;
    loc[i * 3 + 2] = tpl.eyes.position[i * 3 + 2] - c.z;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(Uint16Array.from(tpl.eyes.skinIndex as ArrayLike<number>), 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(Float32Array.from(tpl.eyes.skinWeight as ArrayLike<number>), 4));
  packSkinned(g);
  s = { eyeLocal: new THREE.BufferAttribute(loc, 3), skinIndex: g.getAttribute('skinIndex') as THREE.BufferAttribute, skinWeight: g.getAttribute('skinWeight') as THREE.BufferAttribute, index: new THREE.BufferAttribute(tpl.eyeIndex, 1) };
  eyeShared.set(sex, s);
  return s;
}

function buildEntry(app: Appearance): Entry {
  const tpl = templates.get(app.sex)!;
  const rig = computeRig(app);
  const face = faceOf(app);
  // Eyes: where this face has them, morphed with the head bone.
  const shift = eyeShift(face);
  const at = tpl.eyes.position.slice();
  for (let i = 0; i < at.length; i += 3) {
    at[i] += Math.sign(at[i]) * shift[0];
    at[i + 1] += shift[1];
    at[i + 2] += shift[2];
  }
  const eo = { position: new Float32Array(tpl.eyes.position.length), normal: new Float32Array(tpl.eyes.normal.length) };
  morphBody({ ...tpl.eyes, position: at }, refRig(app.sex), rig, eo);
  const eg = new THREE.BufferGeometry();
  eg.setAttribute('position', new THREE.BufferAttribute(eo.position, 3));
  eg.setAttribute('normal', new THREE.BufferAttribute(eo.normal, 3));
  let ey = 0;
  const ne = eo.position.length / 3;
  for (let i = 0; i < ne; i++) ey += eo.position[i * 3 + 1] / ne;
  const shared = sharedEyes(app.sex, tpl);
  eg.setAttribute('eyeLocal', shared.eyeLocal);
  eg.setAttribute('skinIndex', shared.skinIndex);
  eg.setAttribute('skinWeight', shared.skinWeight);
  eg.setIndex(shared.index);
  packSkinned(eg);
  eg.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, rig.height * 0.5, 0), rig.height * 1.15);
  rig.eyeHeight = ey;
  return { key: realKey(app), app, rig, face, eyes: eg, eyeY: ey, lods: new Array(REAL_LODS).fill(null), refs: 0, headHelmets: !!app.armor?.helmet, version: 0 };
}

function acquire(app: Appearance): Entry {
  const key = realKey(app);
  let e = cache.get(key);
  if (!e) {
    e = buildEntry(app);
    cache.set(key, e);
  }
  e.refs++;
  return e;
}

function release(e: Entry) {
  e.refs = Math.max(0, e.refs - 1);
  if (e.refs === 0 && cache.size > MAX_ENTRIES) {
    for (const [k, v] of cache) {
      if (v.refs === 0) {
        for (const l of v.lods) {
          l?.geometry.dispose();
          l?.shells?.dispose();
        }
        // The per-sex eye attributes are shared (sharedEyes): take them off first, or dispose() would
        // delete their GL buffers under everyone else's eyes.
        for (const name of ['eyeLocal', 'skinIndex', 'skinWeight']) v.eyes.deleteAttribute(name);
        v.eyes.setIndex(null);
        v.eyes.dispose();
        morphs.delete(v);
        cache.delete(k);
        if (cache.size <= MAX_ENTRIES - 8) break;
      }
    }
  }
}

/** Every geometry the body cache owns (debug: scripts/leaks-probe.mjs). */
export function realCacheGeometries(): THREE.BufferGeometry[] {
  const out: THREE.BufferGeometry[] = [];
  for (const e of cache.values()) {
    out.push(e.eyes);
    for (const l of e.lods) if (l) out.push(l.geometry, ...(l.shells ? [l.shells] : []));
  }
  return out;
}

/** Cache statistics (tests, debug). */
export function realCacheStats() {
  let held = 0;
  for (const e of cache.values()) if (e.refs > 0) held++;
  return { entries: cache.size, held };
}

// ---------------------------------------------------------------- the body of an avatar

function irisFor(app: Appearance): string {
  // A stable pick from the look: darker skin and hair, darker eyes; fair northerners get the lighter ones.
  let h = 0;
  const s = app.skin + app.hair.color + app.height;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  const light = new THREE.Color(app.skin).getHSL({ h: 0, s: 0, l: 0 }).l;
  const pool = light > 0.55 ? IRIS_COLORS.slice(0, 6) : IRIS_COLORS.slice(0, 3);
  return pool[h % pool.length];
}

const tmpM = new THREE.Matrix4();
const tmpV = new THREE.Vector3();
/** The real body of each avatar (for the face director: who is speaking). */
const bodies = new WeakMap<HumanoidAvatar, RealBody>();

/** The realistic body of an avatar, if it has one. */
export function realBodyOf(avatar: unknown): RealBody | undefined {
  return bodies.get(avatar as HumanoidAvatar);
}

export class RealBody {
  /** Faces and hands move (A/B switch for measuring: `avatar.real.constructor.faces = false` in the console). */
  static faces = true;
  private entry: Entry;
  /** The avatar's own look: entries are shared by body key (no hair, beard, eyes), so the head is built from this. */
  private look: Appearance;
  private lod: number;
  private avatar: HumanoidAvatar | null = null;
  private eyes: THREE.SkinnedMesh | null = null;
  private shells: THREE.SkinnedMesh | null = null;
  private headRoot: THREE.Group | null = null;
  /** Skinned head objects (hair, headgear) bound to the avatar's skeleton on its root. */
  private mountedSkinned: THREE.Object3D[] = [];
  private headObjects: THREE.Object3D[] = [];
  private head: RealHead | null = null;
  private firstPerson = false;
  private disposed = false;
  private skinMats: THREE.Material[] = [];
  /** Hands that grip and faces that blink, talk and look (anim/hands.ts, anim/face.ts). */
  private readonly hands = new HandDriver();
  readonly face = new FaceDriver();
  private lookTarget: THREE.Vector3 | null = null;
  private lastFaceT = -1;
  /** The face and hands were driven last frame (LOD 0). */
  private alive = true;
  /** When it was made (ms), until it has left its first LOD. */
  private born = performance.now();

  /**
   * `lod`: the LOD to build now (the avatar picks the right one once it knows its distance). At the coarsest
   * the head waits until it is wanted (`stepHead`, `setLod`): hair and headgear are two thirds of the work.
   */
  constructor(app: Appearance, lod = 2) {
    this.entry = acquire(app);
    this.look = app;
    this.lod = lod;
    if (lod < 3) this.makeHead();
    this.ensure(lod);
  }

  /** The head ahead of its need, in two steps (stepRealBuilds): the full-detail body it is measured on, then the rest. True when there is no more to do. */
  stepHead(): boolean {
    if (this.disposed || this.head) return true;
    if (!morphs.get(this.entry)?.[0]) {
      morphedBody(this.entry, 0);
      return false;
    }
    this.makeHead(2);
    if (this.avatar) this.mountHead();
    return true;
  }

  /** Hair, beards and head-gear from the head module; whether it supplies helmets decides the rigid pieces. */
  private makeHead(hair = Math.min(this.lod, 2)) {
    this.head?.dispose();
    const e = this.entry;
    // The head is measured on the full-detail body, but its hair starts at the body's own level: a body
    // made at LOD 2 (everyone who appears 22 m away or more) kept full-detail hair until its LOD next
    // changed (phase 3 perf audit: 330 k of the Forum's 2.2 M triangles were such hair).
    // The head asks for the morphed body again only to build a later LOD's beard (morph cache).
    // Built from the avatar's own look (entries are shared by body key, which leaves hair, beard and eyes out).
    const head = buildHead({ ...context(e, 0), app: this.look }, hair as 0 | 1 | 2, () => morphedBody(e, 0), (lod) => headCloth(context(e, lod)));
    this.head = head;
    this.headObjects = head.objects;
    const helmets = !!this.look.armor?.helmet && head.objects.length > 0;
    if (this.entry.headHelmets !== helmets) {
      // The flag shapes the rigid pieces baked into the LOD geometry: rebuild if it changed.
      this.entry.headHelmets = helmets;
      this.entry.lods.fill(null);
      this.entry.version++;
    }
  }

  get rig(): Rig {
    return this.entry.rig;
  }

  get currentLod() {
    return this.lod;
  }

  get triangles() {
    return this.entry.lods[this.lod]?.triangles ?? 0;
  }

  private ensure(lod: number): LodData {
    let d = this.entry.lods[lod];
    if (!d) {
      // A staged build of it under way: finish it now rather than starting over.
      const k = staged.findIndex((j) => j.e === this.entry && j.lod === lod && j.version === this.entry.version);
      if (k >= 0) {
        const j = staged.splice(k, 1)[0];
        for (;;) {
          const r = j.it.next();
          if (r.done) {
            d = r.value;
            break;
          }
        }
      } else d = buildLod(this.entry, lod);
      this.entry.lods[lod] = d;
    }
    return d;
  }

  /** Geometry and material of the current LOD (for the avatar's mesh). */
  get geometry(): THREE.BufferGeometry {
    return this.ensure(this.lod).geometry;
  }

  get material(): THREE.Material | THREE.Material[] {
    const split = this.ensure(this.lod).split;
    if (!split) return avatarMaterial();
    return [this.skin(this.lod), realClothMaterial()];
  }

  private skin(lod: number): THREE.Material {
    const app = this.entry.app;
    const tpl = templates.get(app.sex)!;
    // The painted face (brows, lips, stubble, age) only reads up close; farther out everyone shares one material.
    const paint = lod <= PAINT_LODS && this.head ? this.head.skinPaint : undefined;
    return skinMaterial(`${app.sex}:${lod}`, app.skin, { normal: tpl.normalMaps[lod], ao: tpl.aoMaps[lod] }, paint);
  }

  /** Eyes, shells, head objects: everything that rides on the avatar's skeleton. */
  attach(avatar: HumanoidAvatar) {
    this.avatar = avatar;
    bodies.set(avatar, this);
    this.eyes = new THREE.SkinnedMesh(this.entry.eyes, this.eyeMaterial());
    this.eyes.name = 'humanoid:eyes';
    this.eyes.castShadow = false;
    // Somebody in the shade of a wall has no sun in their eyes (they glowed, close to).
    this.eyes.receiveShadow = true;
    avatar.root.add(this.eyes);
    this.eyes.updateMatrixWorld(true);
    this.eyes.bind(avatar.skeleton, new THREE.Matrix4());
    // Skinned meshes cull on their own sphere, not the geometry's (see mountHead).
    this.eyes.boundingSphere = this.entry.eyes.boundingSphere!.clone();
    this.eyes.visible = this.lod < EYE_LODS && !this.firstPerson;
    this.face.restLids = restingLids(this.look);
    this.mountHead();
    this.applyShells();
  }

  /**
   * Their geometry is expressed in the character's bind pose (like the body), so the head objects ride in
   * a group that cancels the head bone's offset.
   */
  private mountHead() {
    const av = this.avatar!;
    this.headRoot?.removeFromParent();
    for (const o of this.mountedSkinned) o.removeFromParent();
    this.mountedSkinned = [];
    const J = this.entry.rig.joints;
    const root = new THREE.Group();
    root.name = 'humanoid:head';
    root.position.set(-J[B.head * 3], -J[B.head * 3 + 1], -J[B.head * 3 + 2]);
    for (const o of this.headObjects) {
      // Skinned head objects (hair, headgear: real/head) carry their own weights in the bind pose, like the
      // eyes: they hang on the avatar's root and bind to its skeleton. Rigid ones ride the head bone.
      if ((o as THREE.SkinnedMesh).isSkinnedMesh) {
        const sm = o as THREE.SkinnedMesh;
        sm.removeFromParent();
        av.root.add(sm);
        sm.updateMatrixWorld(true);
        sm.bind(av.skeleton, new THREE.Matrix4());
        // Cull on the geometry's body-sized sphere: one measured from the skinned pose goes stale when the
        // person falls or ragdolls.
        if (sm.geometry.boundingSphere) sm.boundingSphere = sm.geometry.boundingSphere.clone();
        this.mountedSkinned.push(sm);
      } else root.add(o);
    }
    av.bone('head').add(root);
    this.headRoot = root;
    this.setHeadVisible(!this.firstPerson && this.lod < 3);
  }

  /** Show or hide everything the head carries (the group on the head bone and the skinned head objects). */
  private setHeadVisible(on: boolean) {
    if (this.headRoot) this.headRoot.visible = on;
    for (const o of this.mountedSkinned) o.visible = on;
  }

  private applyShells() {
    const av = this.avatar;
    if (!av) return;
    const g = this.lod <= 2 ? this.entry.lods[this.lod]?.shells ?? null : null;
    if (!g) {
      if (this.shells) this.shells.visible = false;
      return;
    }
    if (!this.shells) {
      this.shells = new THREE.SkinnedMesh(g, realShellMaterial());
      this.shells.name = 'humanoid:shells';
      this.shells.castShadow = av.mesh.castShadow;
      this.shells.receiveShadow = true;
      av.root.add(this.shells);
      this.shells.updateMatrixWorld(true);
      this.shells.bind(av.skeleton, new THREE.Matrix4());
    }
    this.shells.geometry = g;
    // Cull on the body-sized sphere (see mountHead): one three.js measures from the bones is too small, or
    // lands anywhere when the flat skeleton has left them stale, and the cloth vanishes over hidden skin.
    this.shells.boundingSphere = g.boundingSphere!.clone();
    this.shells.visible = true;
  }

  /**
   * Cast shadows, or stop, with the body. The skin under the clothes is cut away, so a body that casts
   * without them throws the shadow of a hollow shell (a ring, for someone in a cloak).
   */
  setCastShadow(on: boolean) {
    if (this.shells) this.shells.castShadow = on;
  }

  /** Pick the LOD for a distance (m) from the viewer, at least `minLod`. Returns true if the LOD changed. */
  updateLod(d: number, minLod = 0): boolean {
    if (this.disposed || !this.avatar) return false;
    const T = REAL_LOD_DISTANCE;
    let lod = this.lod;
    // Up one level beyond the threshold, down one level a little inside it (hysteresis).
    while (lod < 3 && d > T[lod] * 1.05) lod++;
    while (lod > 0 && d < T[lod - 1] * 0.95) lod--;
    lod = Math.max(lod, Math.min(minLod, 3));
    // Nearing the next finer level: have it built ahead, a stage a frame (stepRealBuilds).
    const finer = this.lod - 1;
    if (lod === this.lod && finer >= Math.min(minLod, 3) && finer >= 0 && d < T[finer] * PREBUILD_REACH) this.ahead(finer);
    if (lod === this.lod) return false;
    // A finer level still being built: keep this one meanwhile, unless the viewer is already close.
    const now = performance.now();
    if (lod < this.lod && !(this.entry.lods[lod] && this.head) && d > (now - this.born < YOUNG_MS ? YOUNG_NEAR : T[lod] * WAIT_UNTIL)) {
      this.ahead(lod);
      return false;
    }
    if (now - lastBuild < BUILD_INTERVAL_MS) return false;
    this.setLod(lod);
    const end = performance.now();
    if (end - now > BUILT_MS) lastBuild = end;
    return true;
  }

  /** Have a finer LOD built ahead, and the head with it if there is none yet. */
  private ahead(lod: number) {
    prebuild(this.entry, lod);
    if (!this.head && !headless.includes(this)) headless.push(this);
  }

  setLod(lod: number) {
    this.lod = lod;
    this.born = -Infinity;
    if (lod < 3 && !this.head) {
      this.makeHead();
      if (this.avatar) this.mountHead();
    }
    const av = this.avatar;
    if (!av) return;
    const mesh = av.mesh;
    mesh.geometry = this.geometry;
    mesh.material = this.material;
    mesh.updateMorphTargets();
    if (this.eyes) this.eyes.visible = lod < EYE_LODS && !this.firstPerson;
    this.head?.setLod(Math.min(lod, 2) as 0 | 1 | 2);
    this.setHeadVisible(!this.firstPerson && lod < 3);
    this.applyShells();
    this.updateCorrectives();
  }

  /** Iris, lid skin and the template's lid opening. */
  private eyeMaterial(): THREE.Material {
    const app = this.look;
    return eyeMaterial(irisFor(app), app.skin, templates.get(app.sex)!.face.eye, app.sex);
  }

  /**
   * After the animation updated the bones: the corrective shapes, then the hands (the knuckle curl shared
   * out over the finger joints) and the face (blinks, jaw, gaze) at LOD 0.
   */
  updateCorrectives() {
    const av = this.avatar;
    if (!av) return;
    if (this.lod <= 2) updateCorrectives(av.mesh, av.bones);
    const near = this.lod === 0 && RealBody.faces;
    // Faces and hands only move at LOD 0 (the skin shader that bends them and the eyes are only there):
    // farther out, one last pass hands the bones back their plain curl and zeroes the parameters.
    if (!near && !this.alive) return;
    this.alive = near;
    const params = paramsOf(av.skeleton);
    // Which hands hold something (a handle to wrap) and which are empty (a fist).
    const eq = av.equipment as HumanoidAvatar['equipment'] | undefined;
    const drawn = !!eq && eq.inHand && !eq.droppedItems;
    const heldR = drawn && !!eq!.weaponObject;
    const heldL = !!eq && ((drawn && (!!eq.shieldObject || !!eq.twoHandGrip())) || !!eq.offHand());
    this.hands.update(av.bones, params, near, heldL, heldR);
    const now = performance.now() / 1000;
    const dt = this.lastFaceT < 0 || !near ? 0 : Math.min(0.1, Math.max(0, now - this.lastFaceT));
    this.lastFaceT = now;
    if (near && !this.firstPerson) {
      this.aimEyes(av);
      this.face.update(dt, params);
    } else FaceDriver.clear(params);
    if (av.skeleton.boneTexture) av.skeleton.boneTexture.needsUpdate = true;
  }

  /** The eyes toward the head's look-at target (in the head's frame, from between the eyes). */
  private aimEyes(av: HumanoidAvatar) {
    const t = this.lookTarget;
    if (!t) {
      this.face.lookAt(null);
      return;
    }
    const head = av.bones[B.head];
    const J = this.entry.rig.joints;
    tmpM.copy(head.matrixWorld).invert();
    tmpV.copy(t).applyMatrix4(tmpM);
    // Head-bone space has the bind pose's axes; the eyes sit above and in front of the joint.
    const dx = tmpV.x;
    const dy = tmpV.y - (this.entry.eyeY - J[B.head * 3 + 1]);
    const dz = tmpV.z - (0.085 * this.entry.rig.s - J[B.head * 3 + 2]);
    const yaw = Math.atan2(dx, dz);
    if (Math.abs(yaw) > 1.4) {
      this.face.lookAt(null);
      return;
    }
    this.face.lookAt(yaw, Math.atan2(dy, Math.hypot(dx, dz)));
  }

  /** The point the head turns to (the avatar's look-at; a live reference: it is read every frame). */
  lookAt(p: THREE.Vector3 | null) {
    this.lookTarget = p;
  }

  /** Move the jaw to a spoken line (subtitles, dialogue). */
  speak(text: string) {
    this.face.speak(text);
  }

  setFirstPerson(on: boolean) {
    this.firstPerson = on;
    if (on && this.avatar) FaceDriver.clear(paramsOf(this.avatar.skeleton));
    if (this.eyes) this.eyes.visible = !on && this.lod < EYE_LODS;
    this.setHeadVisible(!on && this.lod < 3);
  }

  /** A new look for the same avatar (clothes, armour, height...). Returns the new rig. */
  setAppearance(app: Appearance): Rig {
    const old = this.entry;
    this.entry = acquire(app);
    this.look = app;
    release(old);
    const av = this.avatar;
    if (this.head || this.lod < 3) this.makeHead();
    if (av) {
      this.eyes!.geometry = this.entry.eyes;
      this.eyes!.boundingSphere = this.entry.eyes.boundingSphere!.clone();
      this.eyes!.material = this.eyeMaterial();
      this.face.restLids = restingLids(app);
      this.mountHead();
    }
    // Keep the LOD in use; the geometry is built now (the look just changed, there is no old mesh to keep).
    this.setLod(this.lod);
    return this.entry.rig;
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    if (this.avatar && bodies.get(this.avatar) === this) bodies.delete(this.avatar);
    this.eyes?.removeFromParent();
    this.shells?.removeFromParent();
    this.headRoot?.removeFromParent();
    for (const o of this.mountedSkinned) o.removeFromParent();
    this.mountedSkinned = [];
    this.head?.dispose();
    this.head = null;
    release(this.entry);
  }
}
