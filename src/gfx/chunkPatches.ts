/**
 * Patches to three.js's shared shader chunks, installed once before the first material compiles
 * (`installChunkPatches`, called from main.ts right after the renderer exists).
 *
 * Dark point lights cost nothing. The light pool (world/lights/LightPool.ts) keeps exactly eight
 * PointLights in the scene so that lighting a lamp never recompiles a shader, and by day all eight
 * sit at intensity 0 (fires light nothing in sunlight). three.js still ran its whole direct-light
 * model for each of them on every lit pixel: the light vector and fall-off, then the GGX specular
 * and diffuse terms (and, on hair, the two Kajiya-Kay lobes) eight times over, all multiplied by
 * a colour of zero. The patch skips
 *  - a light whose colour is zero (switched off: the same for every pixel of a draw, so the GPU
 *    branches as one), and
 *  - the lighting model where a light's colour at this pixel is zero (out of its range: three.js's
 *    fall-off ends at the light's `distance`).
 * The picture is the same to the bit (each skipped term was a product with zero). In the Forum at
 * noon the frame's GPU time fell by about a fifth (docs/research/perf-audit-2026-10.md, phase 3).
 *
 * `?lodoff=lightskip` or `?lodoff=planebias` leaves the chunks alone (A/B runs); `originalChunks` keeps the unpatched text
 * for scripts/perf-probe.mjs's in-page A/B.
 */
import * as THREE from 'three';

/** The point-light loop of `lights_fragment_begin` as three r186 writes it (body up to RE_Direct). */
const POINT_LOOP =
  /(for \( int i = 0; i < NUM_POINT_LIGHTS; i \+\+ \) \{\s*pointLight = pointLights\[ i \];)([\s\S]*?)(RE_Direct\( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight \);)(\s*\}\s*#pragma unroll_loop_end)/;

/**
 * `lights_fragment_begin` with each point light's work behind its colour and the lighting model
 * behind `directLight.visible` (pure). Null when the chunk does not have the expected shape
 * (another three.js version): then nothing is patched and the game draws as before.
 */
export function skipDarkPointLights(chunk: string): string | null {
  const m = POINT_LOOP.exec(chunk);
  if (!m) return null;
  const [all, head, body, call, tail] = m;
  const patched = `${head}\n\n\t\tif ( pointLight.color != vec3( 0.0 ) ) {${body}if ( directLight.visible ) ${call}\n\n\t\t}${tail}`;
  return chunk.slice(0, m.index) + patched + chunk.slice(m.index + all.length);
}

/**
 * Shadows that start at the shoes. three.js's soft shadow compares every sample of its disc with ONE depth, so ground that
 * slopes against the light needs a bias as deep as the disc is wide or it stripes itself: ours was 0.3 m along the light,
 * and everything lower than that (feet, kerbs, the foot of a wall) cast nothing. Here each sample's depth follows the
 * receiver's own plane (from screen derivatives), and the bias grows with the slope by what one texel can be wrong:
 * what is left of the fixed bias is a few centimetres. No more texture reads than before.
 * Positive biases mean "toward the light" in either depth direction (three r186 adds them unflipped).
 * Null when the chunk does not have the expected shape.
 */
export function planeBias(chunk: string): string | null {
  const head = 'shadowCoord.z += shadowBias;';
  const i = chunk.indexOf(head);
  const end = chunk.indexOf('#elif defined( SHADOWMAP_TYPE_VSM )');
  if (i < 0 || end < i) return null;
  let body = chunk.slice(i + head.length, end);
  const tap = /vec3\( shadowCoord\.xy \+ vogelDiskSample\( (\d), 5, phi \) \* radius, shadowCoord\.z \)/g;
  if ((body.match(tap) ?? []).length !== 5) return null;
  body = body.replace(tap, 'skyTap( shadowCoord.xyz, skySlope, vogelDiskSample( $1, 5, phi ) * radius )');
  const fn = chunk.lastIndexOf('float getShadow(', i);
  if (fn < 0) return null;
  return `${chunk.slice(0, fn)}vec3 skyTap( vec3 c, vec2 slope, vec2 o ) { return vec3( c.xy + o, c.z + dot( slope, o ) ); }

\t\t${chunk.slice(fn, i)}#ifdef USE_REVERSED_DEPTH_BUFFER
\t\t\t\tconst float skyToLight = 1.0;
\t\t\t#else
\t\t\t\tconst float skyToLight = - 1.0;
\t\t\t#endif
\t\t\tvec3 skyDx = dFdx( shadowCoord.xyz ), skyDy = dFdy( shadowCoord.xyz );
\t\t\tfloat skyDet = skyDx.x * skyDy.y - skyDx.y * skyDy.x;
\t\t\tvec2 skySlope = abs( skyDet ) > 1e-18 ? vec2( skyDy.y * skyDx.z - skyDx.y * skyDy.z, skyDx.x * skyDy.z - skyDy.x * skyDx.z ) / skyDet : vec2( 0.0 );
\t\t\tvec2 skyMost = 0.0004 * shadowMapSize;
\t\t\tskySlope = clamp( skySlope, - skyMost, skyMost );
\t\t\tshadowCoord.z += skyToLight * ( shadowBias + 0.75 * dot( abs( skySlope ), 1.0 / shadowMapSize ) );${body}${chunk.slice(end)}`;
}

/**
 * People keep the lenient bias of before: the shadow map's texel is wider than a nose or a fold of cloth, and what a body
 * casts on itself through it is a blocky patch. (Their shadows on the ground and on each other are the ground's business.)
 */
export function lenientBodies(chunk: string): string | null {
  const line = 'vDirectionalShadowCoord[ i ] = directionalShadowMatrix[ i ] * shadowWorldPosition;';
  if (!chunk.includes(line)) return null;
  return chunk.replace(line, `${line}
\t\t\t#ifdef USE_SKINNING
\t\t\t\t#ifdef USE_REVERSED_DEPTH_BUFFER
\t\t\t\t\tvDirectionalShadowCoord[ i ].z += 0.0005;
\t\t\t\t#else
\t\t\t\t\tvDirectionalShadowCoord[ i ].z -= 0.0005;
\t\t\t\t#endif
\t\t\t#endif`);
}

/** The chunks as three.js shipped them (before `installChunkPatches`). */
export const originalChunks: Partial<Record<keyof typeof THREE.ShaderChunk, string>> = {};

let installed = false;

/** Patch the shared chunks (once). Returns which patches took. */
export function installChunkPatches(): { lightSkip: boolean; planeBias: boolean } {
  const res = { lightSkip: false, planeBias: false };
  if (installed) return res;
  installed = true;
  const off = new URLSearchParams(globalThis.location?.search ?? '').get('lodoff') ?? '';
  const plane = planeBias(THREE.ShaderChunk.shadowmap_pars_fragment);
  const bodies = lenientBodies(THREE.ShaderChunk.shadowmap_vertex);
  if (plane && bodies && !off.includes('planebias')) {
    THREE.ShaderChunk.shadowmap_pars_fragment = plane;
    THREE.ShaderChunk.shadowmap_vertex = bodies;
    res.planeBias = true;
  }
  if (!off.includes('lightskip')) {
    const src = THREE.ShaderChunk.lights_fragment_begin;
    const patched = skipDarkPointLights(src);
    if (patched) {
      originalChunks.lights_fragment_begin = src;
      THREE.ShaderChunk.lights_fragment_begin = patched;
      res.lightSkip = true;
    }
  }
  return res;
}
