/**
 * A stray blow in a fight with real enemies does not turn the city on the player (combat's accident rule,
 * game/law.ts, rpg/crime.ts). The last case replays the run that found it: the opening ambush, a swing that
 * caught the carter, and forty minutes of fighting the watch.
 */
import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { EventBus, type GameEvents } from '../src/core/Events';
import type { Game } from '../src/core/Game';
import { GameTime } from '../src/core/GameTime';
import type { Combatant } from '../src/combat/Combatant';
import type { CombatCore } from '../src/combat/CombatCore';
import { TIMING } from '../src/combat/timing';
import { LAW, LawSystem } from '../src/game/law';
import { CrimeSystem } from '../src/rpg/crime';
import { CRIME } from '../src/rpg/data/tuning';
import { combatProfileFor } from '../src/rpg/enemies';
import { addNpc, addPlayer, fakeEnv, makeCore } from './combat-fakes';

const DT = 1 / 60;

/** The real combat core, law and crime rules; a street of plain points round them. */
function city() {
  const env = fakeEnv();
  const events = new EventBus<GameEvents>();
  const time = new GameTime(events);
  const crime = new CrimeSystem({ events, time });
  const core = makeCore(env);
  const log: string[] = [];
  const emit = env.emit;
  env.emit = ((type: string, payload: unknown) => {
    emit(type as never, payload as never);
    log.push(type);
    events.emit(type as never, payload as never);
  }) as typeof env.emit;
  const player = addPlayer(core, { weapon: 'gladius', health: 100000 });
  player.vitals.set('stamina', 100);
  /** The watch: engages whoever the alarm names, as npc/brain.ts does. */
  const guards = new Map<string, { id: string; name: string; c: Combatant | null; position: Vector3; dead: boolean; talking: boolean; isFighting(): boolean; turnToward(): void }>();
  const combat = {
    core,
    get active() { return core.playerInCombat; },
    get playerAggressor() { return player.aggressor; },
    clearAggressor() { player.aggressor = false; },
    engage(g: { id: string }) {
      const w = guards.get(g.id)!;
      w.c ??= addNpc(core, g.id, combatProfileFor('miles', { kit: 0 }), { x: w.position.x, z: w.position.z, team: 'law', ai: true });
      (w.c as { lawful: boolean }).lawful = true;
      core.engage(w.c, player);
    },
  };
  let talks = 0;
  const near = (p: { x: number; z: number }, r: number, f: (g: never) => boolean = () => true) => [...guards.values()].filter((g) => Math.hypot(g.position.x - p.x, g.position.z - p.z) < r && f(g as never));
  const game = {
    events, elapsed: 0, paused: false,
    player: { id: 'player', position: player.position },
    ui: { top: null, openDialogue: () => void talks++ },
    population: {
      near, isGuard: () => true, undirect: () => {}, witnesses: () => ['someone'], bark: () => true,
      direct: (g: { position: Vector3 }, x: number, z: number) => (g.position.set(x + 1, 0, z), true),
      alarm: (x: number, z: number, r: number, _k: string, who: unknown) => { if (who) for (const g of near({ x, z }, r)) combat.engage(g); },
    },
    crime, combat, physics: { raycast: () => null }, actors: { get: () => undefined },
  };
  const law = new LawSystem(game as unknown as Game, { playing: () => true, releaseFromCarcer: () => {} });
  law.lateUpdate(1); // hooks
  const step = (s: number, each?: () => void) => {
    for (let i = 0; i < Math.round(s / DT); i++) {
      each?.();
      core.fixedStep(DT);
      for (const g of guards.values()) if (g.c) g.position.copy(g.c.position as Vector3);
      game.elapsed += DT;
      time.advanceHours((DT * time.timeScale) / 3600);
      // As NpcManager's scan does (5 Hz): the watch joins a fight against the one who started it.
      if (player.aggressor && core.playerInCombat) for (const g of near(player.position, 16)) if (!g.isFighting()) combat.engage(g);
      law.lateUpdate(DT);
    }
  };
  const guard = (id: string, x: number, z: number) => {
    const w = { id, name: 'Vigil', c: null as Combatant | null, position: new Vector3(x, 0, z), dead: false, talking: false, isFighting: () => !!w.c?.target, turnToward: () => {} };
    guards.set(id, w);
    return w;
  };
  const citizen = (id: string, x = 0, z = 1.2) => addNpc(core, id, combatProfileFor('civilian', { kit: 0 }), { x, z, team: `npc:${id}`, ai: true });
  const foe = (id: string, x: number, z: number) => {
    const c = addNpc(core, id, { ...combatProfileFor('thug', { kit: 0 }), health: 100000 }, { x, z, ai: false });
    core.engage(c, player);
    return c;
  };
  return { core, env, player, crime, combat, step, guard, citizen, foe, log, talks: () => talks, count: (t: string) => log.filter((x) => x === t).length };
}

const cut = (core: CombatCore, a: Combatant, d: Combatant) => core.applyHit(a, d, { kind: 'light', start: core.now, end: core.now + 1, resolved: true, chain: 1 } as never);

describe('a stray blow on a bystander', () => {
  it('in a fight with a real enemy is an accident: a scratch, no fight, no crime, no hunt', () => {
    const c = city();
    c.foe('thug', 0, 2.5);
    const dromo = c.citizen('npc-dromo');
    cut(c.core, c.player, dromo);
    expect(c.count('combat:graze')).toBe(1);
    expect(c.count('combat:assault')).toBe(0);
    expect(dromo.status).toBe('active');
    expect(dromo.target).toBeNull();
    expect(dromo.vitals.health.current).toBeGreaterThan(dromo.vitals.health.max * 0.8);
    expect(c.player.aggressor).toBe(false);
    expect(c.crime.totalBounty()).toBe(0);
  });

  it('the same person again, or one after another, is an assault', () => {
    const c = city();
    c.foe('thug', 0, 2.5);
    const a = c.citizen('a');
    cut(c.core, c.player, a);
    c.step(TIMING.graze.spree + 0.5);
    cut(c.core, c.player, a);
    expect(c.count('combat:assault')).toBe(1);
    expect(c.crime.totalBounty()).toBe(40);

    const m = city();
    m.foe('thug', 0, 2.5);
    for (let i = 0; i < TIMING.graze.most; i++) {
      cut(m.core, m.player, m.citizen(`c${i}`));
      m.step(TIMING.graze.spree + 0.5);
    }
    expect(m.count('combat:assault')).toBe(0);
    cut(m.core, m.player, m.citizen('last'));
    expect(m.count('combat:assault')).toBe(1);
  });

  it('aimed at them, or with no enemy about, it was always an assault', () => {
    const c = city();
    c.foe('thug', 0, 2.5);
    const a = c.citizen('a');
    c.player.lockTarget = a;
    cut(c.core, c.player, a);
    expect(c.count('combat:assault')).toBe(1);

    const q = city();
    cut(q.core, q.player, q.citizen('b'));
    expect(q.count('combat:assault')).toBe(1);
    expect(q.crime.totalBounty()).toBe(40);
    // And someone who set upon the street gets no accidents while the trouble lasts.
    q.foe('thug', 0, 2.5);
    cut(q.core, q.player, q.citizen('d'));
    expect(q.count('combat:assault')).toBe(2);
  });
});

describe('the trouble ends', () => {
  it('the watch fighting over a small bounty lowers its arms when the player stops striking, and talks', () => {
    const c = city();
    c.guard('g1', 3, 3);
    c.guard('g2', -3, 3);
    cut(c.core, c.player, c.citizen('a'));
    c.step(1, () => { c.player.lastAttackAt = c.core.now; });
    expect(c.core.list.filter((x) => x.lawful && x.target === c.player).length).toBe(2);
    c.step(LAW.standOff + 6);
    expect(c.core.list.filter((x) => x.target === c.player && x.brain?.state !== 'flee').map((x) => x.id)).toEqual([]);
    expect(c.talks()).toBeGreaterThan(0);
    expect(c.player.aggressor).toBe(false);
  });

  it('while the player keeps striking they keep fighting; a murderer is never let off', () => {
    const c = city();
    c.guard('g1', 3, 3);
    cut(c.core, c.player, c.citizen('a'));
    c.step(LAW.standOff + 3, () => { c.player.lastAttackAt = c.core.now; });
    expect(c.core.list.some((x) => x.lawful && x.target === c.player)).toBe(true);
    c.crime.commit('homicidium', { witnessed: true });
    c.step(LAW.standOff + 6);
    expect(c.core.list.some((x) => x.lawful && x.target === c.player)).toBe(true);
  });

  it('resisting arrest is attack on sight for a game hour, then an arrest again; murder stays attack on sight', () => {
    const time = new GameTime(new EventBus<GameEvents>());
    const crime = new CrimeSystem({ time });
    crime.commit('vis', { witnessed: true });
    crime.resistArrest();
    expect(crime.guardResponse()).toBe('attack');
    const saved = new CrimeSystem({ time });
    saved.restore(JSON.parse(JSON.stringify(crime.serialize())));
    time.advanceHours(CRIME.resistHours + 0.01);
    expect(crime.guardResponse()).toBe('arrest');
    expect(saved.guardResponse()).toBe('arrest');
    crime.commit('homicidium', { witnessed: true });
    time.advanceHours(5);
    expect(crime.guardResponse()).toBe('attack');
  });

  it('an NPC who lost the player and gave up the search is no longer their enemy', () => {
    const c = city();
    const g = c.guard('g1', 3, 3);
    c.combat.engage(g);
    c.step(0.5);
    c.env.lineOfSight = () => false;
    c.player.position.set(60, 0, 60);
    c.step(40);
    expect(g.c!.target).toBeNull();
    expect(c.core.hostile(g.c!, c.player)).toBe(false);
  });

  it('replay: the ambush, a swing that catches the carter, the watch all round: no fight with the watch at all', () => {
    const c = city();
    for (let i = 0; i < 8; i++) c.guard(`cit-${i}`, Math.cos(i) * 9, Math.sin(i) * 9);
    const thugs = [c.foe('mq01-grassator-a', 0, 2), c.foe('mq01-grassator-b', 1, 2)];
    c.step(2);
    c.core.kill(thugs[0], c.player);
    cut(c.core, c.player, c.citizen('npc-dromo'));
    c.step(1);
    c.core.kill(thugs[1], c.player);
    // The bot: strikes whoever comes for it, for three minutes.
    let blows = 0;
    c.step(180, () => {
      const f = c.core.list.find((x) => !x.isPlayer && x.active && x.target === c.player);
      if (f && Math.floor(c.core.now / 0.6) !== Math.floor((c.core.now - DT) / 0.6)) blows++, cut(c.core, c.player, f);
    });
    expect(blows).toBe(0);
    expect(c.count('actor:yielded')).toBe(0);
    expect(c.count('combat:assault')).toBe(0);
    expect(c.crime.totalBounty()).toBe(0);
    expect(c.core.playerInCombat).toBe(false);
  });
});
