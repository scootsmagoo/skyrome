/**
 * Shared material library. `getMaterial(id)` always returns the same MeshStandardMaterial for an
 * id, created synchronously:
 *
 * - Photo sets (CC0, public/textures/<set>/{color,normal,arm}.jpg) start loading immediately. The
 *   material shows its flat MATERIAL_BASE colour until all three maps of the set have arrived,
 *   then switches to the textured version in one go (one shader recompile, no black flash).
 *   Sets with a compressed version (stats `ktx2`) load public/textures/<set>/{color,normal,arm}.ktx2
 *   instead once `enableCompressedTextures(renderer)` has run: Basis ETC1S, transcoded to the GPU's
 *   own block format, so they stay compressed in video memory (2048² colour in about a quarter of
 *   what a 1024² JPEG takes once decoded). Any failure falls back to the JPEGs.
 * - Procedural sets (fabric, mosaic, painted stucco, gilded bronze, …) are generated on the spot.
 * - Every texture is tiled at real-world size (see textures/catalog.ts: MeshBuilder's box UVs are
 *   one unit per 2 m), and the tint is normalised so the texture's average albedo matches the
 *   palette colour in MATERIAL_BASE.
 * - A world-space macro-variation patch breaks up visible tiling on large surfaces.
 *
 * Await `whenTexturesLoaded()` during scene setup to avoid the flat-to-textured pop on screen.
 * Metals need an environment map: call `applyDefaultEnvironment(scene, renderer)` once.
 * In Node (unit tests) materials stay flat: there is no DOM to load images with.
 */
import * as THREE from 'three';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { dropTopMip, releaseCompressedAfterUpload, releaseTextureAfterUpload } from './release';
import { MATERIAL_BASE, type MaterialId } from './materialIds';
import { MATERIAL_RECIPES, STREET_EARTH, TEXTURE_STATS, repeatFor, roughnessFactor, tintFor, type MaterialRecipe, type ProceduralId, type TextureSetId } from './textures/catalog';
import { bakeCourses, generateProcedural, prefetchProcedural, setProceduralHalf, type ProcImage } from './textures/procedural';
import { lite } from './mobileLite';
import { applyShaderPatch, setEdgeEarth, stoneInShader, VERTEX_WORLD } from './textures/shaderPatch';
import { LEAF_DEFINES, stillLeafFragment, stillLeafVertex } from './textures/leafPatch';
import { applyUvCheck, uvCheckEnabled } from './uvcheck';

export { applyDefaultEnvironment } from './textures/environment';
export { UV_METERS, MATERIAL_RECIPES } from './textures/catalog';

const cache = new Map<MaterialId, THREE.Material>();
const pending = new Set<Promise<unknown>>();
const hasDom = typeof document !== 'undefined' && typeof Image !== 'undefined';
let anisotropy = 16;

export function getMaterial(id: MaterialId): THREE.Material {
  let m = cache.get(id);
  if (!m) {
    m = createMaterial(id);
    cache.set(id, m);
  }
  return m;
}

/** Replace the material registered for an id. Existing meshes keep the old instance unless they look it up again — so register BEFORE building the world. */
export function setMaterial(id: MaterialId, material: THREE.Material) {
  material.name = id;
  cache.set(id, material);
}

export function allMaterials(): ReadonlyMap<MaterialId, THREE.Material> {
  return cache;
}

/** Resolves once every texture requested so far has loaded (or failed). */
export async function whenTexturesLoaded(): Promise<void> {
  while (pending.size) await Promise.allSettled([...pending]);
}

/** Anisotropic filtering for textures created from now on (default 16; Three clamps to the GPU max). */
export function setTextureAnisotropy(value: number) {
  anisotropy = value;
}

// ---------------------------------------------------------------- creation

function createMaterial(id: MaterialId): THREE.Material {
  const base = MATERIAL_BASE[id];
  const recipe: MaterialRecipe = MATERIAL_RECIPES[id] ?? {};
  const m = new THREE.MeshStandardMaterial({
    color: base.color,
    roughness: recipe.roughness ?? base.roughness,
    metalness: base.metalness ?? 0,
    emissive: base.emissive ?? 0x000000,
    emissiveIntensity: base.emissive ? 1.5 : 0,
  });
  m.name = id;
  if (id === 'black') {
    m.envMapIntensity = 0;
    return m;
  }
  if (id === 'interior') {
    m.envMapIntensity = 0;
    lamplitRooms(m);
    return m;
  }
  if (recipe.decal) return decalMaterial(id, recipe, m);
  if (recipe.leaf) return leafMaterial(m);
  if (!hasDom) return m;
  if (uvCheckEnabled() && id !== 'water' && id !== 'glow_fire') {
    applyUvCheck(m, id);
    return m;
  }
  if (recipe.proc) applyProcedural(m, id, recipe);
  else if (recipe.set) applyPhotoSet(m, id, recipe, recipe.set);
  const hasNormal = !!recipe.set || !!m.normalMap;
  const metal = (base.metalness ?? 0) > 0.3;
  applyShaderPatch(m, {
    macro: recipe.macro,
    detile: recipe.detile,
    contrast: recipe.contrast,
    weather: recipe.weather,
    mean: recipe.set && !recipe.proc ? TEXTURE_STATS[recipe.set]?.albedo : recipe.calm ? new THREE.Color(base.color).toArray() : undefined,
    calm: recipe.calm,
    detail: hasNormal && !metal ? recipe.detail ?? 0.9 : 0,
    mottle: recipe.proc === 'foliage' || metal ? 0 : recipe.mottle ?? (recipe.macro ?? 0) * 1.4,
    wear: recipe.wear,
    grain: recipe.grain,
    facade: recipe.facade,
    wall: recipe.wall,
    shine: recipe.shine,
    polish: recipe.polish,
    puddle: recipe.puddle,
    edge: recipe.edge,
    ashlar: recipe.ashlar,
    tile: typeof recipe.tile === 'number' ? [recipe.tile, recipe.tile] : recipe.tile,
    metal,
    vein: recipe.vein && { color: new THREE.Color(recipe.vein.color), amount: recipe.vein.amount },
  });
  // The earth in the joints and over the edges of the street paving is the ground's own.
  if (m.userData.skEdge) {
    loadSet('dirt')
      .then((t) => {
        const map = cloneKeepSource(t.color);
        releaseCompressedAfterUpload(map);
        setEdgeEarth(map, tintFor(TEXTURE_STATS.dirt.albedo, streetEarth()), MATERIAL_RECIPES.dirt.tile as number);
      })
      .catch(() => {});
  }
  return m;
}

/** Decals thin out over this distance (m): the city drops them with its mid level (city/streamer.ts). */
const DECAL_FADE = 'smoothstep( 50.0, 84.0, distance( vSkWorld, cameraPosition ) )';

/**
 * The wall decals (arch/fabric/stains.ts): transparent quads a centimetre off a wall, all cut from one
 * small atlas. Damage is a lit surface like the wall around it. A stain multiplies what is already
 * drawn, so it needs no light of its own and costs one texture read. Both stay invisible until the
 * atlas is there (it only exists compressed: without KTX2 the walls are simply sound).
 */
function decalMaterial(id: MaterialId, recipe: MaterialRecipe, lit: THREE.MeshStandardMaterial): THREE.Material {
  const stain = recipe.decal === 'stain';
  const m = stain ? new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false, toneMapped: false }) : lit;
  m.name = id;
  m.transparent = true;
  m.depthWrite = false;
  m.visible = false;
  if (stain) {
    m.blending = THREE.CustomBlending;
    m.blendSrc = THREE.ZeroFactor;
    m.blendDst = THREE.SrcColorFactor;
    // The target's alpha is the post chain's mark for characters (post/ao.ts): leave the wall's 1 there.
    m.blendSrcAlpha = THREE.ZeroFactor;
    m.blendDstAlpha = THREE.OneFactor;
    m.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSkWorld;').replace('#include <project_vertex>', VERTEX_WORLD);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vSkWorld;')
        .replace('#include <map_fragment>', `#include <map_fragment>\ndiffuseColor.rgb = mix( vec3( 1.0 ), vec3( 0.2, 0.17, 0.14 ), sampledDiffuseColor.a * ( 1.0 - ${DECAL_FADE} ) );`);
    };
    m.customProgramCacheKey = () => 'skyrome-stain-v1';
  } else {
    applyShaderPatch(lit, { weather: recipe.weather });
    const patch = m.onBeforeCompile;
    m.onBeforeCompile = (shader, renderer) => {
      patch.call(m, shader, renderer);
      shader.fragmentShader = shader.fragmentShader.replace('#include <alphatest_fragment>', `diffuseColor.a *= 1.0 - ${DECAL_FADE};\n#include <alphatest_fragment>`);
    };
    m.customProgramCacheKey = () => 'skyrome-damage-v1';
  }
  if (!hasDom || !ktx2) return m;
  const p = loadSet('wall_decal')
    .then((tx) => {
      m.map = releaseCompressedAfterUpload(cloneKeepSource(tx.color));
      if (!stain) {
        lit.color.setRGB(1, 1, 1);
        lit.normalMap = releaseCompressedAfterUpload(cloneKeepSource(tx.normal));
      }
      m.visible = true;
      m.needsUpdate = true;
    })
    .catch((err) => console.warn('[materials] no wall decals', err))
    .finally(() => pending.delete(p));
  pending.add(p);
  return m;
}

let leafCoverage = true;
/** Leaves' edges by alpha-to-coverage: only where the frame has MSAA (the Low tier has none). Before the first material. */
export function setLeafAlphaToCoverage(on: boolean) {
  leafCoverage = on;
}

/**
 * Makes a standard material show the leaf atlas (textures/tools/leaf-atlas.py), whose colours are the leaves' own. Nothing is
 * drawn until it is there: a card without its cut-out is a plain rectangle (it only exists compressed: `?ktx2=0` has no leaves).
 */
export function useLeafAtlas(m: THREE.MeshStandardMaterial) {
  m.color.setRGB(1, 1, 1);
  m.side = THREE.DoubleSide;
  m.alphaTest = 0.5;
  m.alphaToCoverage = leafCoverage;
  m.defines = { ...(m.defines ?? {}), ...LEAF_DEFINES };
  if (!hasDom || !ktx2) return;
  m.visible = false;
  const p = loadSet('leaves')
    .then((tx) => {
      const map = cloneKeepSource(tx.color);
      map.wrapS = map.wrapT = THREE.ClampToEdgeWrapping;
      map.anisotropy = 4;
      m.map = releaseCompressedAfterUpload(map);
      m.visible = true;
      m.needsUpdate = true;
    })
    .catch((err) => console.warn('[materials] no leaves', err))
    .finally(() => pending.delete(p));
  pending.add(p);
}

/** Leaf cards that stand still: ivy, creepers, hedges, vines (arch/vegetation/decor.ts). */
function leafMaterial(m: THREE.MeshStandardMaterial): THREE.Material {
  useLeafAtlas(m);
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = stillLeafVertex(shader.vertexShader);
    shader.fragmentShader = stillLeafFragment(shader.fragmentShader);
  };
  m.customProgramCacheKey = () => 'skyrome-leaves-v1';
  return m;
}

/** 0 by day → 1 when the lamps are lit; the city sets it from the sky every frame. */
export const interiorLamp = { value: 0 };

/**
 * The rooms behind the windows, faked in the shader ("interior mapping"): the box behind a facade
 * shows, through each window, a room with depth — a back wall with a painted dado and maybe a
 * cupboard, partition walls, a floor and a beamed ceiling — darker toward the back. Box UVs are
 * metres in the building's frame (x along the face, y up from the ground floor), so storeys line
 * up with the insula's floors (`fabric/insula.ts`: ground storey ~4.3 m, then 3.05 m less 8 cm a
 * storey from the third). At night about one room in three is lamplit.
 */
function lamplitRooms(m: THREE.MeshStandardMaterial) {
  m.defines = { ...(m.defines ?? {}), USE_UV: '' };
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uLamp = interiorLamp;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRoomW;')
      .replace('#include <project_vertex>', `#include <project_vertex>
{
  vec4 rw = vec4( transformed, 1.0 );
  #ifdef USE_BATCHING
    rw = batchingMatrix * rw;
  #endif
  #ifdef USE_INSTANCING
    rw = instanceMatrix * rw;
  #endif
  vRoomW = ( modelMatrix * rw ).xyz;
}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vRoomW;
uniform float uLamp;
float roomHash( vec3 p ) { return fract( sin( dot( p, vec3( 127.1, 311.7, 74.7 ) ) ) * 43758.5453 ); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
float roomLit = 0.0;
float roomLampK = 0.0;
{
  vec3 dx = dFdx( vRoomW ), dy = dFdy( vRoomW );
  vec3 N = normalize( cross( dx, dy ) );
  vec3 V = normalize( vRoomW - cameraPosition );
  if ( dot( N, V ) > 0.0 ) N = -N;
  if ( abs( N.y ) < 0.5 ) {
    vec3 T = normalize( cross( vec3( 0.0, 1.0, 0.0 ), N ) );
    vec2 lu = vUv * 2.0;
    if ( dFdx( lu.x ) * dot( T, dx ) + dFdy( lu.x ) * dot( T, dy ) < 0.0 ) T = -T;
    vec3 r = vec3( dot( V, T ), V.y, max( 1e-3, dot( V, -N ) ) );
    // The storey this point is in.
    float f0 = 0.0, f1 = 4.3;
    if ( lu.y >= 4.3 ) {
      f0 = 4.3;
      float h = 3.05;
      for ( int k = 1; k < 9; k++ ) {
        if ( lu.y < f0 + h ) break;
        f0 += h;
        h = 3.05 - 0.08 * max( 0.0, float( k ) - 1.0 );
      }
      f1 = f0 + h;
    }
    const float CW = 7.0, D = 4.5;
    float x0 = floor( lu.x / CW ) * CW;
    float tx = abs( r.x ) < 1e-4 ? 1e4 : ( ( r.x > 0.0 ? x0 + CW : x0 ) - lu.x ) / r.x;
    float ty = abs( r.y ) < 1e-4 ? 1e4 : ( ( r.y > 0.0 ? f1 - 0.25 : f0 ) - lu.y ) / r.y;
    float tz = D / r.z;
    float t = min( tx, min( ty, tz ) );
    vec3 hp = vec3( lu.x, lu.y, 0.0 ) + r * t;
    vec3 room = vec3( x0, f0, 0.0 );
    float h1 = roomHash( room ), h2 = fract( h1 * 17.31 ), h3 = fract( h1 * 41.7 );
    // Plaster in one of a few Roman colours; a darker painted dado below ~0.9 m.
    vec3 wallC = h1 < 0.4 ? vec3( 0.62, 0.55, 0.44 ) : h1 < 0.65 ? vec3( 0.6, 0.42, 0.26 ) : h1 < 0.85 ? vec3( 0.55, 0.3, 0.24 ) : vec3( 0.48, 0.5, 0.42 );
    vec3 dadoC = h2 < 0.5 ? vec3( 0.32, 0.12, 0.09 ) : vec3( 0.18, 0.15, 0.12 );
    vec3 c;
    float hy = hp.y - f0;
    if ( t == ty ) {
      if ( r.y < 0.0 ) {
        // Floor: red signinum or planks.
        c = h3 < 0.5 ? vec3( 0.36, 0.2, 0.15 ) : vec3( 0.3, 0.21, 0.13 ) * ( 0.85 + 0.15 * step( 0.5, fract( hp.x * 4.0 ) ) );
      } else {
        // Ceiling: boards with dark beams across.
        c = mix( vec3( 0.26, 0.18, 0.12 ), vec3( 0.12, 0.08, 0.05 ), step( 0.78, fract( hp.x / 0.7 ) ) );
      }
    } else {
      c = hy < 0.9 ? dadoC : wallC;
      if ( t == tz ) {
        // A cupboard or a shelf with jars against some back walls.
        float cx = x0 + CW * ( 0.25 + 0.5 * h2 );
        if ( h3 > 0.45 && abs( hp.x - cx ) < 0.55 && hy < 1.7 ) c = vec3( 0.2, 0.13, 0.08 ) * ( 0.8 + 0.2 * step( 0.5, fract( hy * 2.5 ) ) );
      } else {
        c *= 0.85;
      }
    }
    // (Colours above are sRGB.) Daylight from the window: brighter near it, dim at the back.
    c = pow( c, vec3( 2.2 ) );
    float shade = 0.4 + 1.3 * exp( -hp.z * 0.6 );
    diffuseColor.rgb = c * shade;
    roomLit = step( h1 * 0.7 + h3 * 0.3, 0.33 );
    roomLampK = mix( 1.0, 0.5, smoothstep( 0.0, 2.6, hy ) ) * ( 0.75 + 0.5 * h2 ) * ( 0.45 + 0.55 * exp( -hp.z * 0.3 ) );
    roomLampK *= length( c ) * 3.0;
  }
}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
if ( uLamp > 0.0 ) totalEmissiveRadiance += vec3( 1.0, 0.42, 0.12 ) * 0.5 * roomLampK * roomLit * uLamp;`);
  };
  m.customProgramCacheKey = () => 'skyrome-interior-v2';
}

/** Linear colour of the town's trodden earth (the terrain's dirt layer, STREET_EARTH). */
function streetEarth(): [number, number, number] {
  const c = new THREE.Color(STREET_EARTH);
  return [c.r, c.g, c.b];
}

/** Linear-space target colour for an id. */
function targetLinear(id: MaterialId): [number, number, number] {
  const c = new THREE.Color(MATERIAL_BASE[id].color); // hex is sRGB → stored linear
  return [c.r, c.g, c.b];
}

/**
 * `clone()` marks the copy as needing an upload, which bumps the version of the Source it shares with
 * the original; a texture already uploaded from that Source then uploads again on its next use, from
 * pixels that gfx/release may have freed (a black or failed texture). Clones made after an early
 * upload (phones upload during loading, gfx/mobileLite `flush`) hit that, so the version is kept: the
 * clone's own first use still finds the shared GL texture, or uploads once if there is none yet.
 */
function cloneKeepSource<T extends THREE.Texture>(t: T): T {
  if (!lite.flush) return t.clone() as T; // desktop: as it always was
  const v = t.source.version;
  const c = t.clone() as T;
  c.source.version = v;
  return c;
}

function setRepeat(t: THREE.Texture, recipe: MaterialRecipe) {
  const [ru, rv] = repeatFor(recipe);
  t.repeat.set(ru, rv);
}

// ---------------------------------------------------------------- photo sets

interface SetTextures {
  color: THREE.Texture;
  normal: THREE.Texture;
  arm: THREE.Texture;
}

const setPromises = new Map<TextureSetId, Promise<SetTextures>>();
const loader = hasDom ? new THREE.TextureLoader() : null;
const baseUrl = (import.meta as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/';
let prefetched = false;

/**
 * The procedural sets the materials use, the ones the first landmarks need first (the worker
 * generates them in this order, so the early ones arrive before they are asked for).
 */
function procIds(): ProceduralId[] {
  const first: ProceduralId[] = ['travertine', 'stucco', 'reticulatum', 'testaceum', 'bronze', 'gilded', 'metal', 'porphyry'];
  const all = new Set<ProceduralId>();
  for (const r of Object.values(MATERIAL_RECIPES) as MaterialRecipe[]) if (r.proc) all.add(r.proc);
  return [...first.filter((id) => all.has(id)), ...[...all].filter((id) => !first.includes(id))];
}

let ktx2: KTX2Loader | null = null;
const ktx2Failed = new Set<TextureSetId>();
let ktx2Loaded = 0;

/**
 * Load the compressed (KTX2) photo sets from now on: the loader needs the renderer to know which
 * block formats this GPU takes. Call before the first material is created. `?ktx2=0` keeps JPEGs.
 */
export function enableCompressedTextures(renderer: THREE.WebGLRenderer) {
  setProceduralHalf(lite.proc);
  // The boot's first texture work: the procedural sets start generating in a worker now.
  if (hasDom && !prefetched && !(new URLSearchParams(location.search).get('lodoff') ?? '').includes('procworker')) {
    prefetched = true;
    prefetchProcedural(procIds());
  }
  if (ktx2 || !hasDom) return;
  if (new URLSearchParams(location.search).get('ktx2') === '0') return;
  ktx2 = new KTX2Loader().setTranscoderPath(`${baseUrl}basis/`).setWorkerLimit(2).detectSupport(renderer);
}

function textureUrl(set: TextureSetId, file: string): string {
  return `${baseUrl}textures/${set}/${file}`;
}

function loadKtx2Set(set: TextureSetId): Promise<SetTextures> {
  const load = (file: string) =>
    ktx2!.loadAsync(textureUrl(set, file)).then((t) => {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = anisotropy;
      return t as THREE.Texture;
    });
  // (The leaf atlas has a colour and an outline, no more.)
  const flat = set === 'leaves';
  const maps = flat ? load('color.ktx2').then((c) => [c, c, c]) : Promise.all([load('color.ktx2'), load('normal.ktx2'), load('arm.ktx2')]);
  return maps.then(([color, normal, arm]) => {
    // Phones: no top mip level (colour 2048 -> 1024, normal 1024 -> 512), a quarter of the GPU memory (gfx/mobileLite.ts).
    if (lite.ktx) {
      dropTopMip(color);
      if (!flat) dropTopMip(normal);
    }
    // The colour is encoded as sRGB, the data maps as linear (KTX2Loader reads it from the file).
    normal.colorSpace = arm.colorSpace = THREE.NoColorSpace;
    color.colorSpace = THREE.SRGBColorSpace;
    // Every set there is has loaded: no more transcoding, so the workers (and their wasm heaps) go.
    if (++ktx2Loaded === Object.values(TEXTURE_STATS).filter((st) => (st as { ktx2?: boolean }).ktx2).length) {
      ktx2?.dispose();
      ktx2 = null;
    }
    return { color, normal, arm };
  });
}

function loadSet(set: TextureSetId): Promise<SetTextures> {
  let p = setPromises.get(set);
  if (!p && ktx2 && !ktx2Failed.has(set) && (TEXTURE_STATS[set] as { ktx2?: boolean } | undefined)?.ktx2) {
    p = loadKtx2Set(set).catch((err) => {
      console.warn(`[materials] compressed textures for ${set} failed; using JPEGs`, err);
      setPromises.delete(set);
      ktx2Failed.add(set);
      return loadSet(set);
    });
    setPromises.set(set, p);
  }
  if (!p) {
    const load = (file: string, srgb: boolean) =>
      new Promise<THREE.Texture>((resolve, reject) => {
        loader!.load(
          textureUrl(set, file),
          (t) => {
            t.wrapS = t.wrapT = THREE.RepeatWrapping;
            t.anisotropy = anisotropy;
            if (srgb) t.colorSpace = THREE.SRGBColorSpace;
            resolve(t);
          },
          undefined,
          (err) => reject(err),
        );
      });
    p = Promise.all([load('color.jpg', true), load('normal.jpg', false), load('arm.jpg', false)]).then(([color, normal, arm]) => ({ color, normal, arm }));
    setPromises.set(set, p);
  }
  return p;
}

function applyPhotoSet(m: THREE.MeshStandardMaterial, id: MaterialId, recipe: MaterialRecipe, set: TextureSetId) {
  const stats = TEXTURE_STATS[set];
  const p = loadSet(set)
    .then((tx) => {
      const color = cloneKeepSource(tx.color);
      const normal = cloneKeepSource(tx.normal);
      const arm = cloneKeepSource(tx.arm);
      for (const t of [color, normal, arm]) {
        setRepeat(t, recipe);
        releaseCompressedAfterUpload(t);
      }
      m.map = color;
      m.normalMap = normal;
      m.normalScale.setScalar(recipe.normal ?? 1);
      m.roughnessMap = arm;
      m.aoMap = arm;
      m.aoMapIntensity = recipe.ao ?? 1;
      if (stats) {
        if (recipe.normalize !== false) m.color.setRGB(...tintFor(stats.albedo, targetLinear(id)));
        else m.color.setRGB(1, 1, 1);
        m.roughness = roughnessFactor(recipe.roughness ?? MATERIAL_BASE[id].roughness, stats.roughness);
      }
      m.needsUpdate = true;
    })
    .catch((err) => console.warn(`[materials] textures for "${id}" (${set}) failed to load; using flat colour`, err))
    .finally(() => pending.delete(p));
  pending.add(p);
}

// ---------------------------------------------------------------- procedural sets

const procTextures = new Map<string, { color: THREE.DataTexture; normal?: THREE.DataTexture; arm?: THREE.DataTexture; img: ProcImage }>();

function dataTexture(data: Uint8ClampedArray, size: number, srgb: boolean): THREE.DataTexture {
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = anisotropy;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

function applyProcedural(m: THREE.MeshStandardMaterial, id: MaterialId, recipe: MaterialRecipe) {
  const key = recipe.proc!;
  let tx = procTextures.get(key);
  if (!tx) {
    const img = generateProcedural(key);
    if (key === 'travertine' && !stoneInShader()) bakeCourses(img);
    tx = {
      img,
      color: dataTexture(img.color, img.size, true),
      normal: img.normal ? dataTexture(img.normal, img.size, false) : undefined,
      arm: img.arm ? dataTexture(img.arm, img.size, false) : undefined,
    };
    procTextures.set(key, tx);
  }
  // The pixels are needed once, for the upload: then only the GPU's copy is kept (gfx/release).
  const img = tx.img as { color?: Uint8ClampedArray | null; normal?: Uint8ClampedArray | null; arm?: Uint8ClampedArray | null };
  const color = cloneKeepSource(tx.color);
  releaseTextureAfterUpload(color, () => (img.color = null));
  setRepeat(color, recipe);
  m.map = color;
  if (tx.normal) {
    m.normalMap = cloneKeepSource(tx.normal);
    releaseTextureAfterUpload(m.normalMap, () => (img.normal = null));
    setRepeat(m.normalMap, recipe);
    m.normalScale.setScalar(recipe.normal ?? 1);
  }
  if (tx.arm) {
    const arm = cloneKeepSource(tx.arm);
    releaseTextureAfterUpload(arm, () => (img.arm = null));
    setRepeat(arm, recipe);
    m.roughnessMap = arm;
    m.aoMap = arm;
    m.aoMapIntensity = recipe.ao ?? 1;
    if ((MATERIAL_BASE[id].metalness ?? 0) > 0) m.metalnessMap = arm;
    m.roughness = roughnessFactor(recipe.roughness ?? MATERIAL_BASE[id].roughness, tx.img.roughness);
  }
  if (recipe.normalize !== false) m.color.setRGB(...tintFor(tx.img.albedo, targetLinear(id)));
  else m.color.setRGB(1, 1, 1);
}
