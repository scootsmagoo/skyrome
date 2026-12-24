/**
 * Cheap anti-tiling for the shared materials, injected with `onBeforeCompile`:
 *
 * - SK_MACRO: world-space 3D value noise (2 octaves, ALU only) modulates albedo brightness and
 *   shifts it slightly warm/cool, so a 2 m texture repeating over a 100 m wall no longer reads as
 *   a grid. Strength per material via the `skMacro` uniform.
 * - SK_DETILE: natural ground (grass, dirt, sand…) also blends a second, rotated and rescaled
 *   sample of the albedo map by a low-frequency noise mask. One extra texture fetch.
 *
 * - SK_CONTRAST: pulls the albedo map towards its own mean (`skContrast` 1 = unchanged). White
 *   marble scans carry strong grey veining that, in shade with no AO, dominates the forms of
 *   columns and mouldings; at 0.5–0.6 the veins stay visible but the shading reads first.
 *
 * - SK_CALM: fine courses (brick) fade to the map's mean with distance (strength `skCalm`, off on Low).
 *
 * - SK_WEATHER: walls weather. The street's dirt splashed up their feet and the damp risen into them
 *   (height above the terrain from the heightmap texture), and soft clouding from old rain above.
 *   Only on steep faces. Strength per material via `skWeather`; the ground grid is shared and set
 *   once the terrain exists (`setWeatherGround`); before that only the clouding shows. Nothing here
 *   has an outline: runs under sills, lost plaster and the like have a place and a cause, and are
 *   decals the builders put there (arch/fabric/stains.ts).
 *
 * - SK_SPECAA: specular anti-aliasing. The roughness is widened by the screen-space variance of the
 *   shading normal (Tokuyoshi/Kaplanis), so a normal-mapped stone far away stops sparkling and the
 *   highlight on a distant column stays a highlight instead of crawling.
 * - SK_DETAIL: a second look at the material's own normal map at ~5.3x the frequency and rotated,
 *   added onto the first (strength `skDetail`, fading out beyond ~18 m where mips would average it
 *   away anyway). Close up, the stone, plaster, paving and cloth gain grain the 2 m scan lacks.
 * - SK_MOTTLE: two octaves of stone-scale value noise (about 0.3 and 0.15 m) modulate the albedo
 *   a little per "stone", so a wall of one scan no longer carries the same stone colour everywhere.
 * - SK_WEAR: horizontal surfaces (paving) get worn patches in streaks along both ground axes:
 *   lighter, smoother (traffic polish) in the patch and a touch of dirt between them.
 * - SK_EDGE: street paving meets the ground. The street builder says per vertex how much earth lies on the
 *   paving (vSkEarth: 1 where it runs out to bare ground, 0 on the kept middle; shelterPatch.ts), and the
 *   earth takes the joints first, then the stones, with a ragged line; dust thins out beyond it. The
 *   earth is the terrain's own photo at the same place, so street and ground join unseen. 1 (Low) is the same
 *   with a coarser line (one noise and one photo read; the terrain's height is not looked up).
 * - SK_GRAIN: fine world-space grain bump (derivative bump mapping, no tangents needed, gone past ~9 m).
 *
 * - SK_ASHLAR, SK_VEIN, SK_METAL: cut-stone blocks, coloured veins and metal's reflections (stonePatch.ts).
 *
 * Every patched material shares the same shader source, so Three compiles one program per
 * define combination and only the uniform values differ per material.
 */
import * as THREE from 'three';
import { STONE_BLOCKS, STONE_COLOR, STONE_NORMAL, STONE_NORMAL_UV, STONE_PARS, type AshlarSpec, METAL_ENV } from './stonePatch';
import { SHELTER_FILL, SHELTER_PARS, SHELTER_VERTEX } from './shelterPatch';

const NOISE = /* glsl */ `
varying vec3 vSkWorld;
uniform sampler2D skNoiseTex;
uniform float skMacro;
uniform float skContrast;
uniform float skCalm;
uniform vec3 skMean;
uniform float skDetail;
uniform float skMottle;
uniform float skWear;
uniform float skGrain;
uniform float skPuddle;
#ifdef SK_EDGE
uniform float skEdge;
uniform sampler2D skEarth;
uniform vec4 skEarthK; // tint, 1 / repeat (m)
float skEdgeK = 0.0;
#endif
float skPuddleK = 0.0;
float skWearK = 0.0;
#ifdef SK_WEATHER
uniform float skWeather;
#endif
#ifdef SK_WEATHER
uniform highp sampler2D skGround;
uniform vec4 skGroundGrid; // minX, minZ, spacing, 1 when set
uniform vec2 skGroundN;
float skGroundAt( vec2 xz ) {
  vec2 f = clamp( ( xz - skGroundGrid.xy ) / skGroundGrid.z, vec2( 0.0 ), skGroundN - 1.001 );
  ivec2 i0 = ivec2( floor( f ) );
  ivec2 i1 = i0 + 1;
  vec2 t = fract( f );
  float a = texelFetch( skGround, i0, 0 ).r;
  float b = texelFetch( skGround, ivec2( i1.x, i0.y ), 0 ).r;
  float c = texelFetch( skGround, ivec2( i0.x, i1.y ), 0 ).r;
  float d = texelFetch( skGround, i1, 0 ).r;
  return mix( mix( a, b, t.x ), mix( c, d, t.x ), t.y );
}
#endif
// Value noise from one fetch of a tiny periodic lattice texture (period 32 units; the 3D point is
// sheared onto the plane), which the mips also filter once the frequency outruns the pixels.
float skNoise( vec3 x ) {
  return texture2D( skNoiseTex, vec2( x.x + x.y * 0.6180339, x.z + x.y * 0.4142136 ) * ( 1.0 / 32.0 ) ).r;
}
// Planar variant (no shear): for patterns laid on a wall in (along-wall, up) coordinates, where the
// 3D shear above would tilt every blotch by ~30 degrees and read as slashes and camouflage.
float skNoise2( vec2 p ) {
  return texture2D( skNoiseTex, p * ( 1.0 / 32.0 ) ).r;
}
`;

/** Writes `vSkWorld`, the vertex in the world, for plain, instanced and batched meshes. */
export const VERTEX_WORLD = /* glsl */ `
#include <project_vertex>
{
  vec4 skWp = vec4( transformed, 1.0 );
  #ifdef USE_BATCHING
    skWp = batchingMatrix * skWp;
  #endif
  #ifdef USE_INSTANCING
    skWp = instanceMatrix * skWp;
  #endif
  vSkWorld = ( modelMatrix * skWp ).xyz;
}
`;

const MAP_FRAGMENT = /* glsl */ `
#ifdef USE_MAP
  vec4 sampledDiffuseColor = texture2D( map, vMapUv );
  #ifdef SK_DETILE
  {
    float skW = smoothstep( 0.35, 0.65, skNoise( vSkWorld * 0.13 + 5.0 ) );
    vec2 skUv = mat2( 0.8, -0.6, 0.6, 0.8 ) * vMapUv * 0.71 + vec2( 0.37, 0.61 );
    sampledDiffuseColor = mix( sampledDiffuseColor, texture2D( map, skUv ), skW );
  }
  #endif
  #ifdef SK_CONTRAST
    sampledDiffuseColor.rgb = mix( skMean, sampledDiffuseColor.rgb, skContrast );
  #endif
  #ifdef SK_CALM
    // Courses thinner than a pixel leave dashes and shimmer: far off the wall keeps its colour, not its bricks.
    sampledDiffuseColor.rgb = mix( sampledDiffuseColor.rgb, skMean, skCalm * smoothstep( 9.0, 45.0, distance( vSkWorld, cameraPosition ) ) );
  #endif
  diffuseColor *= sampledDiffuseColor;
#endif
${STONE_COLOR}
#ifdef SK_MACRO
{
  float skA = skNoise( vSkWorld * 0.09 ) * 0.62 + skNoise( vSkWorld * 0.41 + 17.0 ) * 0.38;
  float skB = skNoise( vSkWorld * 0.035 + 31.0 );
  diffuseColor.rgb *= 1.0 + skMacro * ( skA * 2.0 - 1.0 );
  diffuseColor.rgb *= mix( vec3( 1.0 ), mix( vec3( 0.96, 0.98, 1.03 ), vec3( 1.04, 1.0, 0.94 ), skB ), clamp( skMacro * 6.0, 0.0, 1.0 ) );
}
#endif
#ifdef SK_MOTTLE
{
  float skM = skNoise( vSkWorld * 3.3 + 41.0 ) * 0.65 + skNoise( vSkWorld * 7.9 + 9.0 ) * 0.35;
  float skMf = 1.0 - smoothstep( 40.0, 140.0, length( vSkWorld - cameraPosition ) );
  diffuseColor.rgb *= 1.0 + skMottle * skMf * ( skM * 2.0 - 1.0 );
}
#endif
#ifdef SK_WEAR
{
  vec3 skWn = normalize( cross( dFdx( vSkWorld ), dFdy( vSkWorld ) ) );
  float skFlat = smoothstep( 0.75, 0.95, abs( skWn.y ) );
  // Streaks along x and along z cross into patches; only where both agree is the stone polished.
  float skA1 = skNoise( vec3( vSkWorld.x * 0.07, 0.0, vSkWorld.z * 0.9 ) + 71.0 );
  float skA2 = skNoise( vec3( vSkWorld.x * 0.9, 0.0, vSkWorld.z * 0.07 ) + 13.0 );
  float skP = smoothstep( 0.42, 0.72, max( skA1, skA2 ) * 0.7 + skNoise( vSkWorld * 0.31 + 5.0 ) * 0.3 );
  skWearK = skP * skFlat * skWear;
  diffuseColor.rgb *= 1.0 + 0.2 * skWearK - 0.05 * ( 1.0 - skP ) * skFlat * skWear;
}
#endif
#ifdef SK_PUDDLE
{
  // Street wetness: damp darker patches where water stands after rain, and small clear puddles in
  // the hollows (darker, glassy, flat), with a few dung and oil smudges. World-space, flat faces only.
  vec3 skPn = normalize( ( vec4( vNormal, 0.0 ) * viewMatrix ).xyz );
  float skPf = smoothstep( 0.8, 0.96, skPn.y );
  // Water stands only where the paving is level (within about 3 in 100); on a slope it has run off.
  float skPl = 1.0 - smoothstep( 0.02, 0.045, length( skPn.xz ) );
  float skPh = skNoise( vec3( vSkWorld.x * 0.13, 0.0, vSkWorld.z * 0.13 ) + 37.0 ) * 0.62 + skNoise( vec3( vSkWorld.x * 0.41, 0.0, vSkWorld.z * 0.41 ) + 5.0 ) * 0.38;
  float skDampP = smoothstep( 0.44, 0.6, skPh ) * skPf * skPuddle;
  skPuddleK = smoothstep( 0.67, 0.71, skPh ) * skPf * skPl * skPuddle;
  float skSm = smoothstep( 0.72, 0.8, skNoise( vSkWorld * 2.1 + 53.0 ) * 0.7 + skNoise( vSkWorld * 6.7 + 3.0 ) * 0.3 ) * skPf * skPuddle;
  diffuseColor.rgb *= 1.0 - 0.4 * skDampP - 0.3 * skPuddleK - 0.35 * skSm;
  diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * vec3( 0.9, 0.85, 0.75 ), skDampP * 0.5 );
  skPuddleK = max( skPuddleK, skDampP * 0.35 );
}
#endif
#ifdef SK_EDGE
{
  float skN1 = skNoise2( vSkWorld.xz * 0.55 + 3.0 );
  #if SK_EDGE == 2
    float skN2 = skNoise2( vSkWorld.xz * 2.7 + 19.0 );
  #else
    float skN2 = skN1;
  #endif
  // (Softened and a shade darker, as the terrain's own mix of its samples, grit and damp comes out.)
  vec3 skEc = texture2D( skEarth, vSkWorld.xz * skEarthK.w, 0.5 ).rgb * skEarthK.rgb * ( 0.74 + 0.2 * skN1 );
  // Joints are dark in the paving's own picture and hollow in its occlusion: together they tell a joint from a dark stone.
  float skTop = 0.5;
  #ifdef USE_MAP
    skTop = clamp( dot( sampledDiffuseColor.rgb, vec3( 0.3, 0.59, 0.11 ) ) / max( dot( skMean, vec3( 0.3, 0.59, 0.11 ) ), 1e-3 ) * 0.5, 0.0, 1.0 );
  #endif
  #if defined( USE_AOMAP ) && SK_EDGE == 2
    skTop = mix( skTop, smoothstep( 0.35, 0.95, texture2D( aoMap, vAoMapUv ).r ), 0.6 );
  #endif
  // A hard line: a stone is under the earth or it is not. (Nothing at 0, all of it at 1, whatever the noise.)
  float skE = vSkEarth + ( skN1 * 0.62 + skN2 * 0.38 - 0.5 ) * 1.25 * smoothstep( 0.0, 0.3, vSkEarth ) - ( skTop - 0.5 ) * 0.42;
  skEdgeK = max( smoothstep( 0.5, 0.62, skE ), smoothstep( 0.86, 0.98, vSkEarth ) ) * skEdge;
  float skDust = smoothstep( 0.02, 0.7, vSkEarth + ( skN1 - 0.5 ) * 0.3 ) * 0.4 * skEdge;
  diffuseColor.rgb = mix( diffuseColor.rgb, skEc, max( skEdgeK, skDust ) ) * ( 1.0 - 0.7 * skEdgeK * ( 1.0 - skEdgeK ) );
}
#endif
#ifdef SK_WEATHER
{
  // The wall's own normal, in the world. A normal from screen derivatives of vSkWorld is not steady
  // hundreds of metres from the origin (float rounding tilts it per 2x2 pixel quad), and skU below
  // multiplies that tilt by the distance from the origin: the wall patterns broke into static.
  #ifndef FLAT_SHADED
    vec3 skN = normalize( ( vec4( vNormal, 0.0 ) * viewMatrix ).xyz );
  #else
    vec3 skN = normalize( cross( dFdx( vSkWorld ), dFdy( vSkWorld ) ) );
  #endif
  float skVert = 1.0 - smoothstep( 0.35, 0.75, abs( skN.y ) );
  // Wall coordinates (metres along the wall, metres up) on steep faces, the ground plane elsewhere.
  vec2 skT = normalize( vec2( -skN.z, skN.x ) + 1e-5 );
  float skU = dot( vSkWorld.xz, skT );
  vec2 skWc = skVert > 0.5 ? vec2( skU, vSkWorld.y ) : vSkWorld.xz;
  {  // (no branch: skNoise samples a texture, whose mips need uniform control flow)
    float skAbove = vSkWorld.y - skGroundAt( vSkWorld.xz );
    float skH = skGroundGrid.w > 0.0 ? max( skAbove, 0.0 ) : 100.0;
    // Interior cells sit far under the ground (world/interiors): no street weather down there.
    float skW = skWeather * skVert * ( skGroundGrid.w < 0.5 || skAbove > -6.0 ? 1.0 : 0.0 );
    float skG0 = skGroundGrid.w > 0.0 ? skW : 0.0; // what only happens near the ground
    // One coarse and one fine reading of the wall's own noise carry all the patterns below.
    float skN1 = skNoise2( vec2( skU * 0.55, vSkWorld.y * 0.8 ) + 3.0 );
    float skN2 = skNoise2( skWc * 3.7 + 29.0 );
    // The splash zone: rain throws the street's dirt up the wall. A dun film that covers brick and
    // joint alike, thickest at the foot, thinning out over 0.5 to 1.3 m in spatters.
    float skTop = 0.45 + 0.85 * skN1;
    float skG = 1.0 - smoothstep( 0.0, skTop, skH );
    skG = clamp( skG + 2.4 * skG * ( 1.0 - skG ) * ( skN2 - 0.5 ), 0.0, 1.0 );
    vec3 skFilm = mix( diffuseColor.rgb * vec3( 0.55, 0.48, 0.4 ), vec3( 0.125, 0.094, 0.062 ), 0.6 );
    diffuseColor.rgb = mix( diffuseColor.rgb, skFilm, min( skG * 1.05 * skG0, 1.0 ) );
    // Rising damp: the wall is a shade darker up to a tide line that wanders at knee to hip height.
    float skTide = 0.35 + 1.1 * skNoise2( vec2( skU * 0.31, 7.0 ) ) + 0.18 * ( skN2 - 0.5 );
    float skWet = 1.0 - smoothstep( skTide - 0.22, skTide, skH );
    diffuseColor.rgb *= 1.0 - 0.14 * skWet * skG0;
    // The last handspan stays wet, and goes green-black where it does.
    float skDamp = ( 1.0 - smoothstep( 0.02, 0.16 + 0.22 * skN2, skH ) ) * skG0;
    diffuseColor.rgb *= mix( vec3( 1.0 ), vec3( 0.6, 0.62, 0.52 ), min( skDamp, 1.0 ) );
    #ifdef SK_FACADE
    {
      // Faded, chalky paint high up where the sun and rain reach.
      float skFade = smoothstep( 3.5, 11.0, skH ) * ( skGroundGrid.w > 0.0 ? 1.0 : 0.0 ) * skVert;
      float skLum = dot( diffuseColor.rgb, vec3( 0.2126, 0.7152, 0.0722 ) );
      diffuseColor.rgb = mix( diffuseColor.rgb, vec3( skLum ) * 1.1 + 0.02, 0.22 * skFade * ( 0.5 + skN1 ) );
    }
    #endif
    // Old rain on the open wall: soft clouding, drawn out downward and faint. The runs that start at
    // a sill or a cornice are decals (arch/fabric/stains.ts), since only the builder knows where one is.
    float skS = skNoise2( vec2( skU * 0.8 + 7.0, vSkWorld.y * 0.22 ) ) * 0.6 + skNoise2( vec2( skU * 3.1, vSkWorld.y * 0.35 + 11.0 ) ) * 0.4;
    diffuseColor.rgb *= 1.0 - 0.3 * smoothstep( 0.45, 0.85, skS ) * skW;
  }
}
#endif
`;

/** Buried joints throw no shade: three's aomap_fragment, its strength taken off where the earth lies. There the
 *  earth's own hollows dim the sky's light instead, as the terrain's do (terrainMaterial.ts: half of the photo's
 *  occlusion, mean 0.46): without it the earth on a street was half as bright again as the ground beside it in shade. */
const EDGE_AO = `#ifdef SK_EDGE
#define SK_AO_KEEP ( 1.0 - skEdgeK )
#else
#define SK_AO_KEEP 1.0
#endif
${THREE.ShaderChunk.aomap_fragment.replace('* aoMapIntensity', '* aoMapIntensity * SK_AO_KEEP')}
#ifdef SK_EDGE
  reflectedLight.indirectDiffuse *= 1.0 - 0.27 * skEdgeK;
  reflectedLight.indirectSpecular *= 1.0 - 0.46 * skEdgeK;
#endif`;

/** three's normal_fragment_maps with the detail layer and the specular-AA roughness widening folded in. */
function normalFragmentMaps(): string {
  let c: string = THREE.ShaderChunk.normal_fragment_maps;
  c = c.replace(
    'mapN.xy *= normalScale;',
    `#ifdef SK_DETAIL
    {
      vec2 skDn = texture2D( normalMap, mat2( 0.8, -0.6, 0.6, 0.8 ) * vNormalMapUv * 5.3 + 0.37 ).xy * 2.0 - 1.0;
      mapN.xy += skDn * skDetail * ( 1.0 - smoothstep( 6.0, 18.0, length( vViewPosition ) ) );
    }
    #endif
    mapN.xy *= normalScale;${STONE_NORMAL}`,
  );
  return `${STONE_NORMAL_UV}${c}
#ifdef SK_PUDDLE
  normal = normalize( mix( normal, nonPerturbedNormal, skPuddleK ) );
#endif
#ifdef SK_EDGE
  normal = normalize( mix( normal, nonPerturbedNormal, skEdgeK * 0.8 ) );
#endif
#ifdef SK_GRAIN
{
  // Fine grain bump from world-space noise (no tangent frame needed): derivative bump mapping.
  // Planar on the face it lies on: skNoise's shear drew diagonal scratches over every wall.
  vec3 skGn = abs( ( vec4( nonPerturbedNormal, 0.0 ) * viewMatrix ).xyz );
  vec2 skGp = skGn.y > 0.7 ? vSkWorld.xz : vec2( skGn.x > skGn.z ? vSkWorld.z : vSkWorld.x, vSkWorld.y );
  float skGh = skNoise2( skGp * 38.0 ) * 0.6 + skNoise2( skGp * 91.0 + 7.0 ) * 0.4;
  float skGf = skGrain * ( 1.0 - smoothstep( 3.0, 9.0, length( vViewPosition ) ) );
  vec3 skSx = dFdx( - vViewPosition ), skSy = dFdy( - vViewPosition );
  vec3 skR1 = cross( skSy, normal ), skR2 = cross( normal, skSx );
  float skDet = dot( skSx, skR1 );
  vec3 skGrad = sign( skDet ) * ( dFdx( skGh ) * skR1 + dFdy( skGh ) * skR2 );
  normal = normalize( abs( skDet ) * normal - skGf * 0.012 * skGrad );
}
#endif
#ifdef SK_SPECAA
{
  vec3 skDx = dFdx( normal ), skDy = dFdy( normal );
  float skVar = min( 0.5 * ( dot( skDx, skDx ) + dot( skDy, skDy ) ), 0.25 );
  roughnessFactor = sqrt( clamp( roughnessFactor * roughnessFactor + skVar, 0.0, 1.0 ) );
}
#endif`;
}

/**
 * Near-field detail (SK_DETAIL, SK_GRAIN: only seen within 18 and 9 m): off for the Low tier
 * (core/graphics.ts `sessionQuality`). Read when a material is made, so set it before.
 */
let nearDetail = true;
export function setNearMaterialDetail(on: boolean) {
  nearDetail = on;
}
/** Whether the cut-stone joints are drawn in the shader (not on Low). */
export const stoneInShader = () => nearDetail;

/** Whether materials carry near-field detail this session (read when a material is made). */
export function nearMaterialDetail(): boolean {
  return nearDetail;
}

/** `?puddle=0` switches the street wetness off, for A/B shots. */
const NO_PUDDLE = typeof location !== 'undefined' && new URLSearchParams(location.search).get('puddle') === '0';

let noiseTex: THREE.DataTexture | null = null;

/** A 256² periodic value-noise texture (32 lattice cells, smooth between them), four independent channels. */
function skNoiseTexture(): THREE.DataTexture {
  if (noiseTex) return noiseTex;
  const N = 256, CELLS = 32, K = N / CELLS;
  const data = new Uint8Array(N * N * 4);
  let seed = 0x9e3779b9;
  const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  for (let c = 0; c < 4; c++) {
    const lat = new Float32Array(CELLS * CELLS);
    for (let i = 0; i < lat.length; i++) lat[i] = rnd();
    const at = (i: number, j: number) => lat[(j % CELLS) * CELLS + (i % CELLS)];
    for (let y = 0; y < N; y++) {
      const fy = y / K, iy = Math.floor(fy), ty = fy - iy, uy = ty * ty * (3 - 2 * ty);
      for (let x = 0; x < N; x++) {
        const fx = x / K, ix = Math.floor(fx), tx = fx - ix, ux = tx * tx * (3 - 2 * tx);
        const a = at(ix, iy), b = at(ix + 1, iy), cc = at(ix, iy + 1), d = at(ix + 1, iy + 1);
        data[(y * N + x) * 4 + c] = Math.round((a + (b - a) * ux + (cc - a) * uy + (a - b - cc + d) * ux * uy) * 255);
      }
    }
  }
  noiseTex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat, THREE.UnsignedByteType);
  noiseTex.wrapS = noiseTex.wrapT = THREE.RepeatWrapping;
  noiseTex.magFilter = THREE.LinearFilter;
  noiseTex.minFilter = THREE.LinearMipmapLinearFilter;
  noiseTex.generateMipmaps = true;
  noiseTex.needsUpdate = true;
  return noiseTex;
}

/** The terrain heights every weathered material reads (one shared set of uniforms). */
const GROUND = {
  tex: { value: null as THREE.Texture | null },
  grid: { value: { x: 0, y: 0, z: 1, w: 0 } },
  n: { value: { x: 1, y: 1 } },
};

/** The earth between the stones of every street paving (one shared set of uniforms; flat until the photo is in). */
const EARTH = { tex: { value: flatEarth() as THREE.Texture }, k: { value: new THREE.Vector4(0.24, 0.18, 0.12, 0.3) } };

function flatEarth(): THREE.DataTexture {
  const t = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  t.needsUpdate = true;
  return t;
}

/** The ground's earth photo, its tint (linear) and its repeat in metres. */
export function setEdgeEarth(tex: THREE.Texture, tint: readonly number[], metres: number) {
  EARTH.tex.value = tex;
  EARTH.k.value.set(tint[0], tint[1], tint[2], 1 / metres);
}

/** Point the weathering at the terrain's height texture (game y per sample, row-major by z). */
export function setWeatherGround(tex: THREE.Texture | null, g: { minX: number; minZ: number; spacing: number; nx: number; nz: number }) {
  GROUND.tex.value = tex;
  GROUND.grid.value = { x: g.minX, y: g.minZ, z: g.spacing, w: tex ? 1 : 0 };
  GROUND.n.value = { x: g.nx, y: g.nz };
}


/**
 * Patch a MeshStandardMaterial in place. `macro` 0 disables the variation; `contrast` < 1 (with
 * `mean`, the map's average linear albedo) flattens the albedo map towards its mean. `detail` > 0
 * adds the detail-normal layer (needs a normal map), `mottle` the per-stone tint noise and `wear`
 * the polished-patch streaks on horizontal faces. Specular AA is always on.
 */
export function applyShaderPatch(
  material: THREE.MeshStandardMaterial,
  opts: { macro?: number; detile?: boolean; contrast?: number; calm?: number; mean?: readonly number[]; weather?: number; detail?: number; mottle?: number; wear?: number; grain?: number; facade?: boolean; puddle?: number; edge?: number; ashlar?: AshlarSpec; tile?: readonly [number, number]; vein?: { color: THREE.Color; amount: number }; metal?: boolean },
) {
  const macro = opts.macro ?? 0;
  const weather = opts.weather ?? 0;
  const detailV = nearDetail ? opts.detail ?? 0 : 0;
  const mottle = opts.mottle ?? 0;
  const wear = opts.wear ?? 0;
  const grain = nearDetail ? opts.grain ?? 0 : 0;
  const edge = opts.edge ?? 0;
  const puddle = NO_PUDDLE ? 0 : opts.puddle ?? 0;
  // SK_DETILE and SK_CONTRAST only act inside USE_MAP, so they are safe before the map loads.
  const detile = !!opts.detile;
  const contrast = opts.contrast !== undefined && opts.contrast < 1 && opts.mean ? opts.contrast : 1;
  material.defines = {
    ...(material.defines ?? {}),
    SK_SPECAA: '',
    ...(macro > 0 ? { SK_MACRO: '' } : {}),
    ...(weather > 0 ? { SK_WEATHER: '' } : {}),
    ...(detile ? { SK_DETILE: '' } : {}),
    // (cut stone always has it, at 1 when it is not wanted, so that all of it shares its programs)
    ...(contrast < 1 || (nearDetail && opts.ashlar && opts.tile) ? { SK_CONTRAST: '' } : {}),
    ...(nearDetail && opts.calm && opts.mean ? { SK_CALM: '' } : {}),
    ...(detailV > 0 ? { SK_DETAIL: '' } : {}),
    ...(mottle > 0 ? { SK_MOTTLE: '' } : {}),
    ...(wear > 0 ? { SK_WEAR: '' } : {}),
    ...(puddle > 0 ? { SK_PUDDLE: '' } : {}),
    ...(grain > 0 ? { SK_GRAIN: '' } : {}),
    ...(nearDetail && opts.ashlar && opts.tile ? { SK_ASHLAR: '' } : {}),
    ...(opts.vein && opts.mean ? { SK_VEIN: '' } : {}),
    ...(opts.metal ? { SK_METAL: '' } : {}),
    // Painted plaster and brick fade high up.
    ...(weather > 0 && opts.facade ? { SK_FACADE: '' } : {}),
  };
  const uniform = { value: macro };
  const contrastU = { value: contrast };
  const calmU = { value: opts.calm ?? 0 };
  const meanU = { value: { x: opts.mean?.[0] ?? 0.5, y: opts.mean?.[1] ?? 0.5, z: opts.mean?.[2] ?? 0.5 } };
  const weatherU = { value: weather };
  const detailU = { value: detailV };
  const mottleU = { value: mottle };
  const wearU = { value: wear };
  const grainU = { value: grain };
  const puddleU = { value: puddle };
  const edgeU = { value: edge };
  const ash = opts.ashlar;
  const tileU = { value: { x: opts.tile?.[0] ?? 2, y: opts.tile?.[1] ?? 2 } };
  const ashU = { value: { x: ash?.block[0] ?? 1, y: ash?.block[1] ?? 1, z: (ash?.joint ?? 0) / 2, w: ash?.tone ?? 0 } };
  const ashDarkU = { value: ash?.dark ?? 0.6 };
  const veinU = { value: { x: opts.vein?.color.r ?? 0, y: opts.vein?.color.g ?? 0, z: opts.vein?.color.b ?? 0, w: opts.vein?.amount ?? 0 } };
  material.userData.skMacro = uniform;
  material.userData.skWeather = weatherU;
  // The city's street batches switch SK_EDGE on in their copies (city/batches.ts), nobody else.
  material.userData.skEdge = edge > 0 ? (nearDetail ? 2 : 1) : 0;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.skNoiseTex = { value: skNoiseTexture() };
    shader.uniforms.skMacro = uniform;
    shader.uniforms.skContrast = contrastU;
    shader.uniforms.skCalm = calmU;
    shader.uniforms.skMean = meanU;
    shader.uniforms.skWeather = weatherU;
    shader.uniforms.skDetail = detailU;
    shader.uniforms.skMottle = mottleU;
    shader.uniforms.skWear = wearU;
    shader.uniforms.skGrain = grainU;
    shader.uniforms.skPuddle = puddleU;
    if (edge > 0) {
      shader.uniforms.skEdge = edgeU;
      shader.uniforms.skEarth = EARTH.tex;
      shader.uniforms.skEarthK = EARTH.k;
    }
    shader.uniforms.skTile = tileU;
    shader.uniforms.skAsh = ashU;
    shader.uniforms.skAshDark = ashDarkU;
    shader.uniforms.skVein = veinU;
    shader.uniforms.skGround = GROUND.tex;
    shader.uniforms.skGroundGrid = GROUND.grid;
    shader.uniforms.skGroundN = GROUND.n;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vSkWorld;\n${SHELTER_PARS}`)
      .replace('#include <project_vertex>', VERTEX_WORLD + SHELTER_VERTEX);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${SHELTER_PARS}\n${NOISE}${STONE_PARS}`)
      .replace('#include <map_fragment>', STONE_BLOCKS + MAP_FRAGMENT)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n#ifdef SK_WEAR\nroughnessFactor *= 1.0 - 0.25 * skWearK;\n#endif\n#ifdef SK_PUDDLE\nroughnessFactor = mix( roughnessFactor, 0.07, skPuddleK );\n#endif\n#ifdef SK_EDGE\nroughnessFactor = mix( roughnessFactor, 0.95, skEdgeK );\n#endif')
      .replace('#include <lights_fragment_end>', METAL_ENV + SHELTER_FILL + '#include <lights_fragment_end>')
      .replace('#include <normal_fragment_maps>', normalFragmentMaps())
      .replace('#include <aomap_fragment>', EDGE_AO);
  };
  material.customProgramCacheKey = () => 'skyrome-macro-v13';
}
