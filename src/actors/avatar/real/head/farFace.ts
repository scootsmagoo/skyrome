/**
 * The face of LOD 1 (9 to 22 m): one avatarMaterial draw, no painted skin and no eye mesh. Without help it was a
 * mask: blank skin and two holes. `farFace` gives the head's vertices the material's own `face` pattern (lips,
 * brows, lid creases and nostrils per pixel, SkinBuilder PATTERN.face) with the coordinates that put its
 * features on the template's; `farEyes` sets a small ball cap in each socket (36 triangles for both).
 */
import type { Sex } from '../../../appearance';
import { B, type Rig } from '../../rig';
import { PATTERN, SURF, type SkinBuilder } from '../../SkinBuilder';
import { srgb } from '../../build/common';
import { morphPoint } from '../deform';
import type { BodyArrays } from '../morph';
import { faceRest } from './faceFit';
import { eyeShift, FACE_MARKS, type Face } from './identity';

/** Heights of the pattern's features (material.ts): chin, mouth line, nostrils, eyes, brows, crown. */
const PATTERN_Y = [0, 0.245, 0.393, 0.545, 0.628, 1];
/** Where the pattern has the middle of an eye, across (0 middle of the face, 1 its side). */
const PATTERN_EYE = 0.446;

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** The pattern's coordinates (across −1..1, height 0..1) of a point relative to the head joint (template). */
export function patternAt(sex: Sex, x: number, y: number, z: number): [number, number] {
  const m = FACE_MARKS[sex];
  const ys = [m.chin[0] - 0.012, m.mouth[1], m.wing[1] - 0.003, m.eye[1], m.brow[0] + 0.001, m.crown];
  let v = 0;
  for (let i = 1; i < ys.length; i++) if (y > ys[i - 1]) v = PATTERN_Y[i - 1] + (PATTERN_Y[i] - PATTERN_Y[i - 1]) * Math.min(1, (y - ys[i - 1]) / (ys[i] - ys[i - 1]));
  // Behind the cheekbones there is nothing to paint: the side's coordinate, then no height (so nothing in between).
  const u = Math.min(1, (Math.abs(x) * PATTERN_EYE) / m.eye[0] + smooth(0.055, 0.03, z));
  if (z < 0) v = 0;
  return [x < 0 ? -u : u, v];
}

/** Give the skin of the head the `face` pattern: `surf` (bytes, 4 per vertex) of the first vertices, those of `body` (template). */
export function farFace(sex: Sex, body: BodyArrays, surf: Uint8Array, rig: Rig): void {
  const p = body.position;
  const J = rig.joints;
  for (let v = 0; v < p.length / 3; v++) {
    if (surf[v * 4 + 2] !== PATTERN.skin) continue;
    let w = 0;
    for (let k = 0; k < 4; k++) if (body.skinIndex[v * 4 + k] === B.head) w += body.skinWeight[v * 4 + k];
    if (w < 0.5) continue;
    const [a, h] = patternAt(sex, p[v * 3] - J[B.head * 3], p[v * 3 + 1] - J[B.head * 3 + 1], p[v * 3 + 2] - J[B.head * 3 + 2]);
    surf[v * 4 + 1] = Math.round((a * 0.5 + 0.5) * 255);
    surf[v * 4 + 2] = PATTERN.face;
    surf[v * 4 + 3] = Math.round(h * 255);
  }
}

const SIDES = 6;
/** Rings of the ball's cap: angle from the pupil's axis (rad), colour. The iris ends at a hard edge. */
const RINGS = [
  { a: 0.46, c: '#33210f' },
  { a: 0.5, c: '#a2968a' },
  { a: 1.15, c: '#7d6a5e' },
];

/** The two eyes for a body of LOD 1, in its bind pose. */
export function farEyes(b: SkinBuilder, sex: Sex, centers: readonly { x: number; y: number; z: number }[], face: Face, ref: Rig, rig: Rig): void {
  const r = faceRest(sex).eyeR * 0.98;
  const s = eyeShift(face);
  const w = [B.head, 1];
  for (const c of centers) {
    const at = [c.x + Math.sign(c.x) * s[0], c.y + s[1], c.z + s[2]];
    const put = (a: number, t: number, hex: string) => {
      const q = morphPoint([at[0] + r * Math.sin(a) * Math.cos(t), at[1] + r * Math.sin(a) * Math.sin(t), at[2] + r * Math.cos(a)], B.head, ref, rig);
      const col = srgb(hex);
      return b.vertex({ x: q[0], y: q[1], z: q[2], r: col.r, g: col.g, b: col.b, w, s: SURF.eye });
    };
    const mid = put(0, 0, '#0d0805');
    let last: number[] = [];
    RINGS.forEach(({ a, c: hex }, k) => {
      const ring = Array.from({ length: SIDES }, (_, i) => put(a, (i / SIDES) * Math.PI * 2, hex));
      for (let i = 0; i < SIDES; i++) {
        const j = (i + 1) % SIDES;
        if (k === 0) b.tri(mid, ring[i], ring[j]);
        else if (k === 2) b.quad(last[i], ring[i], ring[j], last[j]);
      }
      last = ring;
    });
  }
}
