/**
 * Cut stone, drawn in the shader (used by shaderPatch.ts):
 *
 * - SK_ASHLAR: opus quadratum. The wall's UVs (metres / UV_METERS) are cut into courses of blocks with
 *   uneven head joints; every block samples its own part of the stone's maps (so veins and bedding
 *   stop at the joint), carries its own tone, and has a thin dark joint with a slightly drawn-down edge that
 *   catches the light. The joints are as thin as a pixel at any distance and fade out before they would shimmer.
 *   Arithmetic only: no texture reads.
 * - SK_VEIN: the dark veins of the albedo map take a colour of their own (violet in pavonazzetto,
 *   red-brown in giallo antico) instead of a darker shade of the ground.
 *
 * - SK_METAL: bare metal mirrors the sky at the sky's own brightness. The scene's environment light is
 *   turned down because the lights fill the shade on matt surfaces, but metal has nothing else to show, so bronze went
 *   as dark as wood.
 *
 * The first two read `vMapUv`, so they only act inside USE_MAP.
 */

export interface AshlarSpec {
  /** Mean block length and course height (m). */
  block: [number, number];
  /** Joint width (m). Tight marble ~0.006, old tufa ~0.015. */
  joint: number;
  /** Block-to-block tone, ± this share of the albedo. */
  tone: number;
  /** How dark the joint is (0..1). Default 0.6. */
  dark?: number;
}

export const STONE_PARS = /* glsl */ `
#ifdef SK_ASHLAR
uniform vec2 skTile;      // metres per map repeat
uniform vec4 skAsh;       // block length, course height, joint half-width, tone
uniform float skAshDark;
vec2 skAshBump = vec2( 0.0 );
float skHash2( vec2 p ) {
  return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 );
}
#endif
#ifdef SK_VEIN
uniform vec4 skVein;      // colour (linear), strength
#endif
`;

/** Before the albedo fetch: which block this is, and the maps' UVs moved to the block's own patch of stone. */
export const STONE_BLOCKS = /* glsl */ `
#if defined( SK_ASHLAR ) && defined( USE_MAP )
  vec2 skAp = vMapUv * skTile;
  vec2 skAw = abs( dFdx( skAp ) ) + abs( dFdy( skAp ) ) + 1e-5;
  float skRow = floor( skAp.y / skAsh.y );
  float skAx = skAp.x / skAsh.x + 0.5 * mod( skRow, 2.0 ) + 0.3 * skHash2( vec2( skRow, 17.0 ) );
  float skCol = floor( skAx );
  // Head joints wander by up to 0.3 of a block, so the lengths are uneven.
  float skJ0 = 0.3 * skHash2( vec2( skCol, skRow ) );
  float skAf = skAx - skCol;
  float skL = skAf - skJ0;
  float skR = 1.0 + 0.3 * skHash2( vec2( skCol + 1.0, skRow ) ) - skAf;
  if ( skL < 0.0 ) {
    skR = -skL;
    skCol -= 1.0;
    skL = skAf + 1.0 - 0.3 * skHash2( vec2( skCol, skRow ) );
  }
  float skDn = fract( skAp.y / skAsh.y );
  vec2 skAd = vec2( min( skL, skR ) * skAsh.x, min( skDn, 1.0 - skDn ) * skAsh.y );
  vec2 skAh = vec2( skHash2( vec2( skCol, skRow ) + 7.3 ), skHash2( vec2( skRow, skCol ) + 31.7 ) );
  vec2 skBlockUv = vMapUv + floor( skAh * 64.0 ) * vec2( 0.359375, 0.171875 );
  // One joint pixel wide at least while a course is still several pixels high, then gone.
  vec2 skJk = clamp( ( skAsh.z - skAd ) / skAw + 0.5, 0.0, 1.0 ) * clamp( max( 2.0 * skAsh.z / skAw, 0.4 - 0.4 * smoothstep( 0.05, 0.16, skAw / skAsh.y ) ), 0.0, 1.0 );
  float skJoint = max( skJk.x, skJk.y );
  // The arris: the last 2.5 cm fall away toward the joint.
  vec2 skEd = ( 1.0 - smoothstep( vec2( 0.0 ), vec2( 0.025 ) + skAsh.z, skAd ) ) * clamp( 0.05 / skAw, 0.0, 1.0 );
  skAshBump = skEd * vec2( skL < skR ? -0.55 : 0.55, skDn < 0.5 ? -0.55 : 0.55 );
  #define vMapUv skBlockUv
  #define vRoughnessMapUv skBlockUv
  #define vAoMapUv skBlockUv
#endif
`;

/** After the albedo fetch. */
export const STONE_COLOR = /* glsl */ `
#if defined( SK_VEIN ) && defined( USE_MAP )
{
  float skVl = dot( sampledDiffuseColor.rgb, vec3( 0.333 ) ) / dot( skMean, vec3( 0.333 ) );
  diffuseColor.rgb = mix( diffuseColor.rgb, skVein.rgb, skVein.a * smoothstep( 0.98, 0.62, skVl ) );
}
#endif
#if defined( SK_ASHLAR ) && defined( USE_MAP )
{
  diffuseColor.rgb *= 1.0 + skAsh.w * ( skAh.x * 2.0 - 1.0 );
  diffuseColor.rgb *= mix( vec3( 1.0 ), mix( vec3( 0.95, 0.985, 1.04 ), vec3( 1.04, 1.0, 0.93 ), skAh.y ), min( 1.0, skAsh.w * 9.0 ) );
  diffuseColor.rgb *= 1.0 - skAshDark * skJoint;
}
#endif
`;

/** With the normal map (the tangent frame was made from the unbroken UVs before this). */
export const STONE_NORMAL_UV = /* glsl */ `
#if defined( SK_ASHLAR ) && defined( USE_MAP )
  #define vNormalMapUv skBlockUv
#endif
`;
export const STONE_NORMAL = /* glsl */ `
#if defined( SK_ASHLAR ) && defined( USE_MAP )
    mapN.xy += skAshBump;
#endif
`;

/** Before lights_fragment_end. */
export const METAL_ENV = /* glsl */ `
#if defined( SK_METAL ) && defined( USE_ENVMAP )
{
  // What a metal mirrors has a shape: bright sky above, the dark band of the town along the horizon, lit ground
  // below. The map holds only sky and ground, so statues came out one flat yellow.
  float skRy = ( vec4( reflect( - geometryViewDir, normal ), 0.0 ) * viewMatrix ).y;
  radiance *= 1.35 + 1.0 * smoothstep( 0.05, 0.7, skRy ) - 0.85 * exp( - 14.0 * ( skRy - 0.02 ) * ( skRy - 0.02 ) );
}
iblIrradiance *= 1.7;
#endif
`;
