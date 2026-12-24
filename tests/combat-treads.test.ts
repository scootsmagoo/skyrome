/** Stairs indoors (src/ai/combat/treads.ts): the insula stair's 17 risers are a way up, a wall is not. */
import { beforeAll, describe, expect, it } from 'vitest';
import { climbs, type Feeler } from '../src/ai/combat/treads';
import { initPhysics, Layer, Physics } from '../src/core/Physics';

const RISE = 0.19;
const RUN = 0.27;
const N = 17;

function flight(wallAt?: number) {
  const p = new Physics();
  p.addBox({ x: 0, y: -0.1, z: 0 }, { x: 1, y: 0.1, z: 3.2 });
  for (let i = 0; i < N; i++) {
    const h = (i + 1) * RISE;
    p.addBox({ x: 0, y: h / 2, z: 3.2 + (i + 0.5) * RUN }, { x: 0.75, y: h / 2, z: RUN / 2 });
  }
  const top = 3.2 + N * RUN;
  p.addBox({ x: 0, y: (N * RISE) / 2, z: top + 1 }, { x: 1, y: (N * RISE) / 2, z: 1 });
  if (wallAt !== undefined) p.addBox({ x: 0, y: 3, z: wallAt }, { x: 1, y: 3, z: 0.1 });
  p.step(1 / 60);
  const f: Feeler = {
    ahead: (x, y, z, dx, dz, len) => !!p.raycast({ x, y, z }, { x: dx, y: 0, z: dz }, len, Layer.World),
    below: (x, y, z, len) => p.raycast({ x, y, z }, { x: 0, y: -1, z: 0 }, len, Layer.World)?.point.y ?? null,
  };
  return { f, top };
}

describe('treads', () => {
  beforeAll(initPhysics);

  it('a flight of stairs is a way up, and down', () => {
    const { f, top } = flight();
    expect(climbs(f, 0, 1.2, 0, 1, 7.3, 0.03)).toBe(true);
    expect(climbs(f, 0, top + 0.5, 0, -1, 6, N * RISE + 0.03)).toBe(true);
  });

  it('a wall across it is not, nor the edge of the landing', () => {
    const { f } = flight(5);
    expect(climbs(f, 0, 1.2, 0, 1, 7.3, 0.03)).toBe(false);
    const open = flight();
    expect(climbs(open.f, 0, open.top + 1.5, 0, 1, 2, N * RISE + 0.03)).toBe(false);
  });
});
