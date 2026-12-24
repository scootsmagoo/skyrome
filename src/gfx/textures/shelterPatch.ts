/**
 * Shelter: the length of a vertex normal says how much of the open air the surface sees (1 = all;
 * world/landmarks/shelter.ts bakes it). The fill light is dimmed by it and warmed a little, as what reaches
 * the back of a portico has come off sunlit stone. Direct sun is left to the shadow map.
 *
 * On the city's street paving (SK_EDGE) the same length says how much earth lies on it instead
 * (arch/fabric/streets.ts EARTH_K): streets stand in the open.
 */

/** The least a surface gets: normals are stored as bytes, and shorter ones would shade in steps. */
export const SHELTER_MIN = 0.3;

export const SHELTER_PARS = /* glsl */ `
varying float vSkShelter;
#ifdef SK_EDGE
varying float vSkEarth;
#endif
`;

/** In the vertex shader, on the attribute itself (instance and batch matrices come later). A missing or odd normal is open air. */
export const SHELTER_VERTEX = /* glsl */ `
{
  float skNl = length( normal );
  vSkShelter = skNl < 0.2 ? 1.0 : min( skNl * 1.01, 1.0 );
  #ifdef SK_EDGE
    vSkEarth = ( 1.0 - vSkShelter ) / 0.6;
    vSkShelter = 1.0;
  #endif
}
`;

/** Before lights_fragment_end. */
export const SHELTER_FILL = /* glsl */ `
{
  // (clamped: at a sliver's edge the varying is extrapolated, below zero even: white sparks)
  vec3 skSh = pow( vec3( clamp( vSkShelter, 0.25, 1.0 ) ), vec3( 0.92, 1.0, 1.1 ) );
  #if defined( RE_IndirectDiffuse )
    irradiance *= skSh;
    iblIrradiance *= skSh;
  #endif
  #if defined( RE_IndirectSpecular )
    #ifdef SK_METAL
      // All a metal shows is its reflection: a bronze door under a portico must not mirror the low sun of the environment map.
      radiance *= skSh * skSh;
    #else
      radiance *= skSh;
    #endif
  #endif
}
`;
