/** GLSL for the post-processing pipeline (see PostFX.ts). */

export const POST_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

/**
 * Bloom downsample: Jimenez's 13-tap filter (CoD: Advanced Warfare). The first pass also applies
 * exposure, a soft threshold and Karis averaging so a lone bright pixel (the sun) can't flicker.
 */
export const DOWNSAMPLE_FRAG = /* glsl */ `
uniform sampler2D tSrc;
uniform vec2 uTexel;        // 1 / source size
uniform float uPrefilter;   // 1 on the first pass
uniform float uThreshold;
uniform float uKnee;
uniform float uExposure;
varying vec2 vUv;
float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
vec3 prefilter(vec3 c) {
  c = any(isnan(c)) || any(isinf(c)) ? vec3(4000.0) : min(c * uExposure, vec3(4000.0));
  float br = max(c.r, max(c.g, c.b));
  float rq = clamp(br - uThreshold + uKnee, 0.0, 2.0 * uKnee);
  rq = rq * rq / (4.0 * uKnee + 1e-4);
  float w = max(rq, br - uThreshold) / max(br, 1e-4);
  return c * w;
}
vec3 karis(vec3 a, vec3 b, vec3 c, vec3 d) {
  float wa = 1.0 / (1.0 + luma(a)), wb = 1.0 / (1.0 + luma(b)), wc = 1.0 / (1.0 + luma(c)), wd = 1.0 / (1.0 + luma(d));
  return (a * wa + b * wb + c * wc + d * wd) / (wa + wb + wc + wd);
}
void main() {
  vec2 t = uTexel;
  vec3 a = texture2D(tSrc, vUv + t * vec2(-2.0, 2.0)).rgb;
  vec3 b = texture2D(tSrc, vUv + t * vec2(0.0, 2.0)).rgb;
  vec3 c = texture2D(tSrc, vUv + t * vec2(2.0, 2.0)).rgb;
  vec3 d = texture2D(tSrc, vUv + t * vec2(-2.0, 0.0)).rgb;
  vec3 e = texture2D(tSrc, vUv).rgb;
  vec3 f = texture2D(tSrc, vUv + t * vec2(2.0, 0.0)).rgb;
  vec3 g = texture2D(tSrc, vUv + t * vec2(-2.0, -2.0)).rgb;
  vec3 h = texture2D(tSrc, vUv + t * vec2(0.0, -2.0)).rgb;
  vec3 i = texture2D(tSrc, vUv + t * vec2(2.0, -2.0)).rgb;
  vec3 j = texture2D(tSrc, vUv + t * vec2(-1.0, 1.0)).rgb;
  vec3 k = texture2D(tSrc, vUv + t * vec2(1.0, 1.0)).rgb;
  vec3 l = texture2D(tSrc, vUv + t * vec2(-1.0, -1.0)).rgb;
  vec3 m = texture2D(tSrc, vUv + t * vec2(1.0, -1.0)).rgb;
  vec3 o;
  if (uPrefilter > 0.5) {
    a = prefilter(a); b = prefilter(b); c = prefilter(c); d = prefilter(d); e = prefilter(e); f = prefilter(f);
    g = prefilter(g); h = prefilter(h); i = prefilter(i); j = prefilter(j); k = prefilter(k); l = prefilter(l); m = prefilter(m);
    o = karis(j, k, l, m) * 0.5 + karis(a, b, d, e) * 0.125 + karis(b, c, e, f) * 0.125 + karis(d, e, g, h) * 0.125 + karis(e, f, h, i) * 0.125;
  } else {
    o = (j + k + l + m) * 0.125 + (a + c + g + i) * 0.03125 + (b + d + f + h) * 0.0625 + e * 0.125;
  }
  gl_FragColor = vec4(o, 1.0);
}
`;

/** Bloom upsample: 9-tap tent, added onto the next larger mip (additive blending). */
export const UPSAMPLE_FRAG = /* glsl */ `
uniform sampler2D tSrc;
uniform vec2 uTexel;
uniform float uRadius;
uniform float uWeight;
varying vec2 vUv;
void main() {
  vec2 t = uTexel * uRadius;
  vec3 s = texture2D(tSrc, vUv + t * vec2(-1.0, 1.0)).rgb;
  s += texture2D(tSrc, vUv + t * vec2(0.0, 1.0)).rgb * 2.0;
  s += texture2D(tSrc, vUv + t * vec2(1.0, 1.0)).rgb;
  s += texture2D(tSrc, vUv + t * vec2(-1.0, 0.0)).rgb * 2.0;
  s += texture2D(tSrc, vUv).rgb * 4.0;
  s += texture2D(tSrc, vUv + t * vec2(1.0, 0.0)).rgb * 2.0;
  s += texture2D(tSrc, vUv + t * vec2(-1.0, -1.0)).rgb;
  s += texture2D(tSrc, vUv + t * vec2(0.0, -1.0)).rgb * 2.0;
  s += texture2D(tSrc, vUv + t * vec2(1.0, -1.0)).rgb;
  gl_FragColor = vec4(s * (uWeight / 16.0), 1.0);
}
`;

/**
 * Eye adaptation, in two small passes. The first boils the scene down to METER_W x METER_H cells of log2 brightness; the
 * second averages them (the ground and the walls ahead count for more than the sky) into ONE texel that remembers the
 * last frame's and eases toward the new value. A step from the sunlit Forum into a lane opens the eye by up to a stop or
 * so; by night the range is small, so night stays night. The result is a multiplier on the sky's own exposure.
 */
export const METER_W = 24;
export const METER_H = 14;
export const METER_CELL_FRAG = /* glsl */ `
uniform sampler2D tColor;
uniform float uExposure;
varying vec2 vUv;
void main() {
  vec2 cell = 1.0 / vec2(${METER_W}.0, ${METER_H}.0);
  float s = 0.0;
  for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++) {
    vec3 c = texture2D(tColor, vUv + (vec2(float(x), float(y)) - 1.5) * 0.25 * cell).rgb * uExposure;
    float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
    s += l > 0.0 && l < 60000.0 ? log2(clamp(l, 0.002, 4.0)) : -3.0;   // a NaN or an infinity counts as mid grey
  }
  gl_FragColor = vec4(s / 16.0, 0.0, 0.0, 1.0);
}
`;
export const METER_FRAG = /* glsl */ `
uniform sampler2D tCells;
uniform sampler2D tLast;
uniform float uTarget;    // log2 brightness the eye is content with
uniform vec2 uRange;      // stops: darkest, brightest correction
uniform float uDt;        // seconds since the last frame; < 0: start afresh
void main() {
  float sum = 0.0, w = 0.0;
  for (int y = 0; y < ${METER_H}; y++) for (int x = 0; x < ${METER_W}; x++) {
    vec2 p = (vec2(float(x), float(y)) + 0.5) / vec2(${METER_W}.0, ${METER_H}.0);
    float k = (1.0 - 0.75 * smoothstep(0.45, 0.8, p.y)) * (1.0 - 0.5 * smoothstep(0.2, 0.5, abs(p.x - 0.5)));
    sum += texture2D(tCells, p).r * k;
    w += k;
  }
  float want = clamp((uTarget - sum / w) * 0.62, uRange.x, uRange.y);
  float last = texture2D(tLast, vec2(0.5)).r;
  if (uDt < 0.0 || !(last > -8.0 && last < 8.0)) last = want;
  // Into the light quickly, into the dark more slowly, as an eye does.
  float ev = last + (want - last) * (1.0 - exp(-max(uDt, 0.0) * (want < last ? 3.5 : 2.0)));
  gl_FragColor = vec4(ev, 0.0, 0.0, 1.0);
}
`;
/** The composite's vertex shader: the triangle, and the adaptation as a multiplier. */
export const COMPOSITE_VERT = /* glsl */ `
uniform sampler2D tAdapt;
varying vec2 vUv;
flat varying float vAdapt;
void main() {
  vUv = uv;
  vAdapt = exp2(texture2D(tAdapt, vec2(0.5)).r);
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

/**
 * Final composite: scene + bloom → exposure + tone mapping → vignette → sRGB → the grade, a 3D
 * LUT built in code (saturation, split toning: warm highlights, cool shadows, contrast) → dither.
 * TONEMAP: 0 ACES, 1 AgX, 2 Neutral. With FXAA after it, alpha carries luma (uLumaOut); on the screen alpha is 1.
 */
export const COMPOSITE_FRAG = /* glsl */ `
uniform sampler2D tColor;
uniform sampler2D tBloom;
uniform sampler2D tAo;
uniform float uLumaOut;     // 1: alpha carries luma for FXAA; 0: straight to the screen, alpha 1
uniform float uAoOn;
uniform float uContact;     // strength of the contact shadows (green channel of tAo)
uniform sampler2D tShafts;
uniform float uShafts;
uniform float uBloom;
uniform float uBloomOn;
uniform float uVignette;
uniform float uAspect;
uniform float uSaturation;   // the weather's (rain is greyer); the grade proper is in the LUT
uniform highp sampler3D tLut;
uniform float uTime;
varying vec2 vUv;
flat varying float vAdapt;  // the eye's adaptation (METER_FRAG), read once per corner
#include <tonemapping_pars_fragment>
float hash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
// A half-float overflow (the sun disc times a hot exposure) or a NaN from a shader upstream must
// not reach the tone mapper: ACES(inf) is NaN and shows as a black speck in the middle of a glare.
vec3 finite3(vec3 v) {
  return any(isnan(v)) || any(isinf(v)) ? vec3(4000.0) : min(v, vec3(4000.0));
}
void main() {
  vec3 c = finite3(texture2D(tColor, vUv).rgb);
  // Ambient occlusion (gfx/post/ao.ts), before the glow is added.
  if (uAoOn > 0.5) {
    vec2 a = texture2D(tAo, vUv).rg;
    // Draped cloth writes alpha 0 (real/garments/clothMaterial.ts): its folds carry their own baked occlusion,
    // and the screen-space estimate smeared dark blotches over white wool.
    // What is hidden from the sky is not hidden from the sun, and light between two warm walls comes out warm (Jimenez's
    // multi-bounce fit): sunlit pixels keep most of their light, and shade deepens toward the surface's own colour, not to soot.
    float lum = dot(c, vec3(0.2126, 0.7152, 0.0722)) * toneMappingExposure;
    float ao = mix(a.r, 1.0, 0.65 * smoothstep(0.12, 0.6, lum));
    vec3 al = clamp(c / max(max(c.r, max(c.g, c.b)), 1e-4), 0.0, 1.0) * 0.6;
    vec3 bounced = max(vec3(ao), ((ao * (2.0404 * al - 0.3324) + (-4.7951 * al + 0.6417)) * ao + (2.7552 * al + 0.6903)) * ao);
    c *= mix(vec3(1.0), bounced * mix(1.0, a.g, uContact), texture2D(tColor, vUv).a);
  }
  if (uShafts > 0.0) c += texture2D(tShafts, vUv).rgb * uShafts;
  // Bloom was built from exposed color; un-expose so tone mapping treats both alike.
  if (uBloomOn > 0.5) c += finite3(texture2D(tBloom, vUv).rgb) * (uBloom / max(toneMappingExposure, 1e-4));
  c *= vAdapt;
  #if TONEMAP == 0
    c = ACESFilmicToneMapping(c);
  #elif TONEMAP == 1
    c = AgXToneMapping(c);
  #else
    c = NeutralToneMapping(c);
  #endif
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = max(mix(vec3(l), c, uSaturation), 0.0);
  vec2 q = (vUv - 0.5) * vec2(uAspect, 1.0);
  c *= 1.0 - uVignette * smoothstep(0.25, 1.1, dot(q, q) * 1.9);
  c = clamp(c, 0.0, 1.0);
  vec3 s = sRGBTransferOETF(vec4(c, 1.0)).rgb;
  // The grade (gfx/post/grade.ts): a 32^3 table over the encoded colour, sampled at texel centres.
  s = texture(tLut, s * (31.0 / 32.0) + 0.5 / 32.0).rgb;
  // Triangular dither (two uniform draws): the 8-bit output has no signal-correlated error left,
  // so slow night gradients dissolve into noise instead of showing one-level steps.
  vec2 dp = gl_FragCoord.xy + fract(uTime) * 61.0;
  s += (hash(dp) + hash(dp + 17.37) - 1.0) / 255.0;
  gl_FragColor = vec4(s, mix(1.0, dot(s, vec3(0.299, 0.587, 0.114)), uLumaOut));
}
`;
