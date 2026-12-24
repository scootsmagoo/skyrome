/** People clear a space round a fight: whoever stopped to watch steps back when it comes to them, and the one a stray blow caught runs. */
import { describe, expect, it } from 'vitest';
import { npcHarness } from './npc-harness';

const near = (n: { position: { x: number; z: number } }, x: number, z: number) => Math.hypot(n.position.x - x, n.position.z - z);

describe('room for a fight', () => {
  it('a watcher keeps watching from a distance, and runs when the fight comes close', async () => {
    const h = await npcHarness({ hour: 10 });
    h.walk(0, 0, 0, 0);
    h.run(0.2);
    let watcher = null;
    for (let i = 0; i < 40 && !watcher; i++) {
      const n = h.pop.spawnAmbient('citizen', 8, 0)!;
      h.pop.alarm(0, 0, 16, 'fight', null);
      if (n.brain?.task?.kind === 'gawk') watcher = n;
      else h.pop.despawn(n);
    }
    expect(watcher).not.toBeNull();
    const w = watcher!;
    h.pop.alarm(0, 0, 16, 'fight', null);
    expect(w.brain?.task?.kind).toBe('gawk');
    // It comes a little too near: they step back and go on watching.
    h.pop.alarm(w.position.x - 4, w.position.z, 16, 'fight', null);
    expect(w.brain?.isWatching()).toBe(true);
    expect(w.brain!.task!.x).toBeGreaterThan(w.position.x);
    // The fight moves right up to them, within the six seconds they ignore a repeated alarm.
    h.pop.alarm(w.position.x - 1.5, w.position.z, 16, 'fight', null);
    expect(w.brain?.task?.kind).toBe('flee');
  });

  it('someone caught by a stray blow runs from it at once', async () => {
    const h = await npcHarness({ hour: 10 });
    h.walk(0, 0, 0, 0);
    h.run(0.2);
    const n = h.pop.spawnAmbient('citizen', 1.5, 0)!;
    h.game.events.emit('combat:graze', { attackerId: 'player', victimId: n.id });
    expect(n.brain?.task?.kind).toBe('flee');
    h.run(5);
    expect(near(n, 0, 0)).toBeGreaterThan(8);
  });

  it('a second watchman joins the first against the thief, not against the first', async () => {
    const h = await npcHarness({ hour: 10 });
    h.walk(0, 0, 0, 0);
    h.run(0.2);
    const [one, two] = [h.pop.spawnAmbient('soldier', 6, 0)!, h.pop.spawnAmbient('soldier', 6, 5)!];
    const thief = h.pop.spawnAmbient('citizen', 7.5, 0)!;
    const fighting = new Set<unknown>([one, thief]);
    const engaged: [unknown, unknown][] = [];
    (h.game as unknown as { combat: unknown }).combat = {
      isInCombat: (a: unknown) => fighting.has(a), holds: (a: unknown) => fighting.has(a), playerAggressor: false,
      engage: (a: unknown, b: unknown) => void engaged.push([a, b]),
    };
    h.run(1);
    expect(engaged.length).toBeGreaterThan(0);
    expect(engaged.some(([a]) => a === two)).toBe(true);
    for (const [, b] of engaged) expect(b === thief).toBe(true);
  });
});
