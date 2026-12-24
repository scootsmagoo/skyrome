/**
 * Chapter 3, the chase after the rite (src/content/twin-chase.ts): caught, seen to his door, lost, the pot on
 * the run, and a load in the middle. (Without a street the figure is gone in 8 s: content-quests.test.ts.)
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installRpg } from '../src/rpg/install';
import { MemoryStorage } from '../src/save/storage';
import { thingPlaced } from '../src/quests/play';
import { fakeGame } from './rpg-fakes';
import { street } from './street-fakes';

const Q = 'mq-03-lemuria';
const HE = 'npc-gemellus';

let errors: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  vi.useFakeTimers();
  errors = vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'info').mockImplementation(() => {});
});
afterEach(() => {
  const logged = errors.mock.calls.map((c: unknown[]) => String(c[0]));
  vi.useRealTimers();
  vi.restoreAllMocks();
  expect(logged.filter((m: string) => /^\[(quests|dialogue|content)\]/.test(m))).toEqual([]);
});

function world() {
  const fg = fakeGame();
  const rpg = installRpg(fg.game, { storage: new MemoryStorage(), background: 'civis-suburanus' });
  rpg.quests.restore({});
  const s = street(fg);
  const house = rpg.locations.get('insula-mariorum')!.position;
  s.player.position.set(house.x + 2, 0, house.z + 1);
  s.run(1);
  rpg.quests.start(Q);
  rpg.quests.setStage(Q, 'rite');
  s.game.time.advanceHours((23.5 - s.game.time.hour + 24) % 24);
  const run = (sec: number, each?: (t: number) => void | boolean) =>
    s.run(sec, (t) => {
      vi.advanceTimersByTime(50);
      return each?.(t);
    });
  const st = () => rpg.quests.state(Q)!;
  /** Three bangs on the pot, and he is at the corner. */
  const toCorner = () => {
    run(19);
    for (let i = 0; i < 3; i++) {
      s.game.events.emit('content:interact', { id: 'mq03-pot' });
      run(i < 2 ? 2.5 : 0.3);
    }
  };
  /** After him at `v` m/s. */
  const after = (v: number, sec: number, each?: (t: number) => void | boolean) =>
    run(sec, (t) => {
      const b = s.bodies.get(HE);
      if (b) {
        const dx = b.position.x - s.player.position.x;
        const dz = b.position.z - s.player.position.z;
        const d = Math.hypot(dx, dz) || 1;
        const go = Math.min(Math.max(0, d - 0.8), v * 0.05);
        s.player.position.set(s.player.position.x + (dx / d) * go, 0, s.player.position.z + (dz / d) * go);
      }
      return each?.(t);
    });
  return { ...fg, ...s, rpg, run, st, toCorner, after };
}

describe('Beans for the Dead: the man in the brown cloak', () => {
  it('he runs at the third bang, and the objective is to go after him', () => {
    const w = world();
    w.toCorner();
    expect(w.st().stage).toBe('rite');
    expect(w.st().objectives.wait.done).toBe(true);
    expect(w.st().objectives.chase).toMatchObject({ revealed: true, done: false });
    const a = w.bodies.get(HE)!.position.clone();
    w.run(0.5);
    // He is in the player's view, wherever they were looking.
    const yaw = (w.game.player as { yaw: number }).yaw;
    const he = w.bodies.get(HE)!.position;
    expect(Math.cos(yaw - Math.atan2(-(he.x - w.player.position.x), -(he.z - w.player.position.z)))).toBeGreaterThan(0.98);
    w.run(1.5);
    expect(w.bodies.get(HE)!.position.distanceTo(a)).toBeGreaterThan(8);
  });

  it('caught: a word in the road, and the clues are not needed', () => {
    const w = world();
    w.toCorner();
    w.after(7, 60, () => !w.rpg.dialogue.active);
    expect(w.rpg.dialogue.view?.text).toContain('it’s Festus');
    let v = w.rpg.dialogue.view;
    while (v && !v.choices.length && v.canContinue) v = w.rpg.dialogue.advance();
    v = w.rpg.dialogue.choose(v!.choices.findIndex((c) => c.text.includes('pot')));
    while (v && v.canContinue) v = w.rpg.dialogue.advance();
    if (w.rpg.dialogue.active) w.rpg.dialogue.end();
    expect(w.st().stage).toBe('gemellus');
    expect(thingPlaced('mq03-lentils')).toBe(false);
  });

  it('caught from behind: he is pulled round, and the player looks him in the face', () => {
    const w = world();
    w.toCorner();
    w.after(7, 60, () => {
      if (w.rpg.dialogue.active) return false;
      (w.game.player as { yaw: number }).yaw = 0.4;
    });
    const he = w.bodies.get(HE)!;
    const dx = he.position.x - w.player.position.x;
    const dz = he.position.z - w.player.position.z;
    const yaw = (w.game.player as { yaw: number }).yaw;
    // (yaw 0 looks along −z)
    expect(Math.cos(yaw - Math.atan2(-dx, -dz))).toBeGreaterThan(0.99);
    expect(Math.cos(he.heading - Math.atan2(-dx, -dz))).toBeGreaterThan(0.99);
    expect(w.rpg.dialogue.view?.look).toBe(HE);
  });

  it('followed at a run: a mule stops him, and the player sees which door', () => {
    const w = world();
    w.toCorner();
    let stood = 0;
    w.after(4.3, 90, () => {
      if (!w.bodies.get(HE)!.mover.active) stood += 0.05;
      return w.st().stage === 'rite' && !w.rpg.dialogue.active;
    });
    expect(w.said).toContain('I’m sorry. Excuse me. I’m so sorry.');
    expect(stood).toBeGreaterThan(2.5);
    // (a straight street here: at a run he is either caught at the mule or seen to his door)
    expect(['caught', 'door']).toContain(w.st().vars.chase);
  });

  it('left to run: the clues at the house are to be found as ever', () => {
    const w = world();
    w.toCorner();
    w.run(40, () => w.st().stage === 'rite');
    expect(w.st().vars.chase).toBe('away');
    expect(w.st().stage).toBe('clues');
    expect(w.st().objectives.clues.done).toBe(false);
  });

  it('the pot on the run stops him for a moment', () => {
    const w = world();
    w.toCorner();
    w.after(7.4, 5); // near enough for him to hear it behind him
    expect(w.bodies.get(HE)!.mover.active).toBe(true);
    w.game.events.emit('content:interact', { id: 'mq03-pot' });
    expect(w.bodies.get(HE)!.mover.active).toBe(false);
    expect(w.said).toContain('Please don’t do that!');
    w.run(1.5);
    expect(w.bodies.get(HE)!.mover.active).toBe(true);
  });

  it('after a load in the middle he has got away', () => {
    const w = world();
    w.toCorner();
    w.after(4, 3);
    const saved = JSON.parse(JSON.stringify(w.rpg.quests.serialize()));
    w.rpg.quests.restore(saved);
    w.game.events.emit('save:loaded', { slot: 'a', meta: {} as never });
    expect(w.st().stage).toBe('clues');
    expect(w.st().vars.chase).toBe('away');
    w.run(20);
    expect(w.st().stage).toBe('clues');
  });
});
