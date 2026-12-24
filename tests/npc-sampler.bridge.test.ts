/**
 * The planner's floor on a bridge is its deck, not the river bed under it (physicsSampler `deck`, bridgeFloor): the
 * route to the Tiber Island was drawn, and walked, along the bottom of the Tiber.
 */
import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import type { CellSample } from '../src/ai/life/navgrid';
import { PhysicsCellSampler } from '../src/ai/life/physicsSampler';
import { initPhysics, Physics } from '../src/core/Physics';
import { bridgeFloor } from '../src/world/bridges';

const BED = 1.2;
const DECK = 9;
/** A bridge along +x from 0 to 20, 3.3 m between the parapets, its ramps 5 m longer at both ends. */
const bridge = {
  a: { x: 0, z: 0 }, b: { x: 20, z: 0 }, half: 1.65,
  layout: { start: -5, end: 25, deck: [[-5, DECK], [25, DECK]] as [number, number][] },
} as unknown as Parameters<typeof bridgeFloor>[0] extends Iterable<infer B> ? B : never;

describe('a bridge in the nav grid', () => {
  let physics: Physics;
  beforeAll(async () => {
    await initPhysics();
    physics = new Physics();
    physics.addHeightfield(-20, -20, 60, 40, 60, 40, new Array(61 * 41).fill(BED));
    physics.addOrientedBox({ x: 10, y: DECK - 0.3, z: 0 }, { x: 15, y: 0.3, z: 2 }, new THREE.Quaternion());
    // Something as high as a parapet's coping in the middle of the way at x 15.
    physics.addOrientedBox({ x: 15.5, y: DECK + 0.75, z: 0 }, { x: 0.5, y: 0.75, z: 2 }, new THREE.Quaternion());
    physics.step(1 / 60);
  });
  const at = (deck: ((x: number, z: number) => number | null) | undefined, x: number, z: number) => {
    const out: CellSample = { h: NaN, walkable: false };
    new PhysicsCellSampler(physics, { refHeight: () => BED, deck }).sample(x, z, out);
    return out;
  };

  it('knows where the deck is, ramps included, and where it is not', () => {
    expect(bridgeFloor([bridge], 10, 1)).toBe(DECK);
    expect(bridgeFloor([bridge], -4, 0)).toBe(DECK);
    expect(bridgeFloor([bridge], 10, 2)).toBeNull();
    expect(bridgeFloor([bridge], 26, 0)).toBeNull();
  });

  it('stands on the deck over the river, and on the bed beside it', () => {
    const deck = (x: number, z: number) => bridgeFloor([bridge], x, z);
    expect(at(undefined, 5.5, 0.5).h).toBeCloseTo(BED, 1);
    const on = at(deck, 5.5, 0.5);
    expect(on.h).toBeCloseTo(DECK, 1);
    expect(on.walkable).toBe(true);
    expect(at(deck, 5.5, 6.5).h).toBeCloseTo(BED, 1);
    // What stands on the deck still blocks it.
    expect(at(deck, 15.5, 0.5).walkable).toBe(false);
  });
});
