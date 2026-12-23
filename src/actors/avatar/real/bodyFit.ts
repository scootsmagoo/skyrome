/**
 * Small repairs of the baked bodies, made once on the templates at load (RealBody `extract`), like the hands
 * (handShape.ts) and the face at rest (head/faceFit.ts):
 *
 *   - `smoothGroin`: the male sculpt's groin is drawn in to a plain, modest surface, so it does not show under
 *     a short loincloth or press through a painted one;
 *   - `skinMarks`: one number per vertex for the skin shader (`aFace.w`, skin.ts). Above 0: how much of the
 *     baked normal map to leave out (the bake leans by up to 50 degrees in a ring round each upper arm, which
 *     lit it as a jagged band). Below 0: how much blood shows (elbows, knees, knuckles, soles).
 */
import type { Sex } from '../../appearance';
import { B, type Rig } from '../rig';
import type { BodyArrays } from './morph';

const smooth = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** The groin of the male template: height range above the ground and half width (m, the reference body's 1.75 m). */
export const GROIN = { bottom: 0.79, top: 0.99, half: 0.085 } as const;

/** How far forward the surface may stand at (|x|, y) of the groin (m). */
export function groinFront(x: number, y: number): number {
  const mid = y > 0.9 ? 0.099 + (y - 0.9) * 0.05 : 0.099 - 0.045 * ((0.9 - y) / 0.09) ** 2;
  return mid + 0.035 * smooth(0.035, GROIN.half, Math.abs(x));
}

/** 0..1: how much of the groin's repair a point gets. */
const inGroin = (x: number, y: number, z: number) =>
  smooth(GROIN.half, 0.06, Math.abs(x)) * smooth(GROIN.bottom - 0.02, GROIN.bottom + 0.02, y) * smooth(GROIN.top, GROIN.top - 0.05, y) * smooth(0.0, 0.03, z);

/** Draw the male groin in to `groinFront` (positions and normals, in place). Returns the number of moved vertices. */
export function smoothGroin(body: BodyArrays, index: ArrayLike<number>): number {
  const p = body.position;
  const moved = new Set<number>();
  for (let v = 0; v < p.length / 3; v++) {
    const x = p[v * 3];
    const y = p[v * 3 + 1];
    const z = p[v * 3 + 2];
    const k = inGroin(x, y, z);
    const over = z - groinFront(x, y);
    if (k <= 0 || over <= 0) continue;
    p[v * 3 + 2] = z - over * k;
    moved.add(v);
  }
  if (moved.size) angleNormals(body, index, moved);
  return moved.size;
}

/** The angle-weighted normals of the vertices round `moved` (as the bodies were exported; seam copies share one). */
function angleNormals(body: BodyArrays, index: ArrayLike<number>, moved: ReadonlySet<number>): void {
  const p = body.position;
  const key = (v: number) => `${Math.round(p[v * 3] * 1e5)},${Math.round(p[v * 3 + 1] * 1e5)},${Math.round(p[v * 3 + 2] * 1e5)}`;
  const touched = new Map<string, [number, number, number]>();
  for (let t = 0; t < index.length; t += 3) {
    if (!moved.has(index[t]) && !moved.has(index[t + 1]) && !moved.has(index[t + 2])) continue;
    for (let k = 0; k < 3; k++) touched.set(key(index[t + k]), [0, 0, 0]);
  }
  for (let t = 0; t < index.length; t += 3) {
    for (let k = 0; k < 3; k++) {
      const v = index[t + k];
      const n = touched.get(key(v));
      if (!n) continue;
      const b = index[t + ((k + 1) % 3)];
      const c = index[t + ((k + 2) % 3)];
      const e = [p[b * 3] - p[v * 3], p[b * 3 + 1] - p[v * 3 + 1], p[b * 3 + 2] - p[v * 3 + 2]];
      const f = [p[c * 3] - p[v * 3], p[c * 3 + 1] - p[v * 3 + 1], p[c * 3 + 2] - p[v * 3 + 2]];
      const x = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]];
      const area = Math.hypot(x[0], x[1], x[2]);
      if (area < 1e-12) continue;
      const w = Math.atan2(area, e[0] * f[0] + e[1] * f[1] + e[2] * f[2]) / area;
      for (let i = 0; i < 3; i++) n[i] += x[i] * w;
    }
  }
  for (let v = 0; v < p.length / 3; v++) {
    const n = touched.get(key(v));
    if (!n) continue;
    const l = Math.hypot(n[0], n[1], n[2]) || 1;
    for (let i = 0; i < 3; i++) body.normal[v * 3 + i] = n[i] / l;
  }
}

/** The ring round the upper arm where the baked normal map leans: height (m), half width at full strength, fall-off. */
const ARM_RING: Record<Sex, { y: number; half: number; soft: number }> = {
  male: { y: 1.216, half: 0.03, soft: 0.03 },
  female: { y: 1.146, half: 0.032, soft: 0.03 },
};
/** The largest |mark|: `aFace.w` reads 1 where a geometry has no such attribute (skin.ts). */
export const MARK_MAX = 0.4;

/** The skin shader's mark per vertex of LOD 0 of a template (reference pose), in [−MARK_MAX, MARK_MAX]. */
export function skinMarks(sex: Sex, body: BodyArrays, rig: Rig): Float32Array {
  const p = body.position;
  const n = body.normal;
  const count = p.length / 3;
  const out = new Float32Array(count);
  const J = rig.joints;
  const ring = ARM_RING[sex];
  const main = (v: number) => {
    let b = 0;
    for (let k = 1; k < 4; k++) if (body.skinWeight[v * 4 + k] > body.skinWeight[v * 4 + b]) b = k;
    return body.skinIndex[v * 4 + b];
  };
  // Blood near the skin: round these joints, on the side that faces `dir` (z), within `r` metres.
  const warm = [
    { b: B.forearmL, bones: [B.upperArmL, B.forearmL], dz: -1, r: 0.055, k: 1 },
    { b: B.forearmR, bones: [B.upperArmR, B.forearmR], dz: -1, r: 0.055, k: 1 },
    { b: B.shinL, bones: [B.thighL, B.shinL], dz: 1, r: 0.075, k: 0.8 },
    { b: B.shinR, bones: [B.thighR, B.shinR], dz: 1, r: 0.075, k: 0.8 },
  ];
  const hands = [B.fingersL, B.indexL, B.fingersR, B.indexR];
  const feet = [B.footL, B.footR, B.toeL, B.toeR];
  for (let v = 0; v < count; v++) {
    const b = main(v);
    const x = p[v * 3];
    const y = p[v * 3 + 1];
    const z = p[v * 3 + 2];
    let flat = 0;
    if (b === B.upperArmL || b === B.upperArmR || b === B.shoulderL || b === B.shoulderR || b === B.chest)
      if (Math.abs(x) > 0.115) flat = 1 - smooth(ring.half, ring.half + ring.soft, Math.abs(y - ring.y));
    // The groin's own relief is in the normal map too.
    if (sex === 'male') flat = Math.max(flat, inGroin(x, y, z));
    if (flat > 0.02) {
      out[v] = MARK_MAX * flat;
      continue;
    }
    let blood = 0;
    for (const w of warm) {
      if (!w.bones.includes(b)) continue;
      const d = Math.hypot(x - J[w.b * 3], y - J[w.b * 3 + 1], z - J[w.b * 3 + 2]);
      blood = Math.max(blood, w.k * smooth(w.r * 1.5, w.r * 0.5, d) * smooth(-0.1, 0.6, n[v * 3 + 2] * w.dz));
    }
    if (hands.includes(b)) blood = Math.max(blood, 0.6);
    if (feet.includes(b)) blood = Math.max(blood, 0.55 * smooth(0.06, 0.02, y));
    out[v] = -MARK_MAX * blood;
  }
  return out;
}
