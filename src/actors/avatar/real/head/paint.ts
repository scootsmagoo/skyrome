/**
 * The painted face of one appearance: the numbers real/skin.ts's shader paints with (see paintShader.ts).
 * Features (eyes, nose, mouth, brows, ears) are given on the template's own head, before the person's face
 * and size (the shader reads each vertex's place there, `aFace`), so they lie on the features wherever this
 * face has them. The hairline and the beard's edge are measured on the person's head (`headJ`, `headK`).
 */
import * as THREE from 'three';
import type { Appearance } from '../../../appearance';
import { B, type Rig } from '../../rig';
import { refRig } from '../refs';
import { mixC, shade, srgb } from '../../build/common';
import type { SkinPaint } from '../skin';
import type { HeadSurface } from './frame';
import { hairlineYf } from './hair';
import { hashString, Rng } from '../../../../core/Rng';
import { faceRest } from './faceFit';
import { FACE_MARKS, faceKey } from './identity';

const r2 = (x: number) => Math.round(x * 100) / 100;

export function makeSkinPaint(app: Appearance, H: HeadSurface, rig: Rig, helmet: boolean): SkinPaint {
  const m = H.measure;
  const jy = rig.joints[B.head * 3 + 1];
  const jz = rig.joints[B.head * 3 + 2];
  const K = H.kRef;
  const ry = (y: number) => (y - jy) / K;
  const rz = (z: number) => (z - jz) / K;
  const Href = H.H / K;
  const female = m.sex === 'female';
  const marks = FACE_MARKS[m.sex];
  const rest = faceRest(m.sex);
  const refJ = refRig(m.sex).joints;
  const own = new Rng(hashString('skin|' + faceKey(app)));
  // How ruddy this one is, and where the small marks of the skin fall.
  const ruddy = 0.6 + 0.9 * own.next();
  const seed = Math.floor(own.next() * 97);
  const skin = srgb(app.skin);
  const hair = srgb(app.hair.color);
  const old = app.age === 'old';
  const style = helmet ? 'cropped' : app.hair.style;
  const beard = !female && app.age !== 'child' ? app.beard ?? 'none' : 'none';
  const beardCode = beard === 'full' ? 3 : beard === 'short' ? 2 : beard === 'stubble' ? 1 : !female && app.age !== 'child' ? 1 : 0;
  const stubAmt = beard === 'stubble' ? 0.85 : beard === 'none' ? (beardCode ? 0.16 : 0) : 1;
  const bw = new THREE.Color();
  const brow = mixC(shade(skin, 0.75), hair, old ? 0.5 : 0.78);
  // Lips are the skin with the blood showing: redder and darker; in dark skin little redder, a shade deeper.
  const dark = Math.max(0, Math.min(1, (0.3 - (skin.r * 0.3 + skin.g * 0.6 + skin.b * 0.1)) / 0.22));
  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
  const lip = skin.clone().multiply(new THREE.Color(lerp(female ? 0.88 : 0.86, 0.8, dark), lerp(female ? 0.5 : 0.57, 0.7, dark), lerp(female ? 0.5 : 0.56, 0.76, dark)));
  const roots = shade(hair, 0.42);
  bw.copy(hair);
  const hl = (deg: number) => hairlineYf(style, (deg * Math.PI) / 180, H);
  const paint: SkinPaint = {
    key: '',
    headJ: new THREE.Vector3(rig.joints[B.head * 3], rig.joints[B.head * 3 + 1], rig.joints[B.head * 3 + 2]),
    headK: K,
    eye: new THREE.Vector3(...marks.eye),
    face: new THREE.Vector4(rest.mouth.y - refJ[B.head * 3 + 1], marks.nose[0], marks.nose[1], rest.mouth.half),
    head: new THREE.Vector4(ry(H.chin), Href, rz(H.cz), marks.brow[0]),
    ear: new THREE.Vector4(marks.ear[0] + 0.0015, marks.ear[1] - 0.03, marks.ear[1] + 0.03, marks.ear[2] + 0.018),
    lids: new THREE.Vector4(rest.eye.azIn, rest.eye.azOut, rest.eye.elIn, rest.eye.elOut),
    lidH: new THREE.Vector2(rest.eye.up, rest.eye.lo),
    brow,
    lip,
    stub: new THREE.Vector4(bw.r, bw.g, bw.b, stubAmt),
    hairline: new THREE.Vector4(hl(0), hl(38), hl(100), hl(180)),
    hairRoots: roots,
    misc: new THREE.Vector4(beardCode, r2((female ? 0.36 : 0.26) * ruddy), old ? 1 : app.age === 'middle' ? 0.35 : 0, style === 'bald' ? 0 : 1),
    look: new THREE.Vector4(female ? 1 : 0, (female ? 0.85 : 1) * (old ? 0.85 : 1), seed, dark),
  };
  paint.key = [
    m.sex,
    K.toFixed(4),
    app.skin,
    app.hair.color,
    beard,
    style,
    app.age,
    paint.hairline.toArray().map(r2).join(','),
    paint.misc.y,
    seed,
    paint.head.x.toFixed(3),
    Href.toFixed(3),
    paint.headJ.y.toFixed(3),
    paint.headJ.z.toFixed(3),
  ].join('|');
  return paint;
}
