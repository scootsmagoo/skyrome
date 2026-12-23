import { describe, expect, it } from 'vitest';
import { lidEdge, LID_MEET } from './faceFit';
import { LID_AZ, measureJaw, measureLids, rayDepth } from './faceRig';
import { headMeasureOf } from './frame';
import { loadBody, loadFitted, loadIndex } from './testBody';

const D = 180 / Math.PI;

describe('the face at rest', () => {
  for (const sex of ['male', 'female'] as const) {
    const f = loadFitted(sex);
    const at = (az: number, upper: boolean) => lidEdge(f.fit.eye, az, upper) * D;

    it(`${sex}: the lids lie on the opening: relaxed, not staring`, () => {
      const baked = measureLids(loadBody(sex), loadIndex(sex), f.centers[0], f.eyeR, 1);
      const now = measureLids(f.lods[0], loadIndex(sex), f.centers[0], f.fit.eyeR, 1);
      const mid = LID_AZ.indexOf(0);
      expect((now.upper[mid] - now.lower[mid]) * D).toBeLessThan((baked.upper[mid] - baked.lower[mid]) * D);
      for (let i = 0; i < LID_AZ.length; i++) {
        if (Math.abs(LID_AZ[i]) > 0.5) continue;
        expect(Math.abs(now.upper[i] * D - at(LID_AZ[i], true)), `upper ${LID_AZ[i]}`).toBeLessThan(7);
        expect(Math.abs(now.lower[i] * D - at(LID_AZ[i], false)), `lower ${LID_AZ[i]}`).toBeLessThan(7);
      }
      // The iris reaches about 28 degrees from the pupil: the upper lid cuts it, the lower one touches it.
      expect(at(0, true)).toBeLessThan(26);
      expect(at(0, false)).toBeGreaterThan(-30);
    });

    it(`${sex}: the eyeball stays inside the lids`, () => {
      const [c] = f.centers;
      for (const v of f.fit.lids.keys()) {
        const p = f.lods[0].position.subarray(v * 3, v * 3 + 3);
        if (p[0] < 0) continue;
        expect(Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2])).toBeGreaterThan(f.fit.eyeR * 0.96);
      }
      expect(f.fit.eyeR).toBeLessThan(f.eyeR);
    });

    it(`${sex}: the lips are closed, where the sculpt had them parted`, () => {
      const { mouth } = f.fit;
      const holes = (p: typeof f.lods[0]) => {
        const depth = rayDepth(p, loadIndex(sex), (x, y, z) => Math.abs(x) < 0.05 && Math.abs(y - mouth.y) < 0.03 && z > mouth.z - 0.06);
        let n = 0;
        for (let x = -0.014; x <= 0.014; x += 0.002) for (let y = mouth.y - 0.009; y <= mouth.y + 0.009; y += 0.00025) if (depth(x, y) < mouth.z - 0.018) n++;
        return n;
      };
      const before = holes(loadBody(sex));
      expect(before).toBeGreaterThan(60);
      // What is left is slivers of a quarter millimetre, dark as a mouth's line is.
      expect(holes(f.lods[0])).toBeLessThan(before * 0.2);
    });

    it(`${sex}: the jaw takes the lower lip and leaves the upper one, though they touch`, () => {
      const jaw = measureJaw(f.lods[0], headMeasureOf(f.lods[0], sex), f.fit);
      let lower = 0;
      for (const v of f.fit.lowerLip) if (Math.abs(f.lods[0].position[v * 3]) < 0.008) lower = Math.max(lower, jaw.weights.get(v) ?? 0);
      expect(lower).toBeGreaterThan(0.8);
      const p = f.lods[0].position;
      for (const v of jaw.weights.keys()) {
        if (f.fit.lowerLip.has(v)) continue;
        // Nothing else at the mouth's height or above it hangs from the jaw in front.
        if (p[v * 3 + 2] > f.fit.mouth.z - 0.02 && Math.abs(p[v * 3]) < 0.015) expect(p[v * 3 + 1]).toBeLessThan(f.fit.mouth.y + 0.001);
      }
    });
  }

  it('the lids meet low on the eye', () => {
    expect(LID_MEET).toBeGreaterThan(0);
    expect(LID_MEET).toBeLessThan(0.5);
  });
});
