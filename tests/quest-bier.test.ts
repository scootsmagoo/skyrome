/**
 * Festus carried (src/content/bier-carry.ts): it goes when the player walks and stops when they stop, a hurry over
 * uneven paving is remarked on, and past the oxen the back corner has to be taken over to the left.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Object3D, Vector3 } from 'three';
import type { Game } from '../src/core/Game';
import { carryBier, carrying, dropBier } from '../src/content/bier-carry';
import { FUNUS_BIER, type Funus } from '../src/content/funus';
import { installRpg } from '../src/rpg/install';
import { MemoryStorage } from '../src/save/storage';
import { fakeGame } from './rpg-fakes';
import { street } from './street-fakes';

const fly = function (this: { position: Vector3 }, v: { x: number; y: number; z: number }, dt: number) {
  this.position.set(this.position.x + v.x * dt, this.position.y + v.y * dt, this.position.z + v.z * dt);
};

let s: ReturnType<typeof street>;
let bier: Object3D;
let funus: Funus;
let keys: { x: number; z: number; sprint: boolean };

beforeEach(() => {
  const fg = fakeGame();
  installRpg(fg.game, { storage: new MemoryStorage(), background: 'civis-suburanus' });
  s = street(fg);
  keys = { x: 0, z: 0, sprint: false };
  bier = new Object3D();
  funus = { carried: () => bier } as unknown as Funus;
  for (const id of ['npc-marius-fuscus', 'npc-gemellus', 'npc-mardonius', 'npc-helpis', 'npc-dromo']) Object.assign(s.make(id, 0, 9), { fly });
  s.player.position.set(-1.6, 0, 9.4);
  Object.assign(s.player, { fly, canMove: true, yaw: 0, pitch: 0 });
  Object.assign(s.game, {
    landmarks: { get: (id: string) => (id === 'porta-capena' ? { position: new Vector3(), rotationY: 0 } : undefined), values: () => [] },
    actors: { get: (id: string) => s.bodies.get(id) },
    input: { moveAxes: () => ({ x: keys.x, z: keys.z }), down: (a: string) => a === 'sprint' && keys.sprint, pressed: () => false },
    interactions: { add: () => () => {}, items: [], only: null },
  });
});
afterEach(() => dropBier());

const me = () => s.player as unknown as { canMove: boolean; position: Vector3; yaw: number };

describe('Festus’s bier', () => {
  it('goes when the player walks, stops when they stop, and is through the gate at the end', () => {
    let there = 0;
    expect(carryBier(s.game as Game, funus, 'in', () => there++)).toBe(true);
    expect(me().canMove).toBe(false);
    s.run(4);
    // Up on four shoulders, and nobody has moved off.
    expect(bier.position.y).toBeCloseTo(FUNUS_BIER.arch.height, 1);
    const z0 = bier.position.z;
    s.run(5.5);
    expect(bier.position.z).toBeCloseTo(z0, 1);
    expect(s.said).toContain('What have we stopped for?');
    keys.z = -1;
    s.run(4);
    expect(bier.position.z).toBeLessThan(z0 - 2.5);
    expect(s.said).toContain('Step!');
    keys.z = 0;
    s.run(1.5);
    const z1 = bier.position.z;
    s.run(1);
    expect(bier.position.z).toBeCloseTo(z1, 2);
    keys.z = -1;
    s.run(20, () => (there ? false : undefined));
    expect(there).toBe(1);
    expect(bier.position.z).toBeCloseTo(FUNUS_BIER.arch.z, 1);
    // The player's own corner: behind the bier on the left; and they can walk again.
    expect(me().position.x).toBeLessThan(bier.position.x - 0.3);
    expect(me().position.z).toBeGreaterThan(bier.position.z + 1);
    expect(me().canMove).toBe(true);
    expect(carrying(s.game as Game)).toBe(false);
    expect((s.game as Game).interactions.only).toBeNull();
    // At a walk nobody has complained.
    expect(s.said).not.toContain('He’s not in a hurry.');
  });

  it('people in the way step aside, and are let go afterwards', () => {
    let there = false;
    const idler = s.make('cit-1', 0.1, 2);
    idler.ambient = true;
    const let_go: string[] = [];
    Object.assign((s.game as Game).population as object, { undirect: (n: { id: string }) => void let_go.push(n.id) });
    carryBier(s.game as Game, funus, 'in', () => (there = true));
    s.run(4);
    keys.z = -1;
    s.run(20, () => (there ? false : undefined));
    expect(Math.abs(idler.position.x)).toBeGreaterThan(1.3);
    expect(let_go).toEqual(['cit-1']);
  });

  it('in a hurry the steps are felt', () => {
    let there = false;
    carryBier(s.game as Game, funus, 'in', () => (there = true));
    s.run(4);
    Object.assign(keys, { z: -1, sprint: true });
    s.run(20, () => (there ? false : undefined));
    expect(there).toBe(true);
    expect(s.said).toEqual(expect.arrayContaining(['He’s not in a hurry.', 'That was the nail.', 'Level! I said level!']));
  });

  it('past the oxen it sticks until the back is taken over to the left', () => {
    let there = false;
    carryBier(s.game as Game, funus, 'left', () => (there = true));
    s.run(0.5);
    keys.z = -1;
    s.run(2.8);
    expect(s.said).toContain('Left. More left, you’ve got him by the ear.');
    const z = bier.position.z;
    expect(z).toBeGreaterThan(-6.6);
    keys.x = -1;
    s.run(20, () => (there ? false : undefined));
    expect(there).toBe(true);
    expect(bier.position.z).toBeLessThan(-13);
  });

  it('and somebody who only pushes is brought past all the same', () => {
    let there = false;
    carryBier(s.game as Game, funus, 'left', () => (there = true));
    keys.z = -1;
    s.run(30, () => (there ? false : undefined));
    expect(there).toBe(true);
  });

  it('without a gate it says no, and nobody is held', () => {
    Object.assign(s.game, { landmarks: { get: () => undefined, values: () => [] } });
    expect(carryBier(s.game as Game, funus, 'in', () => {})).toBe(false);
    expect(me().canMove).toBe(true);
  });
});
