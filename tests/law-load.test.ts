/** The watch (game/law.ts) after a load: nothing of the old game follows the player into the new one. */
import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { EventBus, type GameEvents } from '../src/core/Events';
import type { Game } from '../src/core/Game';
import { LawSystem } from '../src/game/law';

describe('the watch and a loaded game', () => {
  it('a guard on his way is forgotten (no fine for running), and so are the blows struck', () => {
    const events = new EventBus<GameEvents>();
    let fled = 0;
    const crimes: string[] = [];
    const guard = { id: 'g', name: 'Vigil', position: new Vector3(5, 0, 0), dead: false, isFighting: () => false, talking: false };
    const player = { id: 'player', position: new Vector3() };
    const game = {
      events, player, elapsed: 0, paused: false, ui: {},
      population: { near: (p: Vector3, r: number, f: (g: unknown) => boolean) => (guard.position.distanceTo(p) < r && f(guard) ? [guard] : []), isGuard: () => true, direct: () => true, undirect: () => {}, witnesses: () => [], alarm: () => {} },
      crime: { guardResponse: () => 'arrest', totalBounty: () => 40, flee: () => fled++, commit: (c: string) => crimes.push(c) },
      combat: { active: false, core: { get: () => undefined } },
      physics: { raycast: () => null },
      actors: { get: () => undefined },
    };
    const law = new LawSystem(game as unknown as Game, { playing: () => true, releaseFromCarcer: () => {} });
    const step = (s: number) => {
      for (let i = 0; i < s * 60; i++) {
        game.elapsed += 1 / 60;
        law.lateUpdate(1 / 60);
      }
    };
    const hit = () => events.emit('combat:assault', { attackerId: 'player', victimId: 'npc-x' } as never);
    step(1); // the guard calls out
    hit();
    player.position.set(300, 0, 300); // where the loaded game stands
    events.emit('game:started', { kind: 'load' });
    step(1);
    expect(fled).toBe(0);
    hit();
    expect(crimes).toEqual(['vis', 'vis']);
  });
});
