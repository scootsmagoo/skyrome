/**
 * The animals' coat: one material for all of them. The shape's vertices say where the dark points, the pale parts and the bare
 * nose are (tools/animals); the animal's own colours come in the first two matrices of its bone texture, so any number of
 * coats share one material and one program. A small tiling hair texture, drawn here in code, gives the lie of the coat.
 * Far animals of a herd are instanced and take their colour from the instance.
 */
import * as THREE from 'three';

export interface Coat {
  /** sRGB hex: the body, the points (legs, mane, muzzle), the pale parts, the patches. */
  base: number;
  points: number;
  light: number;
  patch?: number;
  /** How much of the animal is patched, 0–1. */
  patched?: number;
  /** The cloth of its pad. */
  cloth?: number;
}

export const COATS: Record<string, Coat[]> = {
  ox: [
    // The white-grey of the Umbrian and Campanian herds, a smokier one, the red, the dun.
    { base: 0xcfc8ba, points: 0x4a443f, light: 0xe9e4d8 },
    { base: 0xa39c91, points: 0x2f2b29, light: 0xd8d2c5 },
    { base: 0x6f4530, points: 0x33201a, light: 0xa98667 },
    { base: 0x9c8264, points: 0x46352a, light: 0xcfbea2 },
    { base: 0xd6cfc1, points: 0x54483f, light: 0xebe5d8, patch: 0x5c3a2a, patched: 0.45 },
  ],
  mule: [
    { base: 0x523c2d, points: 0x1c1613, light: 0xa9917a, cloth: 0x7c2f22 },
    { base: 0x382b24, points: 0x120e0c, light: 0x8f7762, cloth: 0x6a5a34 },
    { base: 0x7d7468, points: 0x2c2826, light: 0xc9c0b0, cloth: 0x7c2f22 },
    { base: 0x7e6950, points: 0x2a1f18, light: 0xc4b397, cloth: 0x3f4a5a },
  ],
  donkey: [
    { base: 0x857c71, points: 0x2e2825, light: 0xd6cdbd, cloth: 0x6a5a34 },
    { base: 0x6a5445, points: 0x231a16, light: 0xcbb99f, cloth: 0x6a5a34 },
  ],
  dog: [
    { base: 0x8a6a4a, points: 0x382820, light: 0xcdb997 },
    { base: 0x4a3a30, points: 0x17110f, light: 0x94785c },
    { base: 0xb9a383, points: 0x6a543c, light: 0xe2d6bd, patch: 0x3c2a20, patched: 0.4 },
    { base: 0x2b2522, points: 0x120f0e, light: 0x84664a },
  ],
};

/** Fixed colours [plain, dark end], in the order of PAL in tools/animals/kit.mjs. */
const PALETTE: [number, number][] = [
  [0xcdbf9f, 0x1d1815], // horn
  [0x3b332d, 0x1c1714], // hoof
  [0x24130a, 0x040303], // eye
  [0x2b2626, 0x161313], // bare nose
  [0x5e3a22, 0x2c1a10], // leather
  [0x6b4a2e, 0x3b2616], // wood
  [0xb08a4a, 0x5a4020], // bronze
  [0x7c2f22, 0x3a140f], // pad (the coat's cloth stands in for it)
  [0x6e3f3c, 0x2a1514], // mouth
  [0xd08a3a, 0x5a3614], // beak
];

const lin = (hex: number) => new THREE.Color(hex);
const vec = (c: THREE.Color) => `vec3(${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)})`;

/** Write a coat into the first two matrices of a bone array. `tint`: this one a little lighter or darker than its kind. */
export function writeCoat(out: Float32Array, c: Coat, tint = 1) {
  const put = (o: number, hex: number, w: number, k = tint) => {
    const q = lin(hex);
    out[o] = q.r * k;
    out[o + 1] = q.g * k;
    out[o + 2] = q.b * k;
    out[o + 3] = w;
  };
  put(0, c.base, c.patched ?? 0);
  put(4, c.points, 0);
  put(8, c.light, 0);
  put(12, c.patch ?? c.base, 0);
  put(16, c.cloth ?? 0x7c2f22, 0, 1);
}

// ------------------------------------------------------------------ hair

/** Metres of animal one tile of the hair covers: hairs of 1 to 3 mm. */
const HAIR_TILE = 0.13;

let hair: THREE.DataTexture | null = null;

/** 256², tiling: R how light the hair is, GB its slope (a normal's x and y), A slow clumps for the edges of patches. */
function hairTexture(): THREE.DataTexture {
  if (hair) return hair;
  const N = 256;
  const h = (x: number, y: number, s: number) => {
    let t = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 2147483647);
    t = Math.imul(t ^ (t >>> 13), 1274126177);
    return ((t ^ (t >>> 16)) >>> 0) / 4294967296;
  };
  /** Value noise with a × b cells over the tile. */
  const noise = (u: number, v: number, a: number, b: number, s: number) => {
    const x = u * a, y = v * b, i = Math.floor(x), j = Math.floor(y);
    let f = x - i, g = y - j;
    f = f * f * (3 - 2 * f);
    g = g * g * (3 - 2 * g);
    const q = (m: number, n: number) => h(((i + m) % a + a) % a, ((j + n) % b + b) % b, s);
    return (q(0, 0) * (1 - f) + q(1, 0) * f) * (1 - g) + (q(0, 1) * (1 - f) + q(1, 1) * f) * g;
  };
  const H = new Float32Array(N * N), C = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const v = y / N;
    // The hairs wander a little on their way.
    const u = x / N + (noise(x / N, v, 5, 5, 1) - 0.5) * 0.022 + (noise(x / N, v, 16, 13, 2) - 0.5) * 0.012;
    C[y * N + x] = noise(x / N, v, 6, 4, 3) * 0.6 + noise(x / N, v, 14, 9, 4) * 0.4;
    H[y * N + x] = noise(u, v, 100, 17, 5) * 0.46 + noise(u, v, 60, 11, 6) * 0.34 + noise(u, v, 26, 7, 7) * 0.2;
  }
  const d = new Uint8Array(N * N * 4);
  const at = (x: number, y: number) => H[((y + N) % N) * N + ((x + N) % N)];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const o = (y * N + x) * 4;
    d[o] = THREE.MathUtils.clamp((at(x, y) - 0.5) * 1.5 + 0.5, 0, 1) * 255;
    d[o + 1] = THREE.MathUtils.clamp(0.5 - (at(x + 1, y) - at(x - 1, y)) * 1.6, 0, 1) * 255;
    d[o + 2] = THREE.MathUtils.clamp(0.5 - (at(x, y + 1) - at(x, y - 1)) * 1.6, 0, 1) * 255;
    d[o + 3] = C[y * N + x] * 255;
  }
  hair = new THREE.DataTexture(d, N, N, THREE.RGBAFormat);
  hair.wrapS = hair.wrapT = THREE.RepeatWrapping;
  hair.magFilter = THREE.LinearFilter;
  hair.minFilter = THREE.LinearMipmapLinearFilter;
  hair.generateMipmaps = true;
  hair.anisotropy = 4;
  hair.name = 'animals:hair';
  hair.needsUpdate = true;
  return hair;
}

// ------------------------------------------------------------------ material

let detail = true;
/** Low graphics: no slope of the single hairs. Before the first animal is made. */
export function setCoatDetail(on: boolean) {
  detail = on;
}

let material: THREE.MeshStandardMaterial | null = null;

export function coatMaterial(): THREE.MeshStandardMaterial {
  if (material) return material;
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, metalness: 0 });
  m.name = 'animals:coat';
  const near = detail;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.hairMap = { value: hairTexture() };
    sh.vertexShader = sh.vertexShader
      .replace('#include <skinning_pars_vertex>', `#include <skinning_pars_vertex>
attribute vec4 coatMask; // to the points, to the pale parts, patch field, openness
attribute vec4 coatKind; // fixed colour + 1 (0: coat), roughness, hair
varying vec3 vCoat;
varying vec3 vPatch;
varying vec4 vFur;
varying vec2 vHairUv;
varying vec2 vShade;
const vec3 FIXED[${PALETTE.length * 2}] = vec3[${PALETTE.length * 2}](${PALETTE.flatMap(([a, b]) => [vec(lin(a)), vec(lin(b))]).join(', ')});`)
      .replace('#include <uv_vertex>', `#include <uv_vertex>
{
  #ifdef USE_SKINNING
    mat4 coatA = getBoneMatrix( 0.0 );
    vec3 cloth = getBoneMatrix( 1.0 )[0].rgb;
  #else
    vec3 one = vec3( 0.5 );
    #ifdef USE_INSTANCING_COLOR
      one = instanceColor.rgb;
    #endif
    mat4 coatA = mat4( vec4( one, 0.0 ), vec4( one * 0.22, 0.0 ), vec4( mix( one, vec3( 0.8, 0.76, 0.68 ), 0.35 ), 0.0 ), vec4( one, 0.0 ) );
    vec3 cloth = vec3( 0.2, 0.03, 0.02 );
  #endif
  int fixedAt = int( coatKind.x + 0.5 );
  if ( fixedAt == 0 ) {
    vCoat = mix( mix( coatA[0].rgb, coatA[2].rgb, coatMask.y ), coatA[1].rgb, coatMask.x );
    vPatch = mix( coatA[3].rgb, coatA[1].rgb, coatMask.x );
    vFur = vec4( coatMask.z, coatA[0].w, coatKind.z / 255.0, coatKind.y / 255.0 );
  } else {
    vCoat = mix( FIXED[fixedAt * 2 - 2], FIXED[fixedAt * 2 - 1], coatMask.x );
    if ( fixedAt == 8 ) vCoat = cloth;
    if ( fixedAt == 3 ) vCoat = mix( vCoat, vec3( 0.32, 0.27, 0.24 ), coatMask.y );
    vPatch = vCoat;
    vFur = vec4( 0.0, 0.0, fixedAt == 8 ? 0.8 : 0.0, coatKind.y / 255.0 );
  }
  vShade = vec2( coatMask.w, fixedAt == 3 ? 1.0 : fixedAt == 4 ? 0.25 : 0.0 );
  vHairUv = uv * ${(4 / HAIR_TILE).toFixed(4)};
}`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform sampler2D hairMap;
varying vec3 vCoat;
varying vec3 vPatch;
varying vec4 vFur;
varying vec2 vHairUv;
varying vec2 vShade;`)
      .replace('#include <color_fragment>', `vec4 hairs = texture2D( hairMap, vHairUv );
  float clump = texture2D( hairMap, vHairUv * 0.23 ).a;
  float patchy = smoothstep( -0.035, 0.035, vFur.x + ( clump - 0.5 ) * 0.16 + ( hairs.r - 0.5 ) * 0.08 - ( 1.0 - vFur.y ) ) * step( 0.01, vFur.y );
  diffuseColor.rgb = mix( vCoat, vPatch, patchy );
  diffuseColor.rgb *= 1.0 + ( ( hairs.r - 0.5 ) * 0.42 + ( hairs.a - 0.5 ) * 0.12 + ( clump - 0.5 ) * 0.22 ) * vFur.z;
  diffuseColor.rgb *= 0.55 + 0.45 * vShade.x;`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = clamp( vFur.w + ( 0.5 - hairs.r ) * 0.35 * vFur.z, 0.05, 1.0 );`)
      .replace('#include <normal_fragment_maps>', near ? `#include <normal_fragment_maps>
{
  vec3 px = dFdx( - vViewPosition ), py = dFdy( - vViewPosition );
  vec2 ux = dFdx( vHairUv ), uy = dFdy( vHairUv );
  vec3 r1 = cross( py, normal ), r2 = cross( normal, px );
  vec3 tU = r1 * ux.x + r2 * uy.x, tV = r1 * ux.y + r2 * uy.y;
  float inv = max( dot( tU, tU ), dot( tV, tV ) );
  vec2 slope = ( hairs.gb - 0.5 ) * 0.5 * vFur.z;
  if ( inv > 0.0 ) normal = normalize( normal + ( tU * slope.x + tV * slope.y ) * inversesqrt( inv ) * faceDirection );
}` : '#include <normal_fragment_maps>')
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>
  reflectedLight.indirectDiffuse *= vShade.x;
  reflectedLight.indirectSpecular *= vShade.x;
  {
    // Light caught in the tips of the hair at the edge of the body; and the wet of the eye and nose: a small window of sky.
    vec3 toEye = normalize( vViewPosition );
    float edge = 1.0 - clamp( dot( normal, toEye ), 0.0, 1.0 );
    reflectedLight.indirectDiffuse *= 1.0 + 0.7 * vFur.z * edge * edge * edge;
    if ( vShade.y > 0.1 ) {
      vec3 up = normalize( ( viewMatrix * vec4( 0.25, 1.0, 0.1, 0.0 ) ).xyz + toEye * 1.2 );
      float glint = pow( max( dot( reflect( - toEye, normal ), up ), 0.0 ), mix( 14.0, 26.0, vShade.y ) );
      // What falls on it, whatever its own colour: the sky and the lamps are both in the eye.
      vec3 falls = reflectedLight.directDiffuse / max( diffuseColor.rgb, vec3( 0.004 ) ) + reflectedLight.indirectDiffuse / max( diffuseColor.rgb, vec3( 0.004 ) );
      reflectedLight.indirectSpecular += min( falls, vec3( 3.0 ) ) * glint * vShade.y * 0.8;
    }
  }`);
  };
  m.customProgramCacheKey = () => `animals:coat:${near}`;
  material = m;
  return m;
}
