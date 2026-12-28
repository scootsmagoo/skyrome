/**
 * The cloth materials of the realistic bodies: avatarMaterial with the blotchy wool / linen mottling
 * replaced by woven cloth, plus a soft fabric sheen.
 *
 *   realClothMaterial   the cloth group of the body at LOD 0. Its triangles carry a smooth per-vertex `cover`
 *                       (0.5 on the true garment border, see paint.ts); fragments below 0.44 are discarded and
 *                       the edge is alpha-to-coverage blended, so hems and sleeve ends are clean lines. A narrow
 *                       band just inside the border is darkened a little (a turned hem, a seam).
 *   realShellMaterial   the shell garments (skirts, togas, cloaks; no `cover`).
 *
 * Both share the cloth look. Large folds come from the geometry; the material adds only what is too small for
 * it: a plain weave (wool: coarser, with a twill hint; linen: finer, with slubs) as a height bump and a faint
 * thread shade, a whisper of dye variation, and a sheen that brightens the lit cloth toward grazing angles
 * (the fuzz of wool, the glint of linen) and next to no specular reflection. The weave and its bump fade with distance through screen-space
 * derivatives, like the skin's pores (real/skin.ts), so nothing shimmers beyond a few metres.
 * A small polygon offset keeps the body cloth in front of the skin it lies on.
 */
import * as THREE from 'three';
import { avatarMaterial } from '../../material';
import { B } from '../../rig';
import { nearMaterialDetail } from '../../../../gfx/textures/shaderPatch';

let cloth: THREE.MeshStandardMaterial | null = null;
let shell: THREE.MeshStandardMaterial | null = null;

/** Replaces avatarMaterial's cloth pattern (it runs right before `diffuseColor.rgb *= avTint * avTint3`). */
const WEAVE = /* glsl */ `
float rcSheen = 0.0;
float rcAo = 1.0;
float rcWhite = 0.0;
vec2 rcRumple = vec2(0.0);   // slope of the crumple along the cloth's two threads
// Derivatives are taken in uniform control flow (outside the pattern branch), then used inside it.
vec2 rcUv = av_uv();
vec2 rcGw = rcUv / 0.0028;
vec2 rcGl = rcUv / 0.0016;
float rcFadeW = 1.0 - smoothstep(0.22, 0.65, length(fwidth(rcGw)));
float rcFadeL = 1.0 - smoothstep(0.22, 0.65, length(fwidth(rcGl)));
if (vPat > 2.5 && vPat < 3.5 || (vPat > 4.5 && vPat < 5.5)) {
  bool lin = vPat > 4.5;
  vec2 g = lin ? rcGl : rcGw;
  float fade = lin ? rcFadeL : rcFadeW;
  float wx = sin(g.x * 6.2832);
  float wy = sin(g.y * 6.2832);
  float weave = wx * wy * 0.5 + 0.5;
  float extra = lin ? av_noise(vec2(floor(g.x), floor(g.y) * 0.31)) : sin((g.x - g.y) * 3.1416) * 0.5 + 0.5;
  avH = (weave * 0.8 + extra * 0.2) * fade;
  avBump = lin ? 0.12 : 0.2;
  avRough = 0.0;
  float dye = av_noise(rcUv * 7.0);
  avTint = (0.985 + 0.03 * dye) * (1.0 - 0.03 * fade * (1.0 - weave));
  // Undyed wool is never paper white: the brightest albedos are eased down so folds keep their shading. Mostly in the
  // sun, where they burned out; in the shade a white toga eased as far was grey.
  rcWhite = smoothstep(0.4, 0.8, dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114)));
  avTint *= 1.0 - 0.16 * rcWhite;
  rcSheen = lin ? 0.5 : 0.32;
}
`;

/**
 * Baked cloth (shell garments from the cloth simulation, garments/fit.ts; patterns 12 wool and 13 linen): the
 * weave runs along the cloth's own threads (pattern coordinates), borders (the praetexta's purple, a stola's
 * trim) are bands at a set distance from the bordered edge, the clavi run down the cloth, the turned hem's rim
 * is a shade darker, and the baked occlusion (surf.y) shades the folds' creases. Runs after WEAVE.
 */
const BAKED = /* glsl */ `
float rcCloseBy = 1.0 - smoothstep(7.0, 13.0, vViewPosition.z);
vec2 rbGw = vCloth.zw / 0.0028;
vec2 rbGl = vCloth.zw / 0.0016;
float rbFadeW = 1.0 - smoothstep(0.22, 0.65, length(fwidth(rbGw)));
float rbFadeL = 1.0 - smoothstep(0.22, 0.65, length(fwidth(rbGl)));
float rbAa = max(fwidth(vCloth.x) * 0.75, 0.0008);
float rbAaC = max(fwidth(vClavus.x) * 0.75, 0.0006);
if (vPat > 11.5 && vPat < 13.5) {
  bool lin = vPat > 12.5;
  vec2 g = lin ? rbGl : rbGw;
  float fade = lin ? rbFadeL : rbFadeW;
  float wx = sin(g.x * 6.2832);
  float wy = sin(g.y * 6.2832);
  float weave = wx * wy * 0.5 + 0.5;
  float extra = lin ? av_noise(vec2(floor(g.x), floor(g.y) * 0.31)) : sin((g.x - g.y) * 3.1416) * 0.5 + 0.5;
  avH = (weave * 0.8 + extra * 0.2) * fade;
  avBump = lin ? 0.12 : 0.2;
  float dye = av_noise(vCloth.zw * 7.0);
  avTint = (0.985 + 0.03 * dye) * (1.0 - 0.03 * fade * (1.0 - weave));
  rcWhite = smoothstep(0.4, 0.8, dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114)));
  avTint *= 1.0 - 0.16 * rcWhite;
#ifdef CLOTH_YARN
  // Hand-spun yarn: threads thick and thin, paler and darker, run a hand's length along warp and weft. Unlike the
  // weave (3 mm, gone at two metres) this still tells cloth from paint across a room.
  float warp = av_noise(vCloth.zw * vec2(190.0, 6.0)), weft = av_noise(vCloth.zw * vec2(5.0, 170.0) + 31.0);
  float yarn = (warp + weft - 1.0) * (1.0 - smoothstep(0.35, 1.1, length(fwidth(vCloth.zw)) * 180.0));
  avTint *= 1.0 + (lin ? 0.13 : 0.2) * yarn;
  avH += 0.9 * yarn;
  // Worn cloth is never quite smooth between its folds: a soft crumple a hand across, and a smaller one on it.
  if (rcCloseBy > 0.0) {
    vec3 c1 = rc_crumple(vCloth.zw * mat2(4.6, 2.9, -2.9, 4.6)), c2 = rc_crumple(vCloth.zw * mat2(9.0, -10.5, 10.5, 9.0) + 7.0);
    float k = (lin ? 0.75 : 1.0) * rcCloseBy;
    rcRumple = (mat2(4.6, 2.9, -2.9, 4.6) * c1.yz * 0.014 + mat2(9.0, -10.5, 10.5, 9.0) * c2.yz * 0.0035) * k;
    avTint *= 1.0 + 0.1 * (c1.x * 0.6 + c2.x * 0.4 - 0.5) * k;
  }
#endif
  float band = vTrim.w > 0.0 ? 1.0 - smoothstep(vTrim.w - rbAa, vTrim.w + rbAa, vCloth.x) : 0.0;
  diffuseColor.rgb = mix(diffuseColor.rgb, vTrim.rgb, band);
  float cl = step(1.5, vClavus.w) * (1.0 - smoothstep(vClavus.z - rbAaC, vClavus.z + rbAaC, abs(abs(vClavus.x) - vClavus.y)));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.078, 0.009, 0.04), cl);
  avTint *= 1.0 - 0.14 * vSurf.w;
  avDust = (1.0 - smoothstep(0.02, 0.24 + 0.18 * av_noise(vCloth.zw * 9.0), vRest.y)) * 0.24;
  rcSheen = lin ? 0.5 : 0.32;
  // Baked occlusion, never black: a vertex the simulation sandwiched between two layers bakes to 0, and a big
  // decimated triangle would carry that dark corner out into the light.
  rcAo = 0.3 + 0.7 * vSurf.y;
}
`;

/**
 * Limbs inside loose cloth (vertex shader, after skinning). `legs` gives a vertex the limb it hangs by (the axis' |x|
 * and z at rest, the distance to keep, the limb: 1 thigh, 2 shin, 3 left arm, 5 right arm; a quarter more on an outer layer, whose tent is the wider). A limb that comes nearer
 * than that lifts the cloth, always toward the side of the limb the cloth hangs on at rest (measured from where the limb
 * is now, a knee driven past the cloth pushed it backward, through the leg), and the cloth beside it rises too, as a
 * tent falls away from its pole: the farther the lift, the wider. pushLimb in limbs.ts is the same in script, for tests.
 */
const LEG_PUSH = /* glsl */ `
#ifdef USE_SKINNING
if (legs.z > 0.0) {
  bool armed = legs.w > 2.5;
  vec3 lift = vec3(0.0);
  // Two limbs for most cloth: both thighs or both calves. Low behind the leg an outer layer (a quarter more) goes by the
  // calves and the thighs, since the skirt under it goes by the thighs; cloth at the arms' height goes by the upper arm,
  // the forearm, and below the hip by the leg on its side too.
  float u = position.y / cloth.y;
  for (int n = 0; n < (armed || legs.w > 2.2 ? 4 : 2); n++) {
    bool arm = armed && n < 2;
    if (armed && (n == 0 ? u < 0.78 : n == 2 ? u > 0.91 : n == 3 && u > (position.z > legs.y ? 0.48 : 0.67))) continue;
    float side = armed ? (legs.w < 4.0 ? 1.0 : -1.0) : (n == 0 || n == 2 ? 1.0 : -1.0);
    bool calf = armed ? n == 3 : legs.w > 1.5 && n < 2;
    float bi = calf ? (side > 0.0 ? ${B.shinL}.0 : ${B.shinR}.0) : !arm ? (side > 0.0 ? ${B.thighL}.0 : ${B.thighR}.0)
      : n == 0 ? (side > 0.0 ? ${B.upperArmL}.0 : ${B.upperArmR}.0) : (side > 0.0 ? ${B.forearmL}.0 : ${B.forearmR}.0);
    vec3 e = vec3(side * legs.x * (armed && !arm ? 0.42 : 1.0), arm ? cloth.y : calf ? min(position.y, armed ? 0.445 * cloth.y : cloth.y) : position.y, legs.y);
    vec3 out0 = vec3(position.x - e.x, 0.0, position.z - e.z);
    // Never in toward the body's middle: cloth between an arm and the ribs goes forward or back.
    out0.x = side * max(0.0, side * out0.x);
    float o0 = length(out0);
    if (o0 < 1e-4) continue;
    // A thigh's thickness and a cloak's clearance: no less than the skirt under it keeps (fit.ts).
    float r = min(armed && !arm ? 0.146 * cloth.y * min(1.0, (0.91 - u) / 0.06) : legs.z, o0 * 0.98);
    if (r <= 0.0) continue;
    mat4 bm = bindMatrixInverse * getBoneMatrix(bi) * bindMatrix;
    vec2 seg = arm ? (n == 0 ? vec2(0.0, 0.285) : vec2(-0.43, 0.0)) * cloth.y : vec2(-0.16, 0.16);
    vec3 a = (bm * vec4(e + vec3(0.0, seg.x, 0.0), 1.0)).xyz;
    vec3 ab = (bm * vec4(e + vec3(0.0, seg.y, 0.0), 1.0)).xyz - a;
    vec3 dir = mat3(skinMatrix) * (out0 / o0);
    // A leg only presses cloth outward: tilted down with a striding thigh it drove the hem into the ground.
    if (!arm) dir.y = max(dir.y, 0.0);
    dir = normalize(dir);
    // A forearm held out level goes out through the cloth: driven to its far end, the cloth stood out in shards.
    float hang = arm && n == 1 ? clamp((ab.y / length(ab) - 0.35) / 0.3, 0.0, 1.0) : 1.0;
    vec3 q = transformed - a;
    q -= ab * clamp(dot(q, ab) / dot(ab, ab), 0.0, 1.0);
    float t = dot(q, dir);
    float h = r - t;
    // Cloth lying close on an arm at rest keeps a full arm's thickness from it once the arm has driven well into it.
    if (arm) h += max(0.0, 0.1 * cloth.y - r) * smoothstep(0.0, 0.05, h);
    if (h > 0.0) {
      float w = length(q - dir * t) / (r + (0.9 + 3.0 * fract(legs.w)) * h);
      if (w < 1.0) {
        vec3 l = dir * min(h, 0.4) * hang * (1.0 - w * w * (3.0 - 2.0 * w));
        if (dot(l, l) > dot(lift, lift)) lift = l;
      }
    }
  }
  transformed += lift;
}
#endif
`;

/**
 * An outer layer (the quarter in `legs.w`) is drawn a little nearer than it is, in depth only and only where its outside
 * faces the camera: two layers that slide over each other by a centimetre or two in a stride never change places. More
 * with distance, where both are coarser and the whole person is a few dozen pixels high.
 * Covered cloth kept for whoever sits down (0.03 in `legs.w`: the back of a skirt, seen between the knees) lies 12 cm
 * back in depth, behind the cloak, until both thighs are up, which no stride does.
 */
const LAYER_DEPTH = /* glsl */ `
#ifdef USE_SKINNING
float layerMark = fract(legs.w);
if (layerMark > 0.2 || (layerMark > 0.02 && layerMark < 0.05)) {
  float layerDist = length(mvPosition.xyz);
  float nearer;
  if (layerMark > 0.2) nearer = min((0.03 + 0.0027 * layerDist) * clamp(-3.0 * dot(normalize(transformedNormal), mvPosition.xyz) / layerDist, 0.0, 1.0), 0.2 * layerDist);
  else {
    float upL = (bindMatrixInverse * getBoneMatrix(${B.thighL}.0) * bindMatrix)[1].y, upR = (bindMatrixInverse * getBoneMatrix(${B.thighR}.0) * bindMatrix)[1].y;
    nearer = -0.12 * smoothstep(0.35, 0.6, max(upL, upR));
  }
  vec4 moved = projectionMatrix * vec4(mvPosition.xy, mvPosition.z + nearer, 1.0);
  gl_Position.z = moved.z / moved.w * gl_Position.w;
}
#endif
`;

/** After the lights: lit cloth brightens toward grazing angles; baked occlusion darkens the creases. */
const SHEEN = /* glsl */ `
if (rcAo < 0.999) {
  reflectedLight.indirectDiffuse *= rcAo * (0.45 + 0.55 * rcAo);
  reflectedLight.indirectSpecular *= rcAo;
  reflectedLight.directDiffuse *= mix(1.0, rcAo, 0.5);
}
reflectedLight.directDiffuse *= 1.0 - 0.19 * rcWhite;
if (rcSheen > 0.0) {
  // The nap: loose fibres at the edge of a fold catch the light round it, paler than the cloth. It is what parts a
  // brown cloak from a brown wall in the shade.
  float rcRim = 1.0 - clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0);
  rcRim *= rcRim * rcRim;
  vec3 rcNap = mix(vec3(1.0), 0.18 / max(diffuseColor.rgb, vec3(0.04)), 0.3);
  reflectedLight.directDiffuse *= 1.0 + rcRim * rcSheen * rcNap;
  reflectedLight.indirectDiffuse *= 1.0 + rcRim * rcSheen * 1.4 * rcNap;
}
`;

/** Smooth noise and its slope (Quilez), so the crumple needs no screen derivatives of a height (they come in blocks of 2 by 2). */
const CRUMPLE_PARS = /* glsl */ `
vec3 rc_crumple(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0), du = 30.0 * f * f * (f * (f - 2.0) + 1.0);
  float a = av_hash(i), b = av_hash(i + vec2(1.0, 0.0)), c = av_hash(i + vec2(0.0, 1.0)), d = av_hash(i + vec2(1.0, 1.0));
  return vec3(a + (b - a) * u.x + (c - a) * u.y + (a - b - c + d) * u.x * u.y, du * (vec2(b - a, c - a) + (a - b - c + d) * u.yx));
}
`;
/** The crumple as a true slope (metres over metres), so it is the same from near and far. */
const RUMPLE = /* glsl */ `
#ifdef CLOTH_YARN
{
  float hx = dot(rcRumple, dFdx(vCloth.zw)), hy = dot(rcRumple, dFdy(vCloth.zw));
  if (hx != 0.0 || hy != 0.0) {
    vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition);
    vec3 r1 = cross(py, normal), r2 = cross(normal, px);
    float det = dot(px, r1) * faceDirection;
    normal = normalize(abs(det) * normal - sign(det) * (hx * r1 + hy * r2));
  }
}
#endif
`;

/** The clavi: stripes drawn per pixel from the bind-pose x (a vertex attribute), so they are crisp lines. */
const CLAVI = /* glsl */ `
{
  float rcAa = max(fwidth(vClavus.x) * 0.75, 0.0006);
  float rcCl = step(1.5, vClavus.w) * (1.0 - smoothstep(vClavus.z - rcAa, vClavus.z + rcAa, abs(abs(vClavus.x) - vClavus.y)));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.078, 0.009, 0.04) * (0.9 + 0.1 * avTint), rcCl);
}
`;

function patch(shader: { vertexShader: string; fragmentShader: string }, withCover: boolean) {
  shader.fragmentShader = shader.fragmentShader
    .replace('diffuseColor.rgb *= avTint * avTint3;', `${WEAVE}\n${withCover ? '' : BAKED}\ndiffuseColor.rgb *= avTint * avTint3;`)
    // Cloth has no gloss: the grazing reflection of a smooth surface (F90 = 1) is what made it look like plastic.
    .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nif (rcSheen > 0.0) {\n  material.specularColor *= 0.4;\n  material.specularColorBlended *= 0.4;\n  material.specularF90 *= 0.15;\n}')
    .replace('#include <aomap_fragment>', `#include <aomap_fragment>\n${SHEEN}`);
  if (!withCover) shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_maps>', `${RUMPLE}\n#include <normal_fragment_maps>`);
  if (!withCover) {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute vec4 cloth;\nattribute vec4 trim;\nattribute vec4 clavus;\nattribute vec4 legs;\nvarying vec4 vCloth;\nvarying vec4 vTrim;\nvarying vec4 vClavus;',
      )
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCloth = cloth;\nvTrim = trim;\nvClavus = clavus;')
      .replace('#include <skinning_vertex>', `#include <skinning_vertex>\n${LEG_PUSH}`)
      .replace('#include <project_vertex>', `#include <project_vertex>\n${LAYER_DEPTH}`);
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec4 vCloth;\nvarying vec4 vTrim;\nvarying vec4 vClavus;`).replace('void main() {', `${CRUMPLE_PARS}\nvoid main() {`);
    return;
  }
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nattribute float cover;\nattribute vec4 clavus;\nvarying float vCover;\nvarying vec4 vClavus;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCover = cover;\nvClavus = clavus;');
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nvarying float vCover;\nvarying vec4 vClavus;')
    .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (vCover < 0.44) discard;')
    .replace(
      '#include <color_fragment>',
      // The edge band: darker just inside the border, with a faint stitched line about a centimetre in.
      '#include <color_fragment>\ndiffuseColor.a = smoothstep(0.44, 0.56, vCover);\nfloat rcEdge = 1.0 - 0.2 * (1.0 - smoothstep(0.5, 0.64, vCover)) - 0.07 * exp(-((vCover - 0.7) / 0.025) * ((vCover - 0.7) / 0.025));',
    )
    .replace('diffuseColor.rgb *= avTint * avTint3;', `diffuseColor.rgb *= avTint * avTint3 * rcEdge;\n${CLAVI}`);
}

function make(name: string, withCover: boolean): THREE.MeshStandardMaterial {
  const base = avatarMaterial();
  const m = new THREE.MeshStandardMaterial();
  m.copy(base);
  m.name = name;
  if (withCover) {
    // Its alpha is the hem's coverage: it keeps it (avatarMaterial otherwise writes 0, the post chain's mark).
    m.defines = { ...m.defines, AV_KEEP_ALPHA: '' };
    m.alphaToCoverage = true;
    m.polygonOffset = true;
    // Units only: a slope factor drew every edge-on triangle of the tunic as a bright hair through the cloak over it.
    m.polygonOffsetFactor = 0;
    m.polygonOffsetUnits = -4;
  } else {
    if (nearMaterialDetail()) m.defines = { ...m.defines, CLOTH_YARN: '' };
    // Baked cloth is a single sheet: its inside shows under hems, in the sinus and inside cloaks.
    m.side = THREE.DoubleSide;
  }
  m.onBeforeCompile = (shader, renderer) => {
    base.onBeforeCompile(shader, renderer);
    patch(shader, withCover);
  };
  m.customProgramCacheKey = () => `skyrome-${name}-v18`;
  return m;
}

export function realClothMaterial(): THREE.MeshStandardMaterial {
  return (cloth ??= make('real-cloth', true));
}

/** For the shell garments' SkinnedMesh (RealBody.applyShells). */
export function realShellMaterial(): THREE.MeshStandardMaterial {
  return (shell ??= make('real-shell', false));
}
