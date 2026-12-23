import { describe, expect, it } from 'vitest';
import { GROIN, groinFront, MARK_MAX, skinMarks, smoothGroin } from './bodyFit';
import { refRig } from './refs';
import { loadBody, loadIndex } from './head/testBody';

describe('repairs of the baked bodies', () => {
  it('the male groin is drawn in on every LOD, and nothing else moves', () => {
    for (const lod of [0, 1, 2]) {
      const src = loadBody('male', lod);
      const b = { ...src, position: src.position.slice(), normal: src.normal.slice() };
      expect(smoothGroin(b, loadIndex('male', lod))).toBeGreaterThan(3);
      for (let v = 0; v < b.position.length / 3; v++) {
        const [x, y, z] = b.position.subarray(v * 3, v * 3 + 3);
        if (z !== src.position[v * 3 + 2]) {
          expect(Math.abs(x)).toBeLessThan(GROIN.half);
          expect(z).toBeLessThan(src.position[v * 3 + 2]);
          expect(Math.hypot(...b.normal.subarray(v * 3, v * 3 + 3))).toBeCloseTo(1, 4);
        }
        if (Math.abs(x) < 0.05 && y > GROIN.bottom + 0.02 && y < GROIN.top - 0.05 && z > 0.03) expect(z).toBeLessThan(groinFront(x, y) + 1e-4);
      }
    }
  });

  for (const sex of ['male', 'female'] as const)
    it(`${sex}: the marks: the arm's ring without its baked relief, blood at the elbows and hands, the face untouched`, () => {
      const b = loadBody(sex);
      const m = skinMarks(sex, b, refRig(sex));
      const y = sex === 'male' ? 1.216 : 1.146;
      let ring = 0;
      let warm = 0;
      for (let v = 0; v < m.length; v++) {
        expect(Math.abs(m[v])).toBeLessThanOrEqual(MARK_MAX + 1e-6);
        const p = b.position.subarray(v * 3, v * 3 + 3);
        if (Math.abs(p[0]) > 0.16 && Math.abs(p[1] - y) < 0.02) {
          expect(m[v]).toBeCloseTo(MARK_MAX, 5);
          ring++;
        }
        if (m[v] < -0.1) warm++;
        if (p[1] > y + 0.2) expect(Math.abs(m[v])).toBe(0);
      }
      expect(ring).toBeGreaterThan(10);
      expect(warm).toBeGreaterThan(100);
    });
});
