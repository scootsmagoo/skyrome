/**
 * The hair material: ONE MeshStandardMaterial for every head's hair and beard (the colour is in the vertex
 * colours at HAIR_GAIN times less than it is drawn, the hairs in the shared texture, see hairTexture.ts).
 *
 *   - the texture's alpha is coverage. With MSAA it goes to alpha-to-coverage as it is, with a small ordered
 *     dither between the four sample steps: three.js's own chunk sharpens it to a hard cut at the alpha test,
 *     which made every hairline and beard a saw-tooth edge. It also keeps a lock's cover right in the far mips.
 *     The Low tier has no MSAA and gets a dithered alpha test (`setHairAlphaToCoverage(false)`);
 *   - the sheet region (scalp caps, combed-back hair, beard bases) thins out hair by hair with the `fade`
 *     attribute (0 solid ... 1 bare); on cards `fade` is a random number per card for the dither;
 *   - diffuse light wraps round the head a little (light scatters in hair), and the normals are the head's own,
 *     never flipped for a card's back, so a head of cards shades as one mass;
 *   - Kajiya-Kay anisotropic highlight along the `strand` attribute (carried through the skin like the normal):
 *     a sharp pale lobe and a broad one in the hair's colour, shifted per hair, dimmed in the depth of a lock.
 *     On curls the strand's direction comes from the texture (not in the Low tier).
 */
import * as THREE from 'three';
import { hairAlphaToCoverage, onHairAlphaToCoverage } from './hairConfig';
import { HAIR_GAIN } from './cards';
import { HAIR_UV, hairTexture } from './hairTexture';
import { patchDeform } from '../deform';
import { FORM_LIGHT, GLOSS_LINE, LIT_LINE } from '../../material';

export { setHairAlphaToCoverage } from './hairConfig';

let mat: THREE.MeshStandardMaterial | null = null;
onHairAlphaToCoverage(() => {
  if (mat) {
    mat.alphaToCoverage = hairAlphaToCoverage();
    mat.needsUpdate = true;
  }
});

const VERT_PARS = /* glsl */ `
attribute vec3 strand;
attribute float fade;
varying vec3 vStrand;
varying float vFade;
`;

const FRAG_PARS = /* glsl */ `
varying vec3 vStrand;
varying float vFade;
vec3 hrT = vec3(0.0, 1.0, 0.0);
vec3 hrCol = vec3(1.0);
float hrShift = 0.0;
float hrOpen = 1.0;
float hrCurl = 0.0;
float hrAngle = 0.5;
float hrEdge = 0.0;
`;

/** The two lines of three.js's direct light the hair replaces (head.test: they must still be there). */
export const LIT = LIT_LINE;
/** The mirror-like highlight: on a card that faces away (the normals are the head's) it blew up into white sparks. */
export const GLOSS = GLOSS_LINE;

const KK = `vec3 hL = directLight.direction;
	float hNL = saturate( ( dot( geometryNormal, hL ) + 0.3 ) / 1.3 );
	if ( hrCurl > 0.0 ) {
		// The windings of a curl catch the light in turn: each strand is brightest square to it.
		float hTL = dot( normalize( hrT ), hL );
		hNL *= mix( 1.0, 0.45 + 0.75 * sqrt( saturate( 1.0 - hTL * hTL ) ), hrCurl );
	}
	vec3 irradiance = hNL * directLight.color;
	{
		// Kajiya-Kay: highlight where the half vector is perpendicular to the strand.
		vec3 hH = normalize( hL + geometryViewDir );
		vec3 hT = normalize( hrT );
		vec3 hT1 = normalize( hT + geometryNormal * ( hrShift - 0.1 ) );
		vec3 hT2 = normalize( hT + geometryNormal * ( hrShift + 0.2 ) );
		float hd1 = dot( hT1, hH );
		float hd2 = dot( hT2, hH );
		float hs1 = pow( max( 0.0, 1.0 - hd1 * hd1 ), 60.0 );
		float hs2 = pow( max( 0.0, 1.0 - hd2 * hd2 ), 12.0 );
		reflectedLight.directSpecular += directLight.color * ( vec3( 0.055 * hs1 ) + ( hrCol * 0.4 + 0.004 ) * hs2 ) * hNL * hrOpen;
		// A light behind the head shines through the outermost hairs.
		float hBack = saturate( - dot( hL, geometryViewDir ) );
		reflectedLight.directSpecular += directLight.color * ( hrCol + 0.006 ) * hBack * hBack * hBack * hrEdge;
	}`;

function patchHair(shader: THREE.WebGLProgramParametersWithUniforms) {
  // A beard follows the jaw (real/deform.ts); hair without the attribute stays put.
  shader.vertexShader = patchDeform(shader.vertexShader)
    .replace('#include <common>', '#include <common>\n' + VERT_PARS)
    .replace(
      '#include <defaultnormal_vertex>',
      `#include <defaultnormal_vertex>
      {
        vec3 objStrand = strand;
        #ifdef USE_SKINNING
          objStrand = ( skinMatrix * vec4( objStrand, 0.0 ) ).xyz;
        #endif
        vStrand = normalize( normalMatrix * objStrand );
        vFade = fade;
      }`,
    );
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\n' + FRAG_PARS)
    .replace('#include <lights_physical_pars_fragment>', THREE.ShaderChunk.lights_physical_pars_fragment.replace(LIT, KK).replace(GLOSS, ''))
    .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularF90 = 0.25;\nhrEdge = pow2( 1.0 - saturate( dot( normal, normalize( vViewPosition ) ) ) );')
    .replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('normal *= faceDirection;', ''))
    .replace('#include <aomap_fragment>', `#include <aomap_fragment>\n${FORM_LIGHT}`)
    .replace(
      '#include <map_fragment>',
      `
      #ifdef USE_MAP
      {
        vec4 hx = texture2D( map, vMapUv );
        hrOpen = hx.g * hx.g;
        hrShift = ( hx.b - 0.5 ) * 0.34;
        // A curl turns through every direction, which the texture holds in B: no clump shines as a whole.
        float hCurl = step( ${HAIR_UV.curl[0].toFixed(3)}, vMapUv.x ) * step( vMapUv.x, ${HAIR_UV.curl[1].toFixed(3)} );
        hrAngle = hx.b;
        float hTone = mix( hx.b, 0.5, hCurl );
        #ifdef ALPHA_TO_COVERAGE
          // Too far to see the windings, the light on them is their mean.
          hrCurl = hCurl * saturate( 1.6 - fwidth( vMapUv.y ) * 700.0 );
        #endif
        hrOpen *= mix( 1.0, 0.45 + 0.4 * hrCurl, hCurl );
        hrShift = mix( hrShift, 0.0, hCurl );
        // Tone (with the shadow between hairs), and a little of each hair's own colour.
        diffuseColor.rgb *= ${HAIR_GAIN.toFixed(1)} * hx.r * ( 0.8 + 0.4 * hTone );
        diffuseColor.a = hx.a;
        if ( vMapUv.x > 0.75 ) {
          // Sheet: the hairs ranked above the vertex's bareness. Far away the ranks average out in the mips, so the
          // threshold widens until a half-bare spot is half covered again.
          float hw = mix( 0.14, 0.5, saturate( fwidth( vMapUv.x ) * 128.0 - 0.25 ) );
          diffuseColor.a = smoothstep( vFade - hw, vFade + hw, hx.a + hw * ( 1.0 - 2.0 * vFade ) );
        }
      }
      #endif`,
    )
    .replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      hrT = vStrand;
      #if defined( USE_MAP ) && defined( ALPHA_TO_COVERAGE )
      {
        // The strand's direction on a curl: the texture's, carried over by the card's own u and v.
        vec3 hq0 = dFdx( -vViewPosition ), hq1 = dFdy( -vViewPosition );
        vec2 hs0 = dFdx( vMapUv ), hs1 = dFdy( vMapUv );
        if ( hrCurl > 0.0 ) {
          vec3 hN = cross( hq0, hq1 );
          vec3 hA = cross( hq1, hN ), hB = cross( hN, hq0 );
          float ha = hrAngle * PI;
          vec3 hW = ( hA * hs0.x + hB * hs1.x ) * cos( ha ) + ( hA * hs0.y + hB * hs1.y ) * sin( ha );
          float hL2 = dot( hW, hW );
          if ( hL2 > 0.0 ) hrT = hW * inversesqrt( hL2 );
          else hrCurl = 0.0;
        }
      }
      #endif
      hrCol = diffuseColor.rgb;`,
    )
    .replace(
      '#include <alphatest_fragment>',
      `{
        float hd = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) + ( vMapUv.x > 0.75 ? 0.0 : vFade ) );
        #ifdef ALPHA_TO_COVERAGE
          // Bare texels stay bare: the dither alone would leave a dust of dots round every card.
          diffuseColor.a = diffuseColor.a < 0.03 ? 0.0 : saturate( diffuseColor.a * 1.12 + ( hd - 0.5 ) * 0.25 );
          if ( diffuseColor.a < 0.1 ) discard;
        #else
          if ( diffuseColor.a < 0.3 + 0.4 * hd ) discard;
        #endif
      }`,
    );
}

/** The shared hair material (created once). */
export function hairMaterial(): THREE.MeshStandardMaterial {
  if (mat) return mat;
  mat = new THREE.MeshStandardMaterial({
    name: 'real-hair',
    vertexColors: true,
    map: hairTexture(),
    side: THREE.DoubleSide,
    alphaTest: 0.42,
    alphaToCoverage: hairAlphaToCoverage(),
    roughness: 0.85,
    metalness: 0,
    envMapIntensity: 0.55,
  });
  mat.onBeforeCompile = patchHair;
  mat.customProgramCacheKey = () => 'real-hair-v13';
  return mat;
}
