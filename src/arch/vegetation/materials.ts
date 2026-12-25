/**
 * Vegetation materials: clones of the shared library materials (so textured PBR upgrades carry
 * over) with vertex colours (baked AO) and a cheap wind sway injected into the vertex shader.
 *
 * Sway = (world wind direction) × sin(time, per-instance phase) × amplitude × height²: the plant
 * bends from its base, so trunks barely move. Flutter (leafy parts only, see wind.ts) moves the
 * crown in broad patches, and leaf cards swing on their stems, one phase per card. It is
 * computed in world units from the instance origin and mapped back into the instance's local frame,
 * so rotated / scaled instances all lean the same way. Grass can also shrink to nothing between
 * `fade[0]` and `fade[1]` meters from the camera (distance fade without transparency sorting), both
 * scaled by the tier's `lodScale`.
 *
 * Leaves (`leaves`: every crown, near and far, see leaves.ts) are cards cut out of the leaf atlas (gfx/textures/leafPatch.ts has
 * the light through them and the outline that holds at a distance). `card` ones also swing on their stems. No two plants are
 * quite the same green: each takes a tone from where it stands.
 *
 * One material per (base id, profile) — cached, never per object.
 */
import * as THREE from 'three';
import { getMaterial, useLeafAtlas, whenTexturesLoaded } from '../../gfx/materials';
import { leafFragment, keepNormalBegin } from '../../gfx/textures/leafPatch';
import type { MaterialId } from '../../gfx/materialIds';
import { lodScale } from '../../gfx/lodScale';

/** Shared clock for every wind material (advanced by VegetationSystem). */
export const windTime = { value: 0 };
/** Global wind strength multiplier (0 = calm). */
export const windStrength = { value: 1 };

export interface VegProfile {
  /** Trunk/stem sway per m² of height (trees ~0.0005, grass ~0.25). */
  sway: number;
  /** Leaf flutter amplitude (m); 0 for bark and other rigid parts. */
  flutter: number;
  /** Shrink to zero between these camera distances (grass, flowers). */
  fade?: [number, number];
  doubleSide?: boolean;
  /** Double-sided, with the back face lit as the front (thin blades drawn once instead of twice). */
  keepNormal?: boolean;
  /** Per-instance colour applied only where attribute aHead = 1 (flower heads). */
  heads?: boolean;
  /** Leaf cards that swing on their stems (the geometry has `aLeaf`; leaves.ts). */
  card?: boolean;
}

const cache = new Map<string, THREE.Material>();

const HEAD = /* glsl */ `
uniform float uVegTime;
uniform float uVegWind;
uniform float uVegSway;
uniform float uVegFlutter;
uniform vec2 uVegFade;
uniform float uVegLod;
#ifdef VEG_HEADS
attribute float aHead;
#endif
#ifdef VEG_CARD
attribute vec2 aLeaf;
#endif
`;

const SWAY = /* glsl */ `
{
  vec3 vO = vec3(0.0);
  mat3 vB = mat3(1.0);
  #ifdef USE_INSTANCING
    vO = instanceMatrix[3].xyz;
    vB = mat3(instanceMatrix);
  #endif
  vO = (modelMatrix * vec4(vO, 1.0)).xyz;
  float vS = length(vB[0]);
  float vPh = vO.x * 0.13 + vO.z * 0.11;
  float vH = max(transformed.y, 0.0) * vS;
  float vGust = 0.6 + 0.4 * sin(uVegTime * 0.27 + vPh * 0.15);
  // The whole plant bends from its base (zero at the ground, growing with height²).
  float vSw = (sin(uVegTime * 1.25 + vPh) * 0.7 + sin(uVegTime * 2.05 + vPh * 1.7) * 0.3) * vGust * uVegWind;
  vec3 vD = vec3(0.94, 0.0, 0.34) * vSw * uVegSway * vH * vH;
  // Leafy parts only (bark has no flutter): the crown moves in broad patches, so a clump moves as
  // one piece and the cards on it move with it instead of the surface rippling.
  float vF = uVegFlutter * min(vH, 3.0) * uVegWind * vGust;
  vec3 vQ = transformed * 0.9;
  vD += vec3(sin(uVegTime * 2.3 + vQ.x + vQ.y * 0.6 + vPh), 0.0, cos(uVegTime * 1.9 + vQ.z + vQ.y * 0.5 + vPh * 1.3)) * vF;
  #ifdef VEG_CARD
    // Each leaf spray swings on its stem: one phase per card, the stem end still, the tip moving.
    float vL = aLeaf.x * 6.2832;
    vD += vec3(sin(uVegTime * (6.0 + 4.0 * aLeaf.x) + vL), 0.5 * sin(uVegTime * (7.0 + 3.0 * aLeaf.x) + vL * 1.7), cos(uVegTime * (5.5 + 4.5 * aLeaf.x) + vL * 2.3))
      * (0.05 * aLeaf.y * uVegWind * vGust);
  #endif
  transformed += (transpose(vB) * vD) / max(vS * vS, 1e-4);
  #ifdef VEG_FADE
    float vDist = distance(vO, cameraPosition);
    transformed *= 1.0 - smoothstep(uVegFade.x * uVegLod, uVegFade.y * uVegLod, vDist);
  #endif
}
`;

const HEAD_COLOR = /* glsl */ `
#if defined( USE_COLOR ) || defined( USE_INSTANCING_COLOR )
  vColor = vec4( 1.0 );
#endif
#ifdef USE_COLOR
  vColor.rgb *= color;
#endif
#ifdef USE_INSTANCING_COLOR
  vColor.rgb = mix( vColor.rgb, vColor.rgb * instanceColor.rgb, aHead );
#endif
`;

/** Each plant's own tone: a little lighter or darker, a little yellower or bluer, from where it stands. */
const LEAF_TONE = /* glsl */ `#include <color_vertex>
#if defined( USE_INSTANCING ) && defined( USE_COLOR )
{
  float ltA = fract( sin( dot( instanceMatrix[ 3 ].xz, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ), ltB = fract( ltA * 57.31 );
  vColor.rgb *= ( 0.86 + 0.26 * ltA ) * mix( vec3( 0.93, 1.0, 1.04 ), vec3( 1.1, 1.02, 0.86 ), ltB );
}
#endif
`;

/** `base` is a library material id; `leaves` (the leaf atlas) takes colours and light of its own. */
export function vegMaterial(base: MaterialId, p: VegProfile): THREE.Material {
  const key = `${base}|${p.sway}|${p.flutter}|${p.fade?.join(',') ?? ''}|${p.doubleSide ? 1 : 0}${p.keepNormal ? 'k' : ''}|${p.heads ? 1 : 0}|${p.card ? 1 : 0}`;
  let m = cache.get(key);
  if (m) return m;
  const leaf = base === 'foliage_leaves';
  // (The library's own material is the still kind: a leaf material here is new, not a copy of it.)
  const mat = leaf ? new THREE.MeshStandardMaterial({ roughness: 0.78 }) : (getMaterial(base) as THREE.MeshStandardMaterial).clone();
  if (leaf) useLeafAtlas(mat);
  // A copy taken before the library's textures have come would stay flat for good (every trunk was plain brown).
  else if (!(getMaterial(base) as THREE.MeshStandardMaterial).map) void whenTexturesLoaded().then(() => {
    const src = getMaterial(base) as THREE.MeshStandardMaterial;
    if (!src.map) return;
    mat.map = src.map;
    mat.normalMap = src.normalMap;
    mat.normalScale.copy(src.normalScale);
    mat.roughnessMap = src.roughnessMap;
    mat.aoMap = src.aoMap;
    mat.aoMapIntensity = src.aoMapIntensity;
    mat.color.copy(src.color);
    mat.roughness = src.roughness;
    mat.needsUpdate = true;
  });
  mat.name = `veg:${key}`;
  mat.vertexColors = true;
  if (p.doubleSide || p.keepNormal) mat.side = THREE.DoubleSide;
  if (p.keepNormal) mat.defines = { ...(mat.defines ?? {}), VEG_KEEPNORMAL: '' };
  if (p.card) mat.defines = { ...(mat.defines ?? {}), VEG_CARD: '' };
  if (p.fade) mat.defines = { ...(mat.defines ?? {}), VEG_FADE: '' };
  if (p.heads) mat.defines = { ...(mat.defines ?? {}), VEG_HEADS: '' };
  const sway = { value: p.sway }, flutter = { value: p.flutter }, fade = { value: new THREE.Vector2(...(p.fade ?? [0, 0])) };
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uVegTime = windTime;
    shader.uniforms.uVegWind = windStrength;
    shader.uniforms.uVegSway = sway;
    shader.uniforms.uVegFlutter = flutter;
    shader.uniforms.uVegFade = fade;
    shader.uniforms.uVegLod = lodScale;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${HEAD}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${SWAY}`)
      .replace('#include <color_vertex>', p.heads ? HEAD_COLOR : leaf ? LEAF_TONE : '#include <color_vertex>');
    shader.fragmentShader = leaf ? leafFragment(shader.fragmentShader) : shader.fragmentShader.replace('#include <normal_fragment_begin>', keepNormalBegin());
  };
  mat.customProgramCacheKey = () => `veg3|${p.fade ? 1 : 0}|${p.heads ? 1 : 0}|${leaf ? 1 : 0}|${p.card ? 1 : 0}`;
  cache.set(key, mat);
  m = mat;
  return m;
}
