/**
 * The knife-men on the Column's stair (mq-04), on the real stair with the real Actor bodies: the newel stands between
 * two men a third of a turn apart, a metre and a half off and a metre up, and no blow of either gets past it. He comes
 * round it and fights; he doesn't stand there at full health (the story bot found him so for up to 45 s).
 */
import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { Actor } from '../src/actors/Actor';
import { ActorBody } from '../src/combat/adapters';
import type { CombatEnv } from '../src/combat/CombatCore';
import { HEIGHT } from '../src/combat/geometry';
import { alongLine, lineOfSight, navProbe } from '../src/combat/navProbe';
import { DACIAN_KNIFE_PROFILE } from '../src/content/profiles';
import type { Game } from '../src/core/Game';
import { initPhysics, Layer } from '../src/core/Physics';
import { MeshBuilder } from '../src/gfx/MeshBuilder';
import { dunColumna } from '../src/world/interiors/columna';
import type { Vec3 } from '../src/world/interiors/types';
import { addColliders, makeWorld } from './arch.walker';
import { addNpc, addPlayer, fakeEnv, makeCore } from './combat-fakes';

const DT = 1 / 60;
const line = (): Vec3[] => (typeof dunColumna.route === 'function' ? dunColumna.route() : (dunColumna.route ?? []));
const LANDING = 11.9;

/** The first knife-man on his landing, the player `treads` along the stair from him (− = below); seconds to the first blow that hurts. */
function meet(treads: number, seed: number, o: { pushes?: boolean } = {}) {
  const w = makeWorld(false);
  const built = dunColumna.build({ game: {} as Game, builder: () => new MeshBuilder() });
  addColliders(w.physics, { colliders: built.colliders } as MeshBuilder);
  const route = line();
  const game = Object.assign(w.game, { interiors: { current: () => 'dun-columna', routeWorld: () => route } });
  let a = seed * 7919 + 1;
  const rng = () => ((a = (a * 16807) % 2147483647) - 1) / 2147483646;
  const env: CombatEnv = { ...fakeEnv(rng), lineOfSight: (p, q) => lineOfSight(game, p, q), nav: navProbe(game) };
  let blood = Infinity;
  let by = '';
  env.emit = ((type: string, e: { attackerId: string; damage: number; blocked: boolean }) => {
    if (type === 'combat:hit' && e.damage > 0 && !e.blocked && blood === Infinity) (blood = core.now), (by = e.attackerId);
  }) as CombatEnv['emit'];
  const core = makeCore(env);
  const spot = built.spots.find((s) => s.id === 'landing-1')!.position;
  const at = route.reduce((b, p, i) => (Math.hypot(p.x - spot.x, p.y - spot.y, p.z - spot.z) < Math.hypot(route[b].x - spot.x, route[b].y - spot.y, route[b].z - spot.z) ? i : b), 0);
  const p0 = route[at + treads];
  const body = (id: string, p: Vec3, layer: number) => new ActorBody(new Actor(game, { id, position: { x: p.x, y: p.y + 0.05, z: p.z }, layer }));
  const player = addPlayer(core, {});
  (player as { body: unknown }).body = body('player', p0, Layer.Player);
  const foe = addNpc(core, 'mq04-dacian-a', DACIAN_KNIFE_PROFILE, { ai: true, rng });
  (foe as { body: unknown }).body = body('mq04-dacian-a', spot, Layer.Npc);
  core.setHostile('hostile', 'player');
  core.aggro.set(foe.id, 6);
  core.hearing.set(foe.id, 6);
  let held = 0;
  let worst = 0;
  for (let i = 0; i < 60 * 20 && blood === Infinity; i++) {
    const dx = foe.position.x - player.position.x;
    const dz = foe.position.z - player.position.z;
    const d = Math.hypot(dx, dz);
    player.body.heading = Math.atan2(dx, dz);
    // The bot's way: the forward key held down at the man, post or no post.
    player.body.move(o.pushes && d > 1.1 ? { x: (dx / d) * 3, z: (dz / d) * 3 } : { x: 0, z: 0 }, DT);
    core.fixedStep(DT);
    w.physics.step(DT);
    const out = foe.target === player && (!lineOfSight(game, foe, player) || Math.abs(foe.position.y - player.position.y) > HEIGHT.blade);
    held = out ? held + DT : 0;
    worst = Math.max(worst, held);
  }
  return { blood, by, worst, y: foe.position.y };
}

describe('a fight on a winding stair', () => {
  beforeAll(initPhysics);

  it('the landing is where these tests think it is', () => {
    expect(dunColumna.build({ game: {} as Game, builder: () => new MeshBuilder() }).spots.find((s) => s.id === 'landing-1')!.position.y).toBeCloseTo(LANDING, 0);
  });

  for (const pushes of [false, true])
    it(`he comes round the newel to a player ${pushes ? 'who pushes at him' : 'who stands'}, above or below, and strikes`, async () => {
      const got = [-13, -11, -9, -8, -7, -6, -5, 8, 10, 12].map((t, i) => ({ t, ...meet(t, i + 1, { pushes }) }));
      if (process.env.SHOW) (await import('node:fs')).appendFileSync(process.env.SHOW, JSON.stringify(got) + '\n');
      for (const g of got) {
        expect(g.blood, `player ${g.t} treads off`).toBeLessThan(8);
        expect(g.worst, `out of reach of each other, player ${g.t} treads off`).toBeLessThan(3);
      }
    });

  it('the way round follows the stair, not the shortest way over a turn', () => {
    const r = line();
    const up = alongLine(r, r[60], r[69])!;
    expect(up).toHaveLength(10);
    expect(up[0]).toEqual({ x: r[61].x, z: r[61].z });
    // A turn further up is overhead: all the way round to it.
    expect(alongLine(r, r[20], r[38])!.length).toBeGreaterThan(17);
    expect(alongLine(r, r[38], r[20])![0]).toEqual({ x: r[37].x, z: r[37].z });
    // Nobody on the stair at all.
    expect(alongLine(r, { x: 40, y: 0, z: 0 }, r[20])).toBeNull();
  });
});
