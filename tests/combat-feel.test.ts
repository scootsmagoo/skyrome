/**
 * What makes the fighting read and respond (docs/modules/combat.md "Feel"): the swing that starts
 * on the press, what a guard buys and what opens it, the ways of fighting, dodge clips.
 */
import { describe, expect, it } from 'vitest';
import { CombatBrain, STYLE } from '../src/ai/combat/CombatBrain';
import { brainProfileFrom, styleOf } from '../src/ai/combat/types';
import { dodgeClip } from '../src/combat/CombatCore';
import { PlayerCombat, type PlayerCombatHost } from '../src/combat/PlayerCombat';
import { combatSettings } from '../src/combat/settings';
import { resolveSpawn } from '../src/combat/spawnSpec';
import { TIMING } from '../src/combat/timing';
import { actionInfo } from '../src/actors/avatar/anim/library';
import { DEFAULT_SETTINGS } from '../src/core/Settings';
import type { Game } from '../src/core/Game';
import { combatProfileFor } from '../src/rpg/enemies';
import { addNpc, addPlayer, fakeEnv, items, makeCore, run } from './combat-fakes';

const DT = 1 / 60;
const tough = (tier: string, kit = 0) => ({ ...combatProfileFor(tier, { kit }), health: 1000, yieldAt: 0, fleeAt: 0 });

/** The real input layer on a hand-driven clock: `frame()` is one rendered frame and one step. */
function rig(o: { shield?: string; foeZ?: number } = {}) {
  const env = fakeEnv();
  const core = makeCore(env);
  const p = addPlayer(core, { shield: o.shield });
  const foe = addNpc(core, 'foe', tough('thug'), { z: o.foeZ ?? 1.3 });
  core.engage(foe, p);
  p.lockTarget = foe;
  const held = new Set<string>();
  let pressed = new Set<string>();
  let released = new Set<string>();
  let elapsed = 0;
  const input = { enabled: true, bindings: {}, down: (a: string) => held.has(a), pressed: (a: string) => pressed.has(a), released: (a: string) => released.has(a), moveAxes: () => ({ x: 0, z: 0 }) };
  const game = { get elapsed() { return elapsed; }, input, player: { yaw: Math.PI, sprinting: false } } as unknown as Game;
  const settings = combatSettings(DEFAULT_SETTINGS);
  const none = () => {};
  const host: PlayerCombatHost = { game, core, playerC: p, settings: () => settings, canJump: () => false, acquireLock: () => false, cycleLock: none, setLock: none, suggestLock: none, playerYield: none, arenaHoldLabel: () => null, arenaHoldE: none, finishable: () => null, finishBody: none };
  const pc = new PlayerCombat(host);
  return {
    env, core, p, foe,
    press: (a: string) => void (held.add(a), pressed.add(a)),
    release: (a: string) => void (held.delete(a), released.add(a)),
    frame(n = 1) {
      for (let i = 0; i < n; i++) {
        elapsed += DT;
        pc.update();
        pressed = new Set();
        released = new Set();
        core.fixedStep(DT);
      }
    },
    hits: () => env.of('combat:hit') as { kind: string; attackerId: string }[],
  };
}

describe('the swing starts on the press', () => {
  it('a tap is under way on the frame of the press and lands in a fifth of a second, however long the finger rests', () => {
    const r = rig();
    r.press('attack');
    r.frame();
    expect(r.p.action?.kind).toBe('light');
    r.frame(5);
    r.release('attack');
    let n = 6;
    while (!r.hits().length && n < 60) (r.frame(), n++);
    expect(n).toBeLessThanOrEqual(13);
    expect(r.hits()[0].kind).toBe('light');
  });

  it('with the key down the blade waits at the top; let go, it falls at once', () => {
    const r = rig();
    r.press('attack');
    r.frame(18); // 0.3 s: longer than the wind-up, shorter than the hold
    expect(r.hits()).toHaveLength(0);
    r.release('attack');
    r.frame(6);
    expect(r.hits().map((h) => h.kind)).toEqual(['light']);
  });

  it('held past the threshold it becomes a power attack, and only that', () => {
    const r = rig();
    r.press('attack');
    r.frame(30);
    expect(r.p.action?.kind).toBe('charge');
    r.release('attack');
    r.frame(20);
    expect(r.hits().map((h) => h.kind)).toEqual(['power']);
  });

  it('a guard calls the swing off before the blade comes down, not after', () => {
    const r = rig();
    r.press('attack');
    r.frame(3);
    r.press('block');
    r.frame(3);
    expect(r.p.action).toBeNull();
    expect(r.p.guardActive).toBe(true);
    const s = rig();
    s.press('attack');
    s.frame(2);
    s.release('attack');
    s.frame(8); // 0.02 s from landing
    s.press('block');
    s.frame(6);
    expect(s.hits()).toHaveLength(1);
  });
});

describe('what a guard buys, and what opens it', () => {
  const guarded = (tier: string, kit: number) => {
    const env = fakeEnv();
    const core = makeCore(env);
    const p = addPlayer(core);
    const f = addNpc(core, 'f', tough(tier, kit), { z: 1.3 });
    core.engage(f, p);
    f.guardWanted = true;
    run(core, 0.2);
    expect(f.guardActive).toBe(true);
    return { env, core, p, f };
  };

  it('a light blow springs back off a shield: the striker is open longer than after a blow that lands', () => {
    const { core, p } = guarded('miles', 0);
    core.startAttack(p, 'light');
    run(core, 0.25);
    expect(p.action!.end - p.action!.hitAt!).toBeGreaterThan(0.55);
  });

  it('a bash shoves the guard aside and the next cut is a riposte; a power attack beats it down for a while', () => {
    const a = guarded('miles', 0);
    a.core.startAttack(a.p, 'bash');
    run(a.core, 0.2);
    expect(a.f.guardActive).toBe(false);
    expect(a.f.riposteUntil).toBeGreaterThan(a.core.now + 0.5);
    const b = guarded('miles', 0);
    b.core.beginCharge(b.p);
    run(b.core, 0.4);
    b.core.releaseCharge(b.p, 'none');
    run(b.core, 0.25);
    expect(b.f.guardWanted).toBe(true);
    expect(b.f.guardActive).toBe(false);
    run(b.core, TIMING.openGuard.power + 0.2);
    expect(b.f.guardActive).toBe(true);
  });
});

describe('the surroundings', () => {
  it('a heavy blow that drives a man into a wall leaves him open to a riposte; in the open it does not', () => {
    const struck = (wall: boolean, kind: 'power' | 'light') => {
      const env = { ...fakeEnv(), worldHit: () => (wall ? 0.6 : null) };
      const core = makeCore(env);
      const p = addPlayer(core);
      const f = addNpc(core, 'f', { ...tough('thug'), poise: 1000 }, { z: 1.3 });
      core.engage(f, p);
      core.applyHit(p, f, { kind, start: 0, end: 1, resolved: true, chain: 1, charge: 0.4, direction: 'none' });
      return f;
    };
    expect(struck(true, 'power').stun?.kind).toBe('stagger');
    expect(struck(true, 'power').riposteUntil).toBeGreaterThan(0);
    expect(struck(false, 'power').stun).toBeNull();
    expect(struck(true, 'light').stun).toBeNull();
  });
});

describe('ways of fighting', () => {
  it('come from what a man carries', () => {
    const of = (archetype: string, kit?: number) => styleOf(resolveSpawn({ archetype, kit }, items).profile);
    expect(of('grassator', 0)).toBe('knife');
    expect(of('grassator', 1)).toBe('heavy');
    expect(of('ebrius-rixator')).toBe('drunk');
    expect(of('miles-urbanus')).toBe('shield');
    expect(of('collegium-bruiser')).toBe('heavy');
    expect(of('boss-nereus')).toBeUndefined();
    expect(styleOf(combatProfileFor('civilian', { kit: 0 }))).toBeUndefined();
  });

  it('street fighters outlast three cuts; a stat block with its own health keeps it', () => {
    expect(resolveSpawn({ archetype: 'grassator', kit: 1 }, items).profile.health).toBeGreaterThan(60);
    expect(resolveSpawn({ archetype: 'grassator', kit: 0, profile: { ...combatProfileFor('thug', { kit: 1 }), health: 40 } }, items).profile.health).toBe(40);
  });

  it('light blows do not stop a big man’s wound-up swing; a power attack does', () => {
    const wound = () => {
      const core = makeCore();
      const p = addPlayer(core);
      const f = addNpc(core, 'f', { ...tough('bruiser', 1), poise: 1000 }, { z: 1.3, ai: true });
      f.brain!.setState('down');
      core.engage(f, p);
      f.brain!.setState('down');
      core.startAttack(f, 'power', { minWindup: 1 });
      return { core, p, f };
    };
    const a = wound();
    a.core.applyHit(a.p, a.f, { kind: 'light', start: 0, end: 1, resolved: true, chain: 1 });
    expect(a.f.action?.kind).toBe('power');
    const b = wound();
    b.f.poise.max = b.f.poise.current = 100;
    b.core.applyHit(b.p, b.f, { kind: 'power', start: 0, end: 1, resolved: true, charge: 0.6, direction: 'none' });
    expect(b.f.action).toBeNull();
  });

  it('a big swing that meets nothing leaves him open longer, and a drunk goes down with it', () => {
    const miss = (archetype: string, kit: number, roll: number) => {
      const core = makeCore(fakeEnv(() => roll));
      const p = addPlayer(core, { z: -6 });
      const f = addNpc(core, 'f', resolveSpawn({ archetype, kit }, items).profile, { ai: true });
      core.engage(f, p);
      f.brain!.setState('down');
      core.startAttack(f, 'power');
      const end = f.action!.end;
      run(core, f.action!.phases!.windup + 0.05);
      return { f, end };
    };
    const big = miss('collegium-bruiser', 1, 0.9);
    expect(big.f.action!.end - big.end).toBeCloseTo(TIMING.overcommit, 5);
    expect(miss('ebrius-rixator', 0, 0.1).f.stun?.kind).toBe('knockdown');
    expect(miss('ebrius-rixator', 0, 0.9).f.stun?.kind).toBe('stagger');
  });

  /** How often a knife-man hops out of the nth cut of a string. */
  const hops = (strung: number, level: 'tiro' | 'normalis') => {
    let n = 0;
    let seed = 11;
    const rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 200; i++) {
      const b = new CombatBrain(brainProfileFrom(combatProfileFor('thug', { kit: 1 })), rng);
      const s = { requestToken: () => true, releaseToken: () => {}, holdsToken: () => true, tokenOverdue: () => false, rng };
      const self = { x: 0, z: 0, heading: 0, health: 1, stamina: 1, busy: false, canAct: true, reach: 1.4, guardable: true };
      const target = { id: 'p', x: 0, z: 1.3, heading: Math.PI, visible: true, reach: 1.7, attacking: false, power: false, impactIn: Infinity, facingMe: true, strung: 0, open: 0 };
      b.tick({ now: 0, self, target, allies: [], level }, s, DT);
      const I = b.tick({ now: DT, self, target: { ...target, attacking: true, impactIn: 0.15, strung }, allies: [], level }, s, DT);
      if (I.hop) n++;
    }
    return n / 200;
  };

  it('a knife-man reads a string of cuts: rarely the first, mostly the third, less on Tiro', () => {
    expect(hops(1, 'normalis')).toBeLessThan(0.15);
    expect(hops(3, 'normalis')).toBeGreaterThan(0.55);
    expect(hops(3, 'tiro')).toBeLessThan(hops(3, 'normalis') * 0.6);
  });

  it('the one who waits goes round behind while his friend has you; not on Tiro', () => {
    const bearing = (level: 'tiro' | 'normalis') => {
      const b = new CombatBrain(brainProfileFrom(combatProfileFor('thug', { kit: 1 })), () => 0.5);
      const s = { requestToken: () => false, releaseToken: () => {}, holdsToken: () => false, tokenOverdue: () => false, rng: () => 0.5 };
      const self = { x: 1, z: 2.6, heading: 0, health: 1, stamina: 1, busy: false, canAct: false, reach: 1.4, guardable: true };
      const target = { id: 'p', x: 0, z: 0, heading: 0, visible: true, reach: 1.7, attacking: false, power: false, impactIn: Infinity, facingMe: true };
      for (let t = 0; t < 4; t += DT) {
        const I = b.tick({ now: t, self, target, allies: [], partner: { x: 0, z: 1.4 }, level }, s, DT);
        self.x += I.move.x * DT;
        self.z += I.move.z * DT;
      }
      return Math.abs(Math.atan2(self.x, self.z)); // 0 = beside the friend, π = behind the target
    };
    expect(bearing('normalis')).toBeGreaterThan(Math.PI - STYLE.behind - 0.35);
    expect(bearing('tiro')).toBeLessThan(Math.PI - STYLE.behind - 0.35);
  });

  it('hurt and with his friend down, a mugger runs; one who is not the running kind does not', () => {
    const state = (prefersFlee: boolean) => {
      const b = new CombatBrain(brainProfileFrom(combatProfileFor('thug', { kit: 1 }), { prefersFlee }), () => 0.9);
      const s = { requestToken: () => true, releaseToken: () => {}, holdsToken: () => true, tokenOverdue: () => false, rng: () => 0.9 };
      const self = { x: 0, z: 0, heading: 0, health: 0.4, stamina: 1, busy: false, canAct: true, reach: 1.4, guardable: true, friendDown: true };
      b.tick({ now: 1, self, target: null, allies: [] }, s, DT);
      return b.state;
    };
    expect(state(true)).toBe('flee');
    expect(state(false)).not.toBe('flee');
  });
});

describe('clips', () => {
  it('a hop is named by its direction in the body’s own frame', () => {
    expect(dodgeClip(0, 0, 1)).toBe('dodgeForward');
    expect(dodgeClip(Math.PI, 0, 1)).toBe('dodgeBack');
    expect(dodgeClip(0, 1, 0)).toBe('dodgeLeft'); // +X is the left of a body facing +Z
    expect(dodgeClip(Math.PI, 1, 0)).toBe('dodgeRight');
  });

  it('every stance has the hops, the riposte, the recoil and the lurch, and the riposte is quick', () => {
    for (const st of ['oneHand', 'oneHandShield', 'spear', 'spearShield', 'twoHand', 'unarmed'] as const) {
      for (const n of ['dodgeBack', 'dodgeForward', 'dodgeLeft', 'dodgeRight', 'recoil', 'lurch', 'pitchOver', 'riposte']) expect(actionInfo(st, n), `${st} ${n}`).toBeDefined();
      expect(actionInfo(st, 'riposte')!.hit!).toBeLessThan(actionInfo(st, 'attackPower')!.hit! * 0.75);
    }
  });
});

describe('the riposte', () => {
  it('comes with the block key still down: attack on a foe who is open is a riposte, not another bash', () => {
    const r = rig({ shield: 'scutum-ovale' });
    r.press('block');
    r.frame(12);
    r.foe.riposteUntil = r.core.now + 1;
    r.press('attack');
    r.frame(1);
    expect(r.p.action?.kind).toBe('riposte');
    r.release('attack');
    r.frame(60);
    r.press('attack');
    r.frame(1);
    expect(r.p.action?.kind).toBe('bash');
  });
});

describe('a knife-man with his back to a wall', () => {
  it('has nowhere to hop to', () => {
    const env = fakeEnv();
    const core = makeCore(env);
    const c = addNpc(core, 'knife', combatProfileFor('thug', { kit: 0 }), { x: 0, z: 0, ai: false });
    let wall = true;
    env.nav = { blocked: (_ax, _az, _bx, bz) => wall && bz > 1 };
    expect(core.hop(c, 0, 1)).toBe(false);
    expect(c.action).toBeNull();
    wall = false;
    expect(core.hop(c, 0, 1)).toBe(true);
  });
});
