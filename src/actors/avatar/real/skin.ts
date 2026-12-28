/**
 * Materials of the realistic bodies: skin and eyes.
 *
 * Skin is a MeshStandardMaterial (baked tangent-space normal map and AO map per LOD) patched in
 * onBeforeCompile with:
 *   - light that scatters past the terminator, the red of it furthest (skinScatter), and the baked relief's own shadows;
 *   - a procedural pore / micro-variation detail normal from the bind-pose position (fades out with
 *     distance through screen-space derivatives, so it never shimmers);
 *   - soft large-scale blotches and a warm shift in the creases (where the AO map is dark).
 * Specular anti-aliasing comes from three's own geometry-roughness term.
 *
 * One material per (sex, LOD, skin colour); the programs are shared (customProgramCacheKey).
 */
import * as THREE from 'three';
import { srgb } from '../build/common';
import { PAINT_BUMP, PAINT_COLOR, PAINT_PARS, PAINT_SPEC, PAINT_THIN } from './head/paintShader';
import { faceRest, LID_GLSL, LID_MEET, type EyeOpening } from './head/faceFit';
import { AO_MARK } from '../../../gfx/post/ao';
import { MARK_MAX } from './bodyFit';
import { hairAlphaToCoverage, onHairAlphaToCoverage } from './head/hairConfig';
import { PARAM_SLOT, patchDeform } from './deform';
import { FORM_LIGHT, GLOSS_LINE, LIT_LINE, LIT_SOFT } from '../material';

const SKIN_PARS = /* glsl */ `
varying vec3 vRest;
varying vec3 vRestN;
vec3 skSmooth;         // the normal without the pores and the baked relief: what blood-red light, which travels furthest, sees
float skOcc = 1.0;     // the baked occlusion here
float skScatter = 1.0; // how far light travels under this skin (an ear, a nose: far)
float sk_hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float sk_noise(vec3 x) {
  vec3 i = floor(x), f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(sk_hash(i), sk_hash(i + vec3(1,0,0)), f.x), mix(sk_hash(i + vec3(0,1,0)), sk_hash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(sk_hash(i + vec3(0,0,1)), sk_hash(i + vec3(1,0,1)), f.x), mix(sk_hash(i + vec3(0,1,1)), sk_hash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
// Pore-scale height field: cellular dimples over fine noise.
float sk_pores(vec3 p) {
  float a = sk_noise(p * 900.0);
  float b = sk_noise(p * 2300.0);
  float c = sk_noise(p * 260.0);
  return 0.5 * smoothstep(0.55, 0.9, a) + 0.3 * b + 0.4 * c;
}
`;

/** Painted-face data (head/paint.ts builds it; every value is in the reference head's frame, see paintShader.ts). */
export interface SkinPaint {
  /** Identifies the material variant (same key, same look). */
  key: string;
  headJ: THREE.Vector3;
  headK: number;
  eye: THREE.Vector3;
  /** mouth y, nose-tip y, nose-tip z, mouth half width */
  face: THREE.Vector4;
  /** chin y, head height, axis z, brow y */
  head: THREE.Vector4;
  /** ear x min, y bottom, y top, z max */
  ear: THREE.Vector4;
  brow: THREE.Color;
  lip: THREE.Color;
  /** beard colour and stubble amount */
  stub: THREE.Vector4;
  /** hairline fractions: front, temple, side, nape */
  hairline: THREE.Vector4;
  hairRoots: THREE.Color;
  /** beard (0 none, 1 stubble, 2 short, 3 full), blush, age, scalp on */
  misc: THREE.Vector4;
  /** sex (0 male, 1 female), brow thickness, seed, how dark the skin is (0..1) */
  look: THREE.Vector4;
  /** The eye's opening at rest (head/faceFit.ts): corners' azimuth and elevation, and the edges' heights. */
  lids: THREE.Vector4;
  lidH: THREE.Vector2;
}

/** The vertex's place on the template's own head (RealBody `facePositions`); without the attribute, from the pose. */
const FACE_VERT_PARS = /* glsl */ `
attribute vec4 aFace;
uniform vec3 uHeadJ;
uniform float uHeadK;
varying vec3 vFaceQ;
varying float vMark;
`;
const FACE_VERT = /* glsl */ `
vFaceQ = aFace.w > 0.5 ? ( position - uHeadJ ) / uHeadK : aFace.xyz;
vMark = aFace.w > 0.5 ? 0.0 : aFace.w / ${MARK_MAX};
`;

/**
 * The sun's shadow map has texels of centimetres: a nose or a brow in it falls on the cheek as a hard-edged
 * patch. Skin looks for its shadow this far (m) toward the sun, so features shade by their normals and
 * only what stands farther off (a hood, an arm, a wall) casts on it. A step along the map's depth.
 */
const SELF_SHADOW_M = 0.05;
const SELF_SHADOW = /* glsl */ `
#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
  #pragma unroll_loop_start
  for ( int i = 0; i < NUM_DIR_LIGHT_SHADOWS; i ++ ) {
    {
      mat4 sm = directionalShadowMatrix[ i ];
      vec3 along = vec3( sm[0].z, sm[1].z, sm[2].z );
      #ifdef USE_REVERSED_DEPTH_BUFFER
        vDirectionalShadowCoord[ i ].z += ${SELF_SHADOW_M} * length( along );
      #else
        vDirectionalShadowCoord[ i ].z -= ${SELF_SHADOW_M} * length( along );
      #endif
    }
  }
  #pragma unroll_loop_end
#endif
`;

/**
 * Ambient occlusion on skin: light that enters a crease bounces about in it and comes out redder, so an ear or
 * an armpit is a warm shade, never a black hole (three's linear term went below zero at our intensity).
 * The multi-bounce fit of Jimenez et al. 2016, per colour.
 */
const skinAo = (paint: boolean) => /* glsl */ `
#ifdef USE_AOMAP
	float ambientOcclusion = saturate( ( texture2D( aoMap, vAoMapUv ).r - 1.0 ) * aoMapIntensity + 1.0 );
	${paint ? 'ambientOcclusion = mix( ambientOcclusion, max( ambientOcclusion, 0.8 ), skLid );' : ''}
	{
		vec3 rho = min( material.diffuseColor * 1.6, vec3( 0.95 ) );
		vec3 ka = 2.0404 * rho - 0.3324;
		vec3 kb = - 4.7951 * rho + 0.6417;
		vec3 kc = 2.7552 * rho + 0.6903;
		float x = mix( 0.16, 1.0, ambientOcclusion );
		reflectedLight.indirectDiffuse *= max( vec3( x ), ( ( x * ka + kb ) * x + kc ) * x );
	}
	${FORM_LIGHT}
	#if defined( USE_ENVMAP ) && defined( STANDARD )
		reflectedLight.indirectSpecular *= computeSpecularOcclusion( saturate( dot( geometryNormal, geometryViewDir ) ), ambientOcclusion, material.roughness );
	#endif
#endif
`;

/**
 * Skin and eyes carry their own occlusion (the baked map, the lids' shadow): like avatarMaterial they write
 * alpha 0 while the post chain renders the scene, so the screen-space AO leaves them alone (gfx/post/ao.ts).
 * It blackened the ears and the eyes a second time.
 */
function markForAo(shader: THREE.WebGLProgramParametersWithUniforms) {
  shader.uniforms.avMark = AO_MARK;
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nuniform float avMark;')
    .replace('#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor.a *= 1.0 - avMark;');
}

/** The line of three.js's direct light that skin replaces (skin.test: it must still be there). */
export const SKIN_LAMBERT = 'reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseContribution ) * ( 1.0 - F );';
/**
 * A lamp behind somebody made their outline ten times brighter than their lit side (the microfacet model runs away where
 * both the light and the eye graze the surface), and each pixel of it shone through the antialiasing as a jagged orange
 * edge. A face has a rim, not a wire: the gloss has a ceiling.
 */
const SKIN_GLOSS_SOFT = 'reflectedLight.directSpecular += irradiance * min( specularBRDF, vec3( 0.28 ) );';
/**
 * Light in skin. It enters, goes red on the way and comes out a few millimetres on: past the terminator the red reaches
 * furthest, then the green, and red light sees the soft form of the face where blue sees every bump. A smooth maximum
 * per colour instead of max(0, cos). What the relief hides from a light that comes in low (the socket under the brow, the
 * side of the nose, the corner of the mouth) goes dark by the baked occlusion, to blood, not to soot.
 */
const skinScatter = (paint: boolean) => /* glsl */ `{
		float skRaw = dot( geometryNormal, directLight.direction );
		float skSoft = dot( skSmooth, directLight.direction );
		vec3 skNL = mix( vec3( skRaw ), vec3( skSoft ), vec3( 0.7, 0.35, 0.15 ) );
		vec3 skW = vec3( 0.28, 0.15, 0.1 ) * skScatter;
		vec3 skLit = 0.5 * ( skNL + sqrt( skNL * skNL + skW * skW ) ) * saturate( 1.0 + skNL );
		float skSeen = saturate( abs( skRaw ) + 2.0 * skOcc * skOcc - 1.0 );
		skLit *= mix( vec3( 0.4, 0.2, 0.15 ), vec3( 1.0 ), skSeen );
		reflectedLight.directDiffuse += skLit * blEdge * directLight.color * BRDF_Lambert( material.diffuseContribution );
		${paint ? PAINT_THIN : ''}
	}`;

function patchSkin(shader: THREE.WebGLProgramParametersWithUniforms, paint?: SkinPaint) {
  if (paint) {
    const u = shader.uniforms;
    u.uHeadJ = { value: paint.headJ };
    u.uHeadK = { value: paint.headK };
    u.uEye = { value: paint.eye };
    u.uFace = { value: paint.face };
    u.uHead = { value: paint.head };
    u.uEar = { value: paint.ear };
    u.uBrowC = { value: paint.brow };
    u.uLipC = { value: paint.lip };
    u.uStubC = { value: paint.stub };
    u.uHl = { value: paint.hairline };
    u.uHlC = { value: paint.hairRoots };
    u.uMisc = { value: paint.misc };
    u.uLook = { value: paint.look };
    u.uLids = { value: paint.lids };
    u.uLidH = { value: paint.lidH };
  }
  // The jaw and the fingers bend in the vertex shader (real/deform.ts); the paint keeps to the rest pose.
  shader.vertexShader = patchDeform(shader.vertexShader)
    .replace('#include <common>', '#include <common>\nvarying vec3 vRest;\nvarying vec3 vRestN;' + (paint ? FACE_VERT_PARS : ''))
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = position;\nvRestN = normal;' + (paint ? FACE_VERT : ''))
    .replace('#include <shadowmap_vertex>', '#include <shadowmap_vertex>' + SELF_SHADOW);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\n' + SKIN_PARS + (paint ? PAINT_PARS : ''))
    .replace(
      '#include <lights_physical_pars_fragment>',
      THREE.ShaderChunk.lights_physical_pars_fragment.replace(LIT_LINE, LIT_SOFT).replace(GLOSS_LINE, SKIN_GLOSS_SOFT).replace(SKIN_LAMBERT, skinScatter(!!paint)),
    )
    .replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      {
        // Large blotches (freckling, redness) and a warm shift where the body creases (AO).
        float bl = sk_noise(vRest * 9.0) * 0.6 + sk_noise(vRest * 31.0) * 0.4;
        diffuseColor.rgb *= 0.93 + 0.14 * bl;
        #ifdef USE_AOMAP
          float skAo = texture2D( aoMap, vAoMapUv ).r;
          skOcc = skAo;
          diffuseColor.rgb *= mix(vec3(0.84, 0.64, 0.58), vec3(1.0), smoothstep(0.2, 0.9, skAo));
        #endif
        ${paint ? `// Elbows, knees, knuckles, soles: more blood, less of the skin's own yellow (bodyFit.ts).
        diffuseColor.rgb *= mix(vec3(1.0), vec3(1.0, 0.82, 0.77), max(-vMark, 0.0) * (0.75 + 0.5 * bl));` : ''}
      }
      ${paint ? PAINT_COLOR : ''}`,
    )
    .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularColor *= 0.8;\nmaterial.specularF90 = 0.6;\n' + (paint ? PAINT_SPEC : ''))
    .replace('#include <aomap_fragment>', skinAo(!!paint))
    .replace(
      '#include <normal_fragment_maps>',
      `#include <normal_fragment_maps>
      ${paint ? '// Where the baked relief is wrong, the mesh alone (bodyFit.ts).\n      normal = normalize( mix( normal, nonPerturbedNormal, clamp( vMark * 1.1, 0.0, 1.0 ) ) );' : ''}
      skSmooth = normalize( nonPerturbedNormal );
      {
        // Detail normal: pores and micro-bumps, triplanar-free (the rest-pose position is smooth).
        vec3 q = vRest;
        float h = sk_pores(q);
        float fade = 1.0 - smoothstep(0.35, 1.1, length(vec2(dFdx(h), dFdy(h))) * 40.0 + length(fwidth(q)) * 700.0);
        vec3 dpdx = dFdx( - vViewPosition );
        vec3 dpdy = dFdy( - vViewPosition );
        float dHx = dFdx( h );
        float dHy = dFdy( h );
        vec3 r1 = cross( dpdy, normal );
        vec3 r2 = cross( normal, dpdx );
        float det = dot( dpdx, r1 );
        vec3 grad = sign( det ) * ( dHx * r1 + dHy * r2 );
        normal = normalize( abs( det ) * normal - 0.0018 * fade * grad );
        roughnessFactor = clamp( roughnessFactor + (h - 0.5) * 0.12 * fade${paint ? ' + skRough' : ''}, 0.3, 1.0 );
      }
      ${paint ? PAINT_BUMP : ''}`,
    );
}

const skinCache = new Map<string, THREE.MeshStandardMaterial>();
const painted: string[] = [];
/** Pores, mottle and moles (`SK_FINE`, paintShader.ts) are left out where the hair does without MSAA: the Low tier. */
const setFine = (m: THREE.MeshStandardMaterial) => {
  const { SK_FINE: _, ...rest } = m.defines ?? {};
  m.defines = hairAlphaToCoverage() ? { ...rest, SK_FINE: '' } : rest;
  m.needsUpdate = true;
};
onHairAlphaToCoverage(() => {
  for (const [k, m] of skinCache) if (painted.includes(k)) setFine(m);
});
const PAINTED_MAX = 96;

export interface SkinMaps {
  normal: THREE.Texture;
  ao: THREE.Texture;
}

/**
 * Skin material for one LOD of a body (shared by everyone with that skin colour). With a `paint` (the
 * painted face of one appearance, see head/paint.ts) the material is that appearance's own variant; the
 * shader program is shared, only the uniforms differ.
 */
export function skinMaterial(key: string, color: string, maps: SkinMaps, paint?: SkinPaint): THREE.MeshStandardMaterial {
  const k = `${key}|${color}${paint ? '|' + paint.key : ''}`;
  let m = skinCache.get(k);
  if (!m) {
    m = new THREE.MeshStandardMaterial({
      color: srgb(color).clone(),
      roughness: 0.54,
      metalness: 0,
      normalMap: maps.normal,
      normalScale: new THREE.Vector2(1, 1),
      aoMap: maps.ao,
      aoMapIntensity: 1.35,
    });
    m.name = `skin:${k}`;
    m.onBeforeCompile = (s) => {
      patchSkin(s, paint);
      markForAo(s);
    };
    m.customProgramCacheKey = () => (paint ? 'real-skin-v9-paint' : 'real-skin-v9');
    skinCache.set(k, m);
    if (paint) {
      setFine(m);
      // Painted variants are per appearance: keep the newest PAINTED_MAX (a disposed one that is still on screen just re-uploads).
      painted.push(k);
      while (painted.length > PAINTED_MAX) {
        const old = painted.shift()!;
        skinCache.get(old)?.dispose();
        skinCache.delete(old);
      }
    }
  }
  return m;
}

// ---------------------------------------------------------------- eyes
//
// The eyeball (a sphere in the socket, see RealBody) is painted from `eyeLocal`, the direction from the
// eye's centre (pupil axis +z, in the head's bind frame). On top of sclera, iris and pupil:
//   - the lids: the opening measured on the face (head/faceRig.ts) is a table of the upper and lower lid
//     edges' elevations across the eye; above the upper edge / below the lower the ball is painted as lid
//     skin, so a blink (the avatar's parameter slot, real/deform.ts) lowers the upper edge over the ball
//     to meet the lower one, which rises a little;
//   - lid shadow: the upper lid and the lashes shade the top of the eyeball, the corners are darker;
//   - lashes: a dark fringe along the upper lid's edge, a fainter one along the lower;
//   - gaze: the iris and pupil turn by the gaze angles (the lids stay with the head, the upper one
//     follows the eyes a little when they look down);
//   - wet: a clear coat (the tear film) over a rougher sclera, a catchlight from the sky, a wet line on
//     the lower lid's edge. The lid skin is matte.

const EYE_VERT_PARS = /* glsl */ `
attribute vec3 eyeLocal;
varying vec3 vEyeLocal;
varying vec3 vEyePrm;
varying float vEyeSide;
`;
const EYE_VERT = /* glsl */ `
vEyeLocal = eyeLocal;
vEyeSide = position.x > 0.0 ? 1.0 : -1.0;
#ifdef USE_SKINNING
  {
    mat4 prm = getBoneMatrix( ${PARAM_SLOT}.0 );
    vEyePrm = vec3( vEyeSide > 0.0 ? prm[0].y : prm[0].z, prm[0].w, prm[1].x );
  }
#else
  vEyePrm = vec3( 0.0 );
#endif
`;
const EYE_FRAG_PARS = /* glsl */ `
uniform vec3 uIris;
uniform vec3 uLidSkin;
uniform vec4 uLids;
uniform vec2 uLidH;
varying vec3 vEyeLocal;
varying vec3 vEyePrm;
varying float vEyeSide;
float eyLid = 0.0;
float ey_hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float ey_noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(ey_hash(i), ey_hash(i + vec2(1,0)), f.x), mix(ey_hash(i + vec2(0,1)), ey_hash(i + vec2(1,1)), f.x), f.y); }
${LID_GLSL}
`;

const EYE_COLOR = /* glsl */ `
{
  vec3 e = normalize(vEyeLocal);
  float blink = vEyePrm.x;
  // Lids, in the head's frame.
  float az = atan(e.x * vEyeSide, e.z);
  float el = asin(clamp(e.y, -1.0, 1.0));
  // The lids proper are the face's own (real/deform.ts turns them): this backs up their coarse edge.
  float up = lid_edge(uLids, uLidH, az, true) + min(vEyePrm.z, 0.0) * 0.45 + 0.02;
  float lo = lid_edge(uLids, uLidH, az, false) - 0.03;
  float meet = mix(lo, up, ${LID_MEET});
  float upB = mix(up, meet, blink);
  float loB = mix(lo, meet, blink);
  float aa = max(fwidth(el), 0.004) * 1.2;
  float lidU = smoothstep(upB - aa, upB + aa, el);
  float lidL = smoothstep(loB + aa, loB - aa, el);
  eyLid = max(lidU, lidL);
  // The eyeball, turned by the gaze (yaw about y, then pitch).
  float cy = cos(vEyePrm.y), sy = sin(vEyePrm.y);
  vec3 a = vec3(e.x * cy - e.z * sy, e.y, e.x * sy + e.z * cy);
  float cp = cos(vEyePrm.z), sp = sin(vEyePrm.z);
  vec3 g = vec3(a.x, a.y * cp - a.z * sp, a.y * sp + a.z * cp);
  float d = length(g.xy);             // sine of the angle from the pupil axis (+z)
  float front = step(0.0, g.z);
  float ang = atan(g.y, g.x);
  float streak = ey_noise(vec2(ang * 7.0, d * 9.0)) * 0.6 + ey_noise(vec2(ang * 19.0, d * 3.0)) * 0.4;
  vec3 sclera = vec3(0.67, 0.62, 0.565) * (0.9 + 0.1 * ey_noise(e.xy * 14.0));
  sclera = mix(sclera, vec3(0.78, 0.45, 0.4), 0.2 * smoothstep(0.55, 1.0, d) * ey_noise(e.xy * 30.0));
  vec3 iris = uIris * (0.55 + 0.9 * streak);
  iris = mix(iris, uIris * 1.5 + vec3(0.12, 0.08, 0.0), smoothstep(0.34, 0.2, d) * 0.6);
  float limbal = smoothstep(0.36, 0.47, d);
  iris *= 1.0 - 0.7 * limbal;
  float irisMask = (1.0 - smoothstep(0.455, 0.485, d)) * front;
  float pupil = (1.0 - smoothstep(0.15, 0.185, d)) * front;
  vec3 c = mix(sclera, iris, irisMask);
  c = mix(c, vec3(0.01), pupil);
  // Shadow of the upper lid and lashes over the top of the ball, the corners, the lower lid's rim.
  float under = smoothstep(upB - 0.3, upB, el);
  c *= 1.0 - 0.62 * under * under - 0.2 * smoothstep(0.12, 0.0, el - loB);
  float corner = smoothstep(0.55, 1.05, abs(az));
  c = mix(c, c * vec3(0.85, 0.55, 0.52), corner * 0.7);

  // Lid skin, with the lashes along its edge (denser at the outer end) and a faint lower fringe.
  vec3 skin = uLidSkin;
  skin *= 0.82 + 0.18 * smoothstep(upB + 0.02, upB + 0.25, el);
  float outer = smoothstep(-0.3, 0.6, az);
  float comb = 0.6 + 0.4 * ey_noise(vec2(az * 140.0, 1.0));
  float lash = smoothstep(upB + 0.07 + 0.04 * outer, upB, el) * lidU * comb;
  skin = mix(skin, vec3(0.035, 0.025, 0.02), clamp(lash * 1.1, 0.0, 0.92));
  float lashL = smoothstep(loB - 0.04, loB, el) * lidL * (0.6 + 0.4 * ey_noise(vec2(az * 120.0, 3.0)));
  skin = mix(skin, skin * 0.45, lashL);
  c = mix(c, skin, eyLid);
  // The flesh in the corners, past where the lids meet: pink and wet inside, a warm shade outside.
  float past = max(smoothstep(uLids.x + 0.26, uLids.x + 0.1, az), smoothstep(uLids.y - 0.12, uLids.y, az));
  c = mix(c, uLidSkin * vec3(1.0, 0.52, 0.46) * mix(1.0, 0.7, step(0.0, az)), past);
  // The lashes' own shadow just under the upper edge (on the ball).
  c *= 1.0 - 0.5 * smoothstep(upB - 0.06, upB, el) * (1.0 - eyLid);
  diffuseColor.rgb = c;
}
`;

function patchEye(shader: THREE.WebGLProgramParametersWithUniforms, look: { iris: THREE.Color; skin: THREE.Color; lids: EyeOpening }) {
  shader.uniforms.uIris = { value: look.iris };
  shader.uniforms.uLidSkin = { value: look.skin };
  shader.uniforms.uLids = { value: new THREE.Vector4(look.lids.azIn, look.lids.azOut, look.lids.elIn, look.lids.elOut) };
  shader.uniforms.uLidH = { value: new THREE.Vector2(look.lids.up, look.lids.lo) };
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\n' + EYE_VERT_PARS)
    .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + EYE_VERT);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\n' + EYE_FRAG_PARS)
    .replace('#include <color_fragment>', '#include <color_fragment>\n' + EYE_COLOR)
    // The ball is wet (smooth under the clear coat, sclera a little rough); the lid skin is matte and dry.
    .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.62, eyLid);')
    .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.clearcoat *= 1.0 - eyLid;')
    .replace(
      '#include <opaque_fragment>',
      `{
        // Catchlight: the bright sky reflected in the tear film (a soft window above and in front).
        vec3 rv = reflect( - normalize( vViewPosition ), normalize( normal ) );
        vec3 sky = normalize( vec3( -0.22, 0.38, 0.9 ) );
        float cl = pow( max( dot( rv, sky ), 0.0 ), 110.0 );
        outgoingLight += vec3( 0.9, 0.92, 1.0 ) * cl * 0.8 * ( 1.0 - eyLid );
      }
      #include <opaque_fragment>`,
    );
}

const eyeCache = new Map<string, THREE.MeshPhysicalMaterial>();

/**
 * Eye material for an iris colour (sRGB hex), the skin of the lids (sRGB hex) and the face's opening
 * (one per body template). One instance per (iris, skin, template); all share one program.
 */
export function eyeMaterial(iris: string, skin = '#c89a78', lids: EyeOpening = faceRest('male').eye, key = 'default'): THREE.MeshPhysicalMaterial {
  const k = `${iris}|${skin}|${key}`;
  let m = eyeCache.get(k);
  if (!m) {
    // The lids in the socket are in the face's shade (the skin material darkens them with its AO map).
    const look = { iris: srgb(iris).clone(), skin: srgb(skin).clone().multiplyScalar(0.62), lids };
    m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.32, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.04 });
    m.onBeforeCompile = (s) => {
      patchEye(s, look);
      markForAo(s);
    };
    m.customProgramCacheKey = () => 'real-eye-v5';
    m.name = `eye:${k}`;
    eyeCache.set(k, m);
  }
  return m;
}

/** Iris colours seen in AD 113 Rome, most common first. */
export const IRIS_COLORS = ['#3b2412', '#4a2f17', '#5a3a1c', '#6b5a2c', '#3f5a3a', '#5d7080'] as const;
