/**
 * What makes a standard material a leaf (materials.ts `leaves`; arch/vegetation/materials.ts gives its copies the wind as well):
 * - both faces take the soft normal the crown was given, so a card is lit as part of the crown and never turns black from behind;
 * - light comes through: the sun behind a leaf lights the side one sees (shadowed by the shadow map like any direct light);
 * - the outline holds at a distance: a mip averages a spray's leaves and gaps to about half, which the alpha test would cut away
 *   bit by bit, so the cut-out grows by as much with the mip level (a far crown neither thins out nor shimmers).
 */
import * as THREE from 'three';

/** three's direct diffuse with the light through the leaf added. Read at compile time: the sky's wetness rewrites the chunk. */
export const leafLightsPars = () => THREE.ShaderChunk.lights_physical_pars_fragment.replace(
  'reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseContribution ) * ( 1.0 - F );',
  `reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseContribution ) * ( 1.0 - F );
	#ifdef VEG_TRANS
		{
			// Light through the leaf: from behind the surface, and the glow when looking toward the sun.
			float vtBack = saturate( dot( - geometryNormal, directLight.direction ) );
			float vtFwd = pow( saturate( dot( - geometryViewDir, directLight.direction ) ), 3.0 );
			reflectedLight.directDiffuse += directLight.color * material.diffuseContribution * RECIPROCAL_PI * ( 0.9 * vtBack + 0.7 * vtFwd * ( 0.4 + 0.6 * vtBack ) ) * vec3( 1.0, 1.0, 0.55 );
		}
	#endif`,
);

/** three's normal_fragment_begin, where VEG_KEEPNORMAL lights a back face as the front. */
export const keepNormalBegin = () => THREE.ShaderChunk.normal_fragment_begin.replace(
  'float faceDirection = gl_FrontFacing ? 1.0 : - 1.0;',
  `#ifdef VEG_KEEPNORMAL
	float faceDirection = 1.0;
#else
	float faceDirection = gl_FrontFacing ? 1.0 : - 1.0;
#endif`,
);

export const LEAF_MAP_FRAG = /* glsl */ `
#ifdef USE_MAP
{
  // A mip sharper than usual: single leaves stay leaves out to thirty metres, where a whole spray would run into one blot.
  vec4 sampledDiffuseColor = texture2D( map, vMapUv, - 1.0 );
  diffuseColor *= sampledDiffuseColor;
  vec2 lfX = dFdx( vMapUv ) * 1024.0, lfY = dFdy( vMapUv ) * 1024.0;
  float lfLod = 0.5 * log2( max( max( dot( lfX, lfX ), dot( lfY, lfY ) ), 1.0 ) );
  diffuseColor.a *= 1.0 + clamp( 0.12 * ( lfLod - 2.7 ), 0.0, 0.5 );
}
#endif`;

export const LEAF_DEFINES = { VEG_KEEPNORMAL: '', VEG_TRANS: '' };

/** The fragment side of a leaf material; call from onBeforeCompile. */
export function leafFragment(src: string): string {
  return src
    .replace('#include <lights_physical_pars_fragment>', leafLightsPars())
    .replace('#include <normal_fragment_begin>', keepNormalBegin())
    // (Half the leaves one sees look away from the eye: at that angle a smooth face would mirror the sky, and they went grey.)
    .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularF90 = 0.15;')
    .replace('#include <map_fragment>', LEAF_MAP_FRAG);
}

/** Still greenery (static batches: no vertex colours): the shade of its corners is in the length of their normals (LeafBuilder.buildStill). */
export const stillLeafVertex = (src: string) => src
  .replace('#include <common>', '#include <common>\nvarying float vLfShade;')
  .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLfShade = length( normal );');
export const stillLeafFragment = (src: string) => leafFragment(src)
  .replace('#include <common>', '#include <common>\nvarying float vLfShade;')
  .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= clamp( vLfShade, 0.25, 1.0 ) * 1.25;');
