/**
 * Rain-wet look for every MeshStandardMaterial / MeshPhysicalMaterial. Water fills the pores of stone and
 * brick, so they darken and their colour deepens; a film on whatever faces up shines; and on level ground
 * puddles gather in the hollows (world-space noise) and spread as the wetness rises: dark, flat (the
 * stone's normal map drowns) and smooth, so they show the sky by day and the lamps by night. While it
 * rains, drops ring them.
 *
 * Under a roof it stays dry where the surface knows how much open air it has (the public buildings:
 * textures/shelterPatch.ts); a house's own floor, plastered or signinum, stays dry as well.
 *
 * With `skyRainUniform.z` set the ground also writes how much of a mirror it is into the picture's alpha
 * (1 = none, 2 = all), and wetReflections.ts puts the buildings and the people into it (High only).
 * Everywhere else the environment map's sky is the reflection.
 *
 * Two shared uniforms drive all materials; metals are left alone. `skyWetUniform.value.y` (max wetness) is
 * 0 inside buildings.
 */
import * as THREE from 'three';
import type { SharedVec4 } from './fog';

/** x: wetness 0..1; y: cap (1 outdoors, 0 to disable); z: darkening; w: gloss. */
export const skyWetUniform = { value: { x: 0, y: 1, z: 0.5, w: 0.62 } as SharedVec4 };
/** x: time (s) for the ripples; y: rain falling now 0..1; z: 1 = write the mirror into alpha (post chain only). */
export const skyRainUniform = { value: { x: 0, y: 0, z: 0, w: 0 } as SharedVec4 };

/** Rings from drops on standing water: the slope of the surface at `p` (m). Shared with wetReflections.ts. */
export const RIPPLES = /* glsl */ `
float skyPuddleHash( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
vec2 skyRing( vec2 p, float t ) {
  vec2 c = floor( p );
  float h = skyPuddleHash( mod( c, 289.0 ) );
  float life = t * 1.3 + h;
  // Each cell's drop falls somewhere else every time.
  float n = mod( floor( life ), 61.0 );
  vec2 o = 0.3 + 0.4 * vec2( skyPuddleHash( mod( c, 289.0 ) + n ), skyPuddleHash( mod( c, 289.0 ) + n + 17.3 ) );
  vec2 d = p - c - o;
  float r = length( d ), a = fract( life );
  float w = ( r - a * 0.3 ) * 34.0;
  return d / max( r, 1e-3 ) * sin( w ) * exp( - w * w * 0.12 ) * ( 1.0 - a ) * ( 1.0 - a );
}
vec2 skyRipples( vec2 p, float t ) {
  return skyRing( p * 3.6, t ) + skyRing( p * 5.3 + 11.7, t + 0.37 );
}
`;

const PATCH = /* glsl */ `
{
  // Rain-wet surfaces (src/world/sky/wet.ts).
  float skyWetAmt = skyWet.x * skyWet.y * ( 1.0 - metalnessFactor );
  if ( skyWetAmt > 0.001 ) {
    vec3 skyUpV = normalize( ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz );
    float skyLevel = dot( nonPerturbedNormal, skyUpV );
    #ifdef SK_SPECAA
      skyWetAmt *= smoothstep( 0.5, 0.8, vSkShelter );
    #endif
    #ifdef SK_FACADE
      skyWetAmt *= 1.0 - smoothstep( 0.5, 0.9, skyLevel );
    #endif
    float skyUp = clamp( dot( normal, skyUpV ), 0.0, 1.0 );
    float skyW = skyWetAmt * ( 0.4 + 0.6 * skyUp );
    // Pores full of water: darker, and the colour with it.
    vec3 skyC = diffuseColor.rgb;
    diffuseColor.rgb *= mix( vec3( 1.0 ), ( 1.0 - skyWet.z ) * ( 0.72 + 0.6 * skyC ), skyW );
    // Grass drinks it (and what is loose and rough, half of it): no film, no pools.
    float skyFilm = skyWetAmt * smoothstep( 0.55, 0.95, skyLevel ) * smoothstep( 1.12, 1.0, skyC.g / max( skyC.r, 1e-3 ) ) * ( 1.0 - 0.5 * smoothstep( 0.88, 1.0, roughnessFactor ) );
    roughnessFactor = mix( roughnessFactor, 0.12 + roughnessFactor * ( 1.0 - skyWet.w ) * 0.45, skyFilm );
    if ( skyFilm > 0.01 ) {
      vec3 skyWp = cameraPosition + transpose( mat3( viewMatrix ) ) * ( -vViewPosition );
      float skyN = skyPuddleNoise( skyWp.xz * 0.32 ) * 0.7 + skyPuddleNoise( skyWp.xz * 1.3 + 9.0 ) * 0.24 + skyPuddleNoise( skyWp.xz * 5.7 + 3.0 ) * 0.06;
      // Water stands where the ground is level, and in smaller pools the more it falls.
      float skyEdge = 0.72 - 0.15 * smoothstep( 0.15, 1.0, skyWetAmt ) + 0.3 * smoothstep( 0.9985, 0.985, skyLevel ) + 0.12 * ( 1.0 - skyFilm / max( skyWetAmt, 1e-3 ) );
      float skyP = smoothstep( skyEdge, skyEdge + 0.05, skyN ) * skyFilm;
      diffuseColor.rgb *= 1.0 - 0.45 * skyP;
      roughnessFactor = mix( roughnessFactor, 0.06, skyP );
      // The film lies flatter than the stone under it.
      normal = normalize( mix( normal, skyUpV, max( 0.45 * skyFilm, skyP ) ) );
      float skyDist = length( vViewPosition );
      if ( skyRain.y * skyP > 0.01 && skyDist < 16.0 ) {
        vec2 skyR = skyRipples( skyWp.xz, skyRain.x ) * 0.16 * skyRain.y * skyP * smoothstep( 16.0, 5.0, skyDist );
        normal = normalize( normal + ( viewMatrix * vec4( skyR.x, 0.0, skyR.y, 0.0 ) ).xyz );
      }
      float skyCos = clamp( dot( normalize( vViewPosition ), skyUpV ), 0.0, 1.0 );
      // Without the mirror pass the reflection is the environment map's sky. It is turned down for matt walls, too dark
      // for water overhead; low over the ground the town stands in front of it, and it was a white sheet.
      if ( skyRain.z < 0.5 ) skyGleam = mix( 1.0, mix( 1.1, 2.3, smoothstep( 0.04, 0.3, skyCos ) ), max( skyP, 0.2 * skyFilm ) );
      skyMirror = skyRain.z * ( 0.05 + 0.95 * pow( 1.0 - skyCos, 4.0 ) ) * max( skyP, 0.45 * skyFilm );
    }
  }
}
`;

const PARS = /* glsl */ `
uniform vec4 skyWet;
uniform vec4 skyRain;
float skyMirror = 0.0;
float skyGleam = 1.0;
${RIPPLES}
float skyPuddleNoise( vec2 p ) {
  vec2 i = floor( p ), f = fract( p );
  vec2 u = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( skyPuddleHash( i ), skyPuddleHash( i + vec2( 1.0, 0.0 ) ), u.x ), mix( skyPuddleHash( i + vec2( 0.0, 1.0 ) ), skyPuddleHash( i + vec2( 1.0, 1.0 ) ), u.x ), u.y );
}
`;

let installed = false;

export function installWetness() {
  if (installed) return;
  installed = true;
  const chunks = THREE.ShaderChunk as unknown as Record<string, string>;
  chunks.lights_physical_fragment = PATCH + chunks.lights_physical_fragment;
  chunks.lights_physical_pars_fragment = PARS + chunks.lights_physical_pars_fragment;
  chunks.lights_fragment_maps += '\n#if defined( STANDARD ) && defined( USE_ENVMAP ) && defined( RE_IndirectSpecular )\n  radiance *= skyGleam;\n#endif\n';
  chunks.opaque_fragment += '\n#if defined( STANDARD ) && defined( OPAQUE )\n  gl_FragColor.a += skyMirror;\n#endif\n';
  for (const k of ['standard', 'physical'] as const) {
    THREE.ShaderLib[k].uniforms.skyWet = skyWetUniform;
    THREE.ShaderLib[k].uniforms.skyRain = skyRainUniform;
  }
}
