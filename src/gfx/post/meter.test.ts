import { describe, expect, it } from 'vitest';
import { meterFor } from './meter';

const at = (d: number, i = 0) => ({ ...meterFor(d, i) });

describe('the eye (meterFor)', () => {
  it('opens for a shaded lane by day and never closes on sunlit marble', () => {
    expect(at(1).up).toBeGreaterThan(1);
    expect(at(1).down).toBe(0);
  });
  it('leaves night dark: a lower aim and a smaller reach', () => {
    expect(at(0).target).toBeLessThan(at(1).target - 1);
    expect(at(0).up).toBeLessThan(at(1).up);
  });
  it('does less in rooms, which have an exposure of their own', () => {
    expect(at(1, 1).up).toBeLessThan(at(1, 0).up);
    expect(at(0, 1).up).toBeLessThanOrEqual(at(0, 0).up);
  });
  it('changes evenly from day to night', () => {
    let last = at(0);
    for (let d = 0.05; d <= 1.0001; d += 0.05) {
      const m = at(d);
      expect(m.target).toBeGreaterThanOrEqual(last.target);
      expect(m.up).toBeGreaterThanOrEqual(last.up);
      expect(m.up - last.up).toBeLessThan(0.1);
      last = m;
    }
  });
});
