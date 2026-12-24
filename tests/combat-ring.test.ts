/** The ring round a street fight: people who stop stay while it lasts, take sides, shout, and throw their shopping. */
import { describe, expect, it } from 'vitest';
import { npcHarness } from './npc-harness';
import { lob, RING, shoutFor } from '../src/combat/ring';
import { barkLines } from '../src/npc/barks';

describe('the ring round a fight', () => {
  it('a watcher stays, facing it, as long as the fight goes on, and goes about their day after it', async () => {
    const h = await npcHarness({ hour: 10 });
    h.walk(0, 0, 0, 0);
    h.run(0.2);
    let w = null;
    for (let i = 0; i < 40 && !w; i++) {
      const n = h.pop.spawnAmbient('citizen', 7, 0)!;
      h.pop.alarm(0, 0, 16, 'fight', null);
      if (n.brain?.task?.kind === 'gawk') w = n;
      else h.pop.despawn(n);
    }
    expect(w).not.toBeNull();
    for (let i = 0; i < 60; i++) {
      h.run(0.5);
      h.pop.alarm(0, 0, 16, 'fight', null);
      expect(w!.brain!.isWatching(), `at ${i / 2} s`).toBe(true);
    }
    const d = Math.hypot(w!.position.x, w!.position.z);
    expect(d).toBeGreaterThan(4.5);
    expect(d).toBeLessThan(12);
    h.run(6);
    expect(w!.brain!.isWatching()).toBe(false);
  });

  it('whoever threw their basket walks into the fight to get it back', async () => {
    const h = await npcHarness({ hour: 10 });
    h.walk(0, 0, 0, 0);
    h.run(0.2);
    let w = null;
    for (let i = 0; i < 200 && !w; i++) {
      const n = h.pop.spawnAmbient('farmer', 7, 0)!;
      h.pop.alarm(0, 0, 16, 'fight', null);
      if (n.brain?.task?.kind === 'gawk' && n.prop?.kind === 'basket') w = n;
      else h.pop.despawn(n);
    }
    expect(w).not.toBeNull();
    h.pop.loads.detach(w!, { recover: true, kick: { x: -4, y: 1, z: 0 } });
    w!.brain!.threw();
    expect(w!.prop).toBeNull();
    let fetched = false;
    for (let i = 0; i < 60 && !fetched; i++) {
      h.run(0.5);
      h.pop.alarm(0, 0, 16, 'fight', null);
      fetched = !!w!.prop && !w!.lostLoad;
    }
    expect(fetched).toBe(true);
  });

  it('shouts for its own man and at him', () => {
    expect(shoutFor('player', 'foe')).toBe('cheer');
    expect(shoutFor('player', 'player')).toBe('jeer');
    expect(shoutFor('foe', 'player')).toBe('cheer');
    expect(shoutFor('foe', 'foe')).toBe('jeer');
    for (const kind of ['cheer', 'jeer', 'floored', 'throws'] as const) expect(barkLines({ kind, table: 'citizen' }).length).toBeGreaterThan(2);
  });

  it('what is thrown comes down where it was meant to', () => {
    const [a, b] = [{ x: 0, y: 1.9, z: 0 }, { x: 6, y: 1.1, z: -4 }];
    const v = lob(a, b, RING.flight);
    const t = RING.flight;
    expect(a.x + v.x * t).toBeCloseTo(b.x);
    expect(a.y + v.y * t - 0.5 * 9.81 * t * t).toBeCloseTo(b.y);
    expect(a.z + v.z * t).toBeCloseTo(b.z);
  });
});
