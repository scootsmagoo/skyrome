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
    // The fight moves right up to them, within the six seconds they ignore a repeated alarm.
    h.pop.alarm(w.position.x - 2, w.position.z, 16, 'fight', null);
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
});
