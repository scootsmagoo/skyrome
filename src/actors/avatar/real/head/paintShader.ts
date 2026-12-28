/**
 * GLSL for the painted face (used by real/skin.ts when a SkinPaint is given).
 *
 * The body's UV atlas carries only baked normals and AO, so the face is painted procedurally from the
 * bind-pose position: `q` (`vFaceQ`, the `aFace` attribute) is the vertex's place on the baked head, metres
 * from its head joint, before the person's own face (head/identity.ts) and size: the features sit at fixed
 * places there and follow the skin wherever a face has them. `p` is the place on this person's head, for what is measured on it (hairline, beard). Painted: brows, lips, lid lines and lashes,
 * nostrils, blush, the shadows of the eye sockets and under the nose, age lines, stubble and the skin
 * under a beard, the shadow of the hair roots above the hairline, and a thin-skin mask for the ears and
 * nose (`skThin`: light shining through, used by the direct-light hook).
 */

import { LID_GLSL } from './faceFit';

export const PAINT_PARS = /* glsl */ `
${LID_GLSL}
uniform vec3 uHeadJ;
uniform float uHeadK;
varying vec3 vFaceQ;
varying float vMark;
uniform vec4 uLids;     // the eye's opening: corners' azimuth (in, out) and elevation (in, out), rad
uniform vec2 uLidH;     // how far its upper and lower edges stand from the line between the corners
uniform vec3 uEye;      // eye centre (x > 0), relative to the head joint, reference metres
uniform vec4 uFace;     // mouth y, nose-tip y, nose-tip z, mouth half width
uniform vec4 uHead;     // chin y, head height, axis z, brow y (all relative)
uniform vec4 uEar;      // x min, y bottom, y top, z max
uniform vec3 uBrowC;
uniform vec3 uLipC;
uniform vec4 uStubC;    // rgb: beard colour; a: stubble amount 0..1
uniform vec4 uHl;       // hairline height fractions: front, temple, over the ear, nape (scalp.ts)
uniform vec3 uHlC;      // colour of the hair roots
uniform vec4 uMisc;     // beard (0 none, 1 stubble, 2 short, 3 full), blood in the cheeks, age 0..1, sideburn's end (0: no hair; + 1: bald crown)
uniform vec4 uLook;     // sex (0 male, 1 female), brow thickness, seed, how dark the skin is (0..1)
float skThin = 0.0;
float skPaintH = 0.0;
float skCavity = 0.0;
float skRough = 0.0;
float skLid = 0.0;
float pt_noise(vec2 p) { return sk_noise(vec3(p, 0.37)); }
float pt_line(float d, float w, float aa) { return 1.0 - smoothstep(w - aa, w + aa, abs(d)); }
// The hairline at d degrees from the front: the knots of hairlineAt (scalp.ts).
float pt_hairline(float d) {
  float burn = fract(uMisc.w);
  if (d < 30.0) return mix(uHl.x, uHl.y, smoothstep(8.0, 30.0, d));
  if (d < 72.0) return mix(uHl.y, burn, smoothstep(48.0, 72.0, d));
  if (d < 88.0) return mix(burn, uHl.z, smoothstep(80.0, 88.0, d));
  return mix(uHl.z, uHl.w, smoothstep(112.0, 136.0, d));
}
float pt_beardTop(float a) {
  if (a < 0.62) return mix(0.185, 0.335, smoothstep(0.28, 0.62, a));
  return mix(0.335, 0.56, smoothstep(0.62, 1.4, a));
}
`;

/** Replaces nothing: appended after the base colour block. Reads vRest, writes diffuseColor, skThin, skPaintH. */
export const PAINT_COLOR = /* glsl */ `
{
  vec3 q = vFaceQ;
  vec3 p = (vRest - uHeadJ) / uHeadK;
  vec3 dq = max(fwidth(q), vec3(0.0003));
  float aa = max(dq.x, dq.y) * 1.2;
  float ax = abs(q.x);
  float ex = uEye.x;
  float yf = (p.y - uHead.x) / uHead.y;
  float zc = p.z - uHead.z;
  float az = abs(atan(p.x, zc));
  float fr = smoothstep(uEye.z - 0.05, uEye.z - 0.02, q.z);
  float inHead = smoothstep(uHead.x - 0.012, uHead.x + 0.004, p.y);
  vec3 col = diffuseColor.rgb;
  float tint = 1.0;

  // ---- blood under the skin: cheeks, nose, ears and chin run warm, the brow and the mouth's surround pale
  {
    #ifdef SK_FINE
    float n1 = sk_noise(vec3(q.xy * 55.0, uLook.z)) - 0.5;
    float n2 = sk_noise(vec3(q.xy * 160.0, uLook.z + 5.0)) - 0.5;
    #else
    float n1 = 0.0, n2 = 0.0;
    #endif
    float cheek = exp(-pow((ax - 0.047) / 0.021, 2.0) - pow((q.y - (uEye.y - 0.033)) / 0.02, 2.0)) * fr;
    float nose = exp(-pow(ax / 0.017, 2.0) - pow((q.y - uFace.y + 0.002) / 0.015, 2.0)) * smoothstep(uFace.z - 0.036, uFace.z - 0.012, q.z);
    float chin = exp(-pow(ax / 0.017, 2.0) - pow((q.y - uFace.x + 0.031) / 0.011, 2.0)) * fr;
    float blood = clamp(cheek * (1.0 + 1.1 * n1 + 0.7 * n2) + 0.85 * nose + 0.35 * chin, 0.0, 1.0) * uMisc.y * (1.0 - 0.6 * uLook.w);
    col *= mix(vec3(1.0), vec3(1.08, 0.72, 0.68), blood);
    float brow = exp(-pow(ax / 0.05, 2.0) - pow((q.y - uHead.w - 0.03) / 0.022, 2.0)) * fr;
    col *= mix(vec3(1.0), vec3(1.02, 1.015, 0.95), brow * 0.6);
    // Thin skin round the eyes: cooler and darker, more so with age.
    vec2 ed = vec2((ax - uEye.x) / 0.021, (q.y - uEye.y + 0.004) / 0.0165);
    float socket = exp(-dot(ed, ed)) * fr;
    col *= mix(vec3(1.0), vec3(0.86, 0.8, 0.82), socket * (0.5 + 0.35 * uMisc.z));
    float bag = exp(-pow((ax - uEye.x + 0.003) / 0.013, 2.0) - pow((q.y - (uEye.y - 0.0165)) / 0.005, 2.0)) * fr;
    col *= mix(vec3(1.0), vec3(0.84, 0.76, 0.78), bag * (0.22 + 0.4 * uMisc.z));
    float philtrum = exp(-pow(q.x / 0.0045, 2.0) - pow((q.y - (uFace.y - 0.017)) / 0.007, 2.0)) * fr;
    tint *= 1.0 - 0.05 * philtrum;
    // Oilier down the middle of the face, drier on the cheeks.
    skRough = -0.15 * (nose + 0.8 * brow) - 0.06 * chin + 0.05 * cheek;
    #ifdef SK_FINE
    // Living skin is not one colour: a fine mottle, and the pores (nose and cheeks) a shade darker.
    float close = smoothstep(0.0011, 0.0004, aa);
    float grain = sk_noise(q * 420.0) - 0.5;
    float pore = smoothstep(0.62, 0.86, sk_noise(q * 1150.0));
    col *= vec3(1.0) + grain * vec3(0.05, 0.095, 0.1) * close;
    tint *= 1.0 - pore * close * (0.05 + 0.1 * clamp(nose + cheek + 0.6 * brow, 0.0, 1.0));
    // Moles and sun spots: a few, small, soft, more with age.
    vec3 mc = vec3(q.xy * 58.0, uLook.z * 3.7);
    vec2 cell = floor(mc.xy);
    float pick = sk_hash(vec3(cell, mc.z));
    vec2 mo = fract(mc.xy) - 0.3 - 0.4 * vec2(sk_hash(vec3(cell, mc.z + 1.3)), sk_hash(vec3(cell, mc.z + 2.9)));
    float mr = 0.025 + 0.05 * sk_hash(vec3(cell, mc.z + 4.1));
    float mole = step(0.984 - 0.04 * uMisc.z, pick) * (1.0 - smoothstep(mr * 0.5, mr + 58.0 * aa, length(mo))) * fr * step(uFace.w * 1.15, length(vec2(ax, (q.y - uFace.x) * 1.6)));
    col *= mix(vec3(1.0), vec3(0.6, 0.46, 0.42), mole * 0.7);
    #endif
  }

  float rolledIn = 0.0;
  // ---- lips: the skin with the blood showing, soft at the edge; the dark line is where they touch
  {
    float mx = abs(q.x);
    float lw = mx / uFace.w;
    float lx = min(lw, 1.0);
    float my = q.y - uFace.x + 0.001 * lx * lx;
    float lipU = mix(0.0082, 0.0078, uLook.x);
    float lipL = mix(0.0098, 0.0096, uLook.x);
    // Cupid's bow: two peaks beside the middle, a dip between them.
    float top = lipU * (1.0 - pow(lx, 1.7)) * (1.0 - 0.2 * exp(-pow(q.x / 0.0032, 2.0)));
    float bot = lipL * pow(max(1.0 - lx * lx, 0.0), 0.75);
    float soft = max(aa, 0.0011);
    float upper = smoothstep(top + soft, top - soft, my);
    float lower = smoothstep(-bot - soft * 1.4, -bot + soft, my);
    float inLip = upper * lower * smoothstep(1.03, 0.86, lw) * smoothstep(uFace.z - 0.045, uFace.z - 0.03, q.z);
    float creases = sk_noise(vec3(q.x * 1100.0 + my * 90.0, my * 90.0, 3.0)) * 0.65 + sk_noise(vec3(q.x * 2300.0, my * 200.0, 7.0)) * 0.35;
    float near = smoothstep(0.0009, 0.0004, aa);
    vec3 lc = uLipC * mix(0.86, 1.03, smoothstep(0.001, -0.003, my)) * (1.0 - 0.16 * near * (creases - 0.5));
    col = mix(col, lc, inLip * mix(0.72, 0.85, uLook.x));
    skRough -= 0.18 * inLip * smoothstep(0.002, -0.003, my);
    skPaintH -= 0.12 * creases * inLip * near;
    float line = exp(-pow(my / max(0.00085, aa), 2.0)) * smoothstep(1.06, 0.86, lw) * fr;
    col *= mix(vec3(1.0), vec3(0.42, 0.26, 0.24), line * 0.8);
    // The lips roll inward there: no sky in them.
    rolledIn = exp(-pow(my / 0.0032, 2.0)) * smoothstep(1.06, 0.86, lw) * fr;
    // The hollow under the lower lip and the corners of the mouth.
    tint *= 1.0 - 0.07 * exp(-pow(q.x / 0.016, 2.0) - pow((my + lipL + 0.005) / 0.0042, 2.0)) * fr;
    tint *= 1.0 - 0.16 * exp(-pow((mx - uFace.w - 0.001) / 0.0035, 2.0) - pow(my / 0.004, 2.0)) * fr;
  }

  // ---- inside the mouth (seen when the jaw opens): dark and red, facing away from the light
  {
    float behind = smoothstep(uFace.z - 0.016, uFace.z - 0.026, q.z);
    float inward = smoothstep(0.35, 0.05, vRestN.z);
    float mouthBox = smoothstep(uFace.w + 0.004, uFace.w - 0.004, ax) * smoothstep(0.022, 0.012, abs(q.y - uFace.x));
    float cavity = behind * inward * mouthBox * fr;
    col = mix(col, vec3(0.16, 0.035, 0.03), cavity);
    tint *= 1.0 - 0.6 * cavity * smoothstep(uFace.z - 0.02, uFace.z - 0.05, q.z);
    skCavity = max(cavity, rolledIn);
  }

  // ---- lids: the lash line and the wet rim along the very opening the lids were fitted to
  {
    vec3 e = vec3(ax, q.y, q.z) - uEye;
    float r = length(e);
    if (r < 0.026 && e.z > 0.0) {
      float ea = atan(e.x, e.z);
      float el = asin(clamp(e.y / r, -1.0, 1.0));
      float w = max(aa, 0.0002);
      float inside = smoothstep(uLids.x - 0.04, uLids.x + 0.12, ea) * smoothstep(uLids.y + 0.05, uLids.y - 0.1, ea);
      float du = (el - lid_edge(uLids, uLidH, ea, true)) * r;
      float dl = (lid_edge(uLids, uLidH, ea, false) - el) * r;
      float outer = smoothstep(uLids.x, uLids.y, ea);
      float hairs = 0.75 + 0.25 * sk_noise(vec3(ea * 90.0, 1.0, 0.0));
      // The roots of the lashes, thicker outward; the lid itself thin and warm up to its fold.
      float lash = smoothstep(0.0007 + 0.0006 * outer + 0.0003 * uLook.x + w, 0.0002, du) * step(-0.004, du) * inside * hairs;
      // The lid was rolled up in its fold on the baked head: neither that crease's occlusion nor its relief fit it.
      skLid = smoothstep(0.013, 0.007, du) * step(-0.005, du) * smoothstep(uLids.x - 0.2, uLids.x - 0.06, ea) * smoothstep(uLids.y + 0.24, uLids.y + 0.1, ea);
      col = mix(col, diffuse, skLid);
      float fold = smoothstep(0.0105, 0.004, du) * step(0.0, du) * inside;
      col *= mix(vec3(1.0), vec3(0.9, 0.78, 0.76), fold * 0.6);
      col = mix(col, vec3(0.02, 0.013, 0.01), lash * 0.82);
      float rim = smoothstep(0.0007 + w, 0.0001, dl) * step(-0.004, dl) * inside;
      col = mix(col, col * vec3(1.02, 0.7, 0.66), rim * 0.7);
      skRough -= 0.2 * rim;
      float lashL = exp(-pow((dl - 0.0011) / (0.0006 + w), 2.0)) * inside * hairs * smoothstep(0.1, 0.5, outer);
      col *= 1.0 - 0.3 * lashL;
      float inner = exp(-pow(length(vec2((ea - uLids.x) * r, (el - uLids.z) * r)) / 0.003, 2.0));
      col *= mix(vec3(1.0), vec3(1.0, 0.6, 0.56), inner * 0.7);
    }
  }

  // ---- brows
  {
    float t = clamp((ax - 0.011) / 0.052, 0.0, 1.0);
    float arch = sin(t * 2.5) * (0.0085 + 0.0035 * uLook.x) - 0.0035 * t * t;
    float yb = uHead.w + arch + 0.0015 * uLook.x;
    float thick = mix(0.0044, 0.0015, t) * uLook.y;
    // Single hairs: up and outward at the inner end, along the brow at its tail. Their ends make the edge ragged.
    float bt = mix(0.55, 1.4, smoothstep(0.0, 0.6, t));
    float by = q.y - yb;
    vec2 bh = vec2(ax * cos(bt) - by * sin(bt), ax * sin(bt) + by * cos(bt));
    float hair = sk_noise(vec3(bh.x * 1900.0, bh.y * 170.0, 0.5));
    hair = mix(0.5, hair, smoothstep(0.0014, 0.0006, aa));
    float body = abs(by) / (thick + aa) + (0.5 - hair) * 1.1;
    float inBrow = smoothstep(1.25, 0.45, body) * smoothstep(0.004, 0.017, ax + 0.004 * hair) * smoothstep(0.07, 0.052, ax) * fr;
    col = mix(col, uBrowC, inBrow * (0.4 + 0.45 * smoothstep(0.25, 0.75, hair)) * mix(0.75, 1.0, smoothstep(0.0, 0.25, t)));
  }

  // ---- nostrils and the creases of the nose wings
  {
    float nx = ax - 0.0098;
    float ny = q.y - (uFace.y - 0.0085);
    float nostril = exp(-(nx * nx) / (0.0035 * 0.0035) - (ny * ny) / (0.0021 * 0.0021)) * smoothstep(uFace.z - 0.03, uFace.z - 0.012, q.z);
    tint *= 1.0 - 0.6 * nostril;
    // The crease from the wing of the nose to the corner of the mouth: a soft shade, deep only with age.
    float fdy = clamp((uFace.y - 0.002 - q.y) / 0.036, 0.0, 1.0);
    float fold = exp(-pow((ax - 0.0195 - 0.0165 * fdy * (0.45 + 0.55 * fdy)) / 0.0042, 2.0)) * smoothstep(uFace.x - 0.004, uFace.x + 0.014, q.y) * smoothstep(uFace.y + 0.004, uFace.y - 0.008, q.y);
    col *= mix(vec3(1.0), vec3(0.8, 0.68, 0.66), fold * fr * (0.12 + 0.5 * uMisc.z));
    skPaintH -= 0.5 * fold * fr * uMisc.z;
  }

  // ---- age: forehead lines, crow's feet, jowls
  if (uMisc.z > 0.01) {
    float fy = (q.y - uHead.w - 0.018) / 0.0105;
    float fz = smoothstep(uEye.z - 0.04, uEye.z - 0.02, q.z) * smoothstep(0.046, 0.024, ax) * smoothstep(-0.2, 0.3, fy) * smoothstep(5.2, 3.2, fy);
    float wob = pt_noise(vec2(q.x * 60.0, fy * 1.5)) - 0.5;
    // Soft furrows (wide, shallow): a thin bumped line reads as a scar, not a wrinkle.
    float lines = pt_line(fract(fy + wob * 0.5) - 0.5, 0.12, 0.08 + aa / 0.0105) * fz;
    tint *= 1.0 - 0.08 * uMisc.z * lines;
    skPaintH -= 0.3 * uMisc.z * lines;
    float cf = pt_line(sin(atan(q.y - uEye.y + 0.002, ax - ex - 0.021) * 8.0), 0.35, 0.2) * exp(-pow((ax - ex - 0.03) / 0.012, 2.0) - pow((q.y - uEye.y) / 0.016, 2.0)) * fr;
    tint *= 1.0 - 0.08 * uMisc.z * cf;
  }

  // ---- stubble and the skin under a beard
  {
    float inZone = smoothstep(pt_beardTop(az) + 0.02, pt_beardTop(az) - 0.05, yf + 0.03 * (sk_noise(q * 170.0) - 0.5)) * smoothstep(1.55, 1.3, az) * smoothstep(-0.02, 0.05, yf) * step(0.5, uMisc.x);
    float lipsOut = smoothstep(0.95, 1.25, length(vec2(q.x / (uFace.w + 0.002), (q.y - uFace.x) / 0.0125)));
    // Upper lip zone (the moustache grows there; the lips themselves do not).
    float lipZone = smoothstep(0.034, 0.018, ax + 0.7 * max(0.0, q.y - uFace.x - 0.012)) * smoothstep(uFace.x + 0.008, uFace.x + 0.014, q.y) * smoothstep(uFace.y - 0.007, uFace.y - 0.016, q.y) * step(0.5, uMisc.x);
    float zone = max(inZone, lipZone) * lipsOut * fr * inHead;
    // Shaven and stubbled skin: the shadow of the hair under it, and fine points that fade to their mean once
    // they are finer than a pixel.
    float n = sk_noise(q * 2100.0) * 0.6 + sk_noise(q * 1100.0 + 7.0) * 0.4;
    float dots = mix(0.4, smoothstep(0.42, 0.72, n), smoothstep(0.0012, 0.0005, aa));
    float bearded = step(1.5, uMisc.x);
    col = mix(col, uStubC.rgb * 0.7 + col * 0.12, zone * mix(uStubC.a * (0.24 + 0.5 * dots), 0.62 + 0.28 * zone, bearded));
  }

  // ---- the scalp under the hair: dark with roots, thinning out over a centimetre at the hairline (the hair's own
  // first layer thins out over the same line, hairTexture.ts), so no bare skin shows between the locks.
  if (uMisc.w > 0.01 && yf > 0.15) {
    float hd = az * 57.2958;
    float hs = (pt_hairline(hd + 2.0) - pt_hairline(max(hd - 2.0, 0.0))) * 39.1;
    float dist = (yf - pt_hairline(hd)) * uHead.y / sqrt(1.0 + hs * hs);
    dist += 0.008 * (sk_noise(q * 130.0) - 0.5);
    // Longer in running out at the nape.
    float s = smoothstep(-0.004, 0.012 + 0.014 * smoothstep(100.0, 130.0, hd) + 0.016 * step(1.0, uMisc.w) * smoothstep(92.0, 72.0, hd), dist);
    if (uMisc.w > 1.0) s *= 1.0 - 0.94 * smoothstep(0.79, 0.92, yf + 0.13 * smoothstep(100.0, 60.0, hd));
    // Single roots at the edge; finer than a pixel they fade to their mean (no shimmer at a distance).
    float roots = mix(0.55, smoothstep(0.35, 0.7, sk_noise(q * 1700.0)), smoothstep(0.0012, 0.0005, aa));
    col = mix(col, uHlC, s * mix(0.35 + 0.65 * roots, 1.0, s) * 0.88);
  }

  // ---- thin skin: the ears and the nose let the light through
  {
    float ear = smoothstep(uEar.x - 0.003, uEar.x + 0.004, ax) * smoothstep(uEar.y - 0.005, uEar.y + 0.005, q.y) * smoothstep(uEar.z + 0.006, uEar.z - 0.006, q.y) * smoothstep(uEar.w + 0.004, uEar.w - 0.006, q.z);
    float nose = exp(-pow(length(vec3(q.x / 1.2, q.y - uFace.y - 0.002, (q.z - uFace.z + 0.004) / 1.5)) / 0.0105, 2.0));
    float wings = exp(-pow((ax - 0.014) / 0.006, 2.0) - pow((q.y - uFace.y) / 0.008, 2.0)) * smoothstep(uFace.z - 0.03, uFace.z - 0.01, q.z) * 0.8;
    skThin = clamp(ear + 0.16 * max(nose, wings), 0.0, 1.0) * inHead;
    skScatter = 1.0 + 0.8 * skThin;
    // A little warmer where the skin is thin (a strong shift makes a painted, sunburnt nose).
    col = mix(col, col * vec3(1.08, 0.9, 0.86), clamp(ear + 0.4 * max(nose, wings), 0.0, 1.0) * inHead * 0.35);
  }

  diffuseColor.rgb = col * tint;
}
`;

/** Thin-skin transmission in the direct-light hook (after the wrap-lighting term). */
export const PAINT_THIN = /* glsl */ `
reflectedLight.directDiffuse += directLight.color * material.diffuseColor * RECIPROCAL_PI * skThin * 0.8 * vec3( 1.0, 0.36, 0.2 ) * saturate( dot( - geometryNormal, directLight.direction ) * 0.9 + 0.2 );
`;

/** Wrinkle bump: added to the pore height in the normal block (gradient of skPaintH). */
export const PAINT_BUMP = /* glsl */ `
normal = normalize( mix( normal, nonPerturbedNormal, skLid ) );
{
  float pH = skPaintH;
  vec3 pdx = dFdx( - vViewPosition );
  vec3 pdy = dFdy( - vViewPosition );
  float pdHx = dFdx( pH );
  float pdHy = dFdy( pH );
  vec3 pr1 = cross( pdy, normal );
  vec3 pr2 = cross( normal, pdx );
  float pdet = dot( pdx, pr1 );
  vec3 pgrad = sign( pdet ) * ( pdHx * pr1 + pdHy * pr2 );
  normal = normalize( abs( pdet ) * normal - 0.0022 * pgrad );
}
`;

/** After the physical material is set up: the inside of the mouth reflects (almost) nothing. */
export const PAINT_SPEC = /* glsl */ `
skOcc = mix( skOcc, max( skOcc, 0.85 ), skLid );
material.specularColor *= 1.0 - 0.9 * skCavity;
material.specularColorBlended *= 1.0 - 0.9 * skCavity;
material.specularF90 *= 1.0 - 0.9 * skCavity;
`;
