/** Nobody walls up a bridge: the wall that closes the bank's block lets the ramp through (src/world/city/ramps.ts). */
import { describe, expect, it } from 'vitest';
import type { FrontWall } from '../src/arch/fabric/ring';
import { RAMPS, throughWalls } from '../src/world/city/ramps';

const wall = (a: [number, number], b: [number, number]): FrontWall => ({ a, b, gate: true, seed: 1, run: 1 });

describe('a wall across a bridge ramp', () => {
  // The Fabrician Bridge, 8 m down its ramp on the Campus side, where the wall stood.
  const r = RAMPS.find((q) => Math.hypot(q.x + 291.6, q.z - 84.6) < 0.1)!;
  const at = (u: number, v: number): [number, number] => [r.x + r.ux * u - r.uz * v, r.z + r.uz * u + r.ux * v];

  it('is cut where the ramp goes through, and stands on both sides of it', () => {
    const cut = throughWalls([wall(at(-8, -10), at(-6, 9))]);
    expect(cut).toHaveLength(2);
    const v = (p: readonly number[]) => (p[1] - r.z) * r.ux - (p[0] - r.x) * r.uz;
    expect(v(cut[0].a)).toBeCloseTo(-10, 5);
    expect(v(cut[0].b)).toBeCloseTo(-r.half, 5);
    expect(v(cut[1].a)).toBeCloseTo(r.half, 5);
    expect(v(cut[1].b)).toBeCloseTo(9, 5);
  });

  it('is left alone beside the ramp and beyond its foot', () => {
    const beside = wall(at(-10, 4), at(20, 4)), beyond = wall(at(-16, -9), at(-16, 9));
    expect(throughWalls([beside, beyond])).toEqual([beside, beyond]);
  });
});
