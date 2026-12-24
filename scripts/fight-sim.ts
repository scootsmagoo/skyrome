/**
 * Fights without a browser: scripted players use the real input layer (PlayerCombat) and the real
 * rules (CombatCore) against the real enemies, many times over, for win rates and fight lengths.
 * Run with scripts/fight-sim.mjs. The bodies are points on open ground.
 */
import { Vector3 } from 'three';
import { CombatBrain } from '../src/ai/combat/CombatBrain';
import { NereusScript } from '../src/ai/combat/nereus';
import { brainProfileFrom } from '../src/ai/combat/types';
import { Combatant, type CombatBody } from '../src/combat/Combatant';
import { CombatCore, nullEnv, type CombatEnv } from '../src/combat/CombatCore';
import { PlayerCombat, type PlayerCombatHost } from '../src/combat/PlayerCombat';
import { angleTo, dist2D, meleeRange } from '../src/combat/geometry';
import { combatSettings } from '../src/combat/settings';
import { resolveSpawn, type SpawnRequest } from '../src/combat/spawnSpec';
import { TIMING } from '../src/combat/timing';
import { mq01GrassatorProfile, PULLUS_PROFILE } from '../src/content/profiles';
import type { Game } from '../src/core/Game';
import { DEFAULT_SETTINGS } from '../src/core/Settings';
import { FISTS, flatStats } from '../src/rpg/combat-math';
import { ITEMS } from '../src/rpg/data/items';
import type { Difficulty } from '../src/rpg/data/tuning';
import { profileStats, profileWeapon } from '../src/rpg/enemies';
import { ItemDb } from '../src/rpg/items';
import { VitalsImpl } from '../src/rpg/vitals';

const items = new ItemDb(ITEMS);
export type BotKind = 'masher' | 'good' | 'passive' | 'turtle' | 'power';

function mulberry(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

class PointBody implements CombatBody {
  readonly position = new Vector3();
  radius = 0.35;
  height = 1.8;
  vel = { x: 0, z: 0 };
  constructor(readonly id: string, x: number, z: number, public heading: number) {
    this.position.set(x, 0, z);
  }
  move(w: { x: number; z: number }, dt: number) {
    this.vel.x = w.x;
    this.vel.z = w.z;
    this.position.x += w.x * dt;
    this.position.z += w.z * dt;
  }
  velocity() {
    return this.vel;
  }
}

/** The part of core/Input the combat input reads. */
class FakeInput {
  enabled = true;
  bindings = {};
  axes = { x: 0, z: 0 };
  private held = new Set<string>();
  private p = new Set<string>();
  private r = new Set<string>();
  set(a: string, on: boolean) {
    if (on && !this.held.has(a)) (this.held.add(a), this.p.add(a));
    else if (!on && this.held.has(a)) (this.held.delete(a), this.r.add(a));
  }
  down(a: string) {
    return this.held.has(a);
  }
  pressed(a: string) {
    return this.p.has(a);
  }
  released(a: string) {
    return this.r.has(a);
  }
  moveAxes() {
    return this.axes;
  }
  endFrame() {
    this.p.clear();
    this.r.clear();
  }
}

/** Named line-ups: what the first hour meets, and the arena's list. */
export const LINEUPS: Record<string, SpawnRequest[]> = {
  opening: [
    { archetype: 'grassator', quest: 'mq-01-madida-capena', profile: mq01GrassatorProfile('a') },
    { archetype: 'grassator', quest: 'mq-01-madida-capena', profile: mq01GrassatorProfile('b') },
  ],
  mugging: [{ archetype: 'grassator', kit: 0 }, { archetype: 'grassator', kit: 1 }],
  grassator: [{ archetype: 'grassator', kit: 0 }],
  'grassator-club': [{ archetype: 'grassator', kit: 1 }],
  'collegium-clava': [{ archetype: 'collegium-bruiser', kit: 1 }],
  'ebrius-rixator': [{ archetype: 'ebrius-rixator' }],
  'collegium-bruiser': [{ archetype: 'collegium-bruiser' }],
  pullus: [{ archetype: 'murmillo', practice: true, profile: PULLUS_PROFILE }],
  vigil: [{ archetype: 'vigil' }],
  'miles-urbanus': [{ archetype: 'miles-urbanus' }],
  thraex: [{ archetype: 'thraex', lusio: true }],
  'four-muggers': [{ archetype: 'grassator', kit: 0 }, { archetype: 'grassator', kit: 1 }, { archetype: 'grassator', kit: 0 }, { archetype: 'grassator', kit: 1 }],
};

export interface SimOptions {
  lineup: string;
  difficulty: Difficulty;
  bot: BotKind;
  seed: number;
  weapon?: string;
  shield?: string;
  skill?: number;
  limit?: number;
  /** Told what happens, blow by blow. */
  trace?: (line: string) => void;
}
export interface SimResult {
  won: boolean;
  timeout: boolean;
  seconds: number;
  hp: number;
  swings: number;
  dealt: number;
  taken: number;
  blocked: number;
  parries: number;
  foeBlocks: number;
  foeAttacks: number;
  fled: number;
  yielded: number;
  /** Share of the fight in which no living foe within 5 m was attacking, staggering or being struck. */
  lull: number;
}

export function simulate(o: SimOptions): SimResult {
  const rng = mulberry(o.seed * 7919 + 13);
  const botRng = mulberry(o.seed * 104729 + 7);
  const dt = 1 / 60;
  const R: SimResult = { won: false, timeout: false, seconds: 0, hp: 1, swings: 0, dealt: 0, taken: 0, blocked: 0, parries: 0, foeBlocks: 0, foeAttacks: 0, fled: 0, yielded: 0, lull: 0 };
  let elapsed = 0;
  let freezeUntil = -1;
  let core!: CombatCore;
  const env: CombatEnv = {
    ...nullEnv,
    rng,
    emit: (type, p: any) => {
      if (o.trace && /^combat:(hit|parry|fled|knockout)|actor:/.test(type)) o.trace(`${core.now.toFixed(2)} ${type} ${p.attackerId ?? p.actorId ?? p.victimId ?? ''} > ${p.targetId ?? ''} ${p.kind ?? ''} ${p.damage !== undefined ? p.damage.toFixed(1) : ''}${p.blocked ? ' blocked' : ''}${p.parried ? ' parried' : ''} ${p.stagger ?? ''}`);
      if (type === 'combat:hit') {
        if (p.attackerId === 'player') p.blocked ? R.foeBlocks++ : p.parried ? 0 : R.dealt++;
        else if (p.parried) R.parries++;
        else if (p.blocked) R.blocked++;
        else if (p.damage > 0) R.taken++;
      } else if (type === 'combat:fled') R.fled++;
      else if (type === 'actor:yielded') R.yielded++;
    },
    feedback: (kind, b) => {
      freezeUntil = Math.max(freezeUntil, elapsed + (b?.blocked ? TIMING.hitStop.light * 0.6 : TIMING.hitStop[kind]));
    },
    assistTarget: (c, w) => {
      const reach = 0.45 + w.reach + 1.9;
      let best: Combatant | null = null;
      let bs = Infinity;
      if (c.lockTarget?.active && dist2D(c.lockTarget.position, c.position) <= reach + 1.5) return c.lockTarget;
      for (const e of core.list) {
        if (e === c || !e.active) continue;
        const d = dist2D(e.position, c.position) - e.body.radius;
        const a = Math.abs(angleTo(c.heading, e.position.x - c.position.x, e.position.z - c.position.z));
        if (d > reach || a > 0.96) continue;
        const s = a + d / reach;
        if (s < bs) (best = e), (bs = s);
      }
      return best;
    },
  };
  core = new CombatCore(env);
  core.difficulty = o.difficulty;
  const weaponItem = items.get(o.weapon ?? 'gladius');
  const shieldItem = o.shield ? items.get(o.shield) : undefined;
  const pb = new PointBody('player', 0, 0, Math.PI);
  const p = core.add(
    new Combatant({ id: 'player', body: pb, isPlayer: true, team: 'player', name: 'You', stats: flatStats(o.skill ?? 25), vitals: new VitalsImpl({ health: 100, stamina: 100 }), ownsVitals: true, weaponItem, weapon: weaponItem?.weapon ?? FISTS, shieldItem, shield: shieldItem?.shield, armor: 2, family: 'cloth', poise: 50 }),
  );
  p.drawn = true;
  core.setHostile('hostile', 'player');
  const foes: Combatant[] = [];
  LINEUPS[o.lineup].forEach((req, i, all) => {
    const r = resolveSpawn(req, items, i);
    const P = r.profile;
    const wi = P.weapon ? items.get(P.weapon) : undefined;
    const si = P.shield ? items.get(P.shield) : undefined;
    const c = new Combatant({ id: `foe-${i}`, body: new PointBody(`foe-${i}`, (i - (all.length - 1) / 2) * 2.4, -5.5, 0), team: 'hostile', group: r.group, name: r.name, profile: P, stats: profileStats(P), vitals: new VitalsImpl({ health: P.health, stamina: P.stamina }), ownsVitals: true, weaponItem: wi, weapon: profileWeapon(P, items), shieldItem: si, shield: si?.shield, armor: P.armor, family: P.armorFamily ?? 'cloth', poise: P.poise ?? 50 });
    c.drawn = true;
    c.brawl = r.brawl;
    c.brain = new CombatBrain(brainProfileFrom(P, r.spec.brain), rng);
    c.brain.opener = r.opener;
    if (r.nereus) (c.script = new NereusScript()), (c.brain.script = c.script), (c.hasNet = true);
    c.driven = c.keepDriven = true;
    if (r.brawl) p.brawl = true;
    core.add(c);
    core.engage(c, p);
    foes.push(c);
  });
  const start = core.startAttack.bind(core);
  core.startAttack = (c, k, x) => {
    const ok = start(c, k, x);
    if (ok) o.trace?.(`${core.now.toFixed(2)}   ${c.id} starts ${c.action?.kind}${c.action?.shrugs ? ' steady' : ''} lands ${c.action?.hitAt?.toFixed(2)} (${dist2D(c.position, c.isPlayer ? foes[0].position : p.position).toFixed(1)} m, strung ${p.strung})`);
    if (ok) c.isPlayer ? R.swings++ : R.foeAttacks++;
    return ok;
  };
  const hop = core.hop.bind(core);
  core.hop = (c, ...a) => {
    const ok = hop(c, ...a);
    if (o.trace) o.trace(`${core.now.toFixed(2)}   ${c.id} hops ${ok}`);
    return ok;
  };
  const input = new FakeInput();
  const settings = combatSettings(DEFAULT_SETTINGS);
  const player = { yaw: 0, sprinting: false };
  const game = { get elapsed() { return elapsed; }, input, player } as unknown as Game;
  const host: PlayerCombatHost = {
    game, core, playerC: p, settings: () => settings, canJump: () => false, acquireLock: () => false, cycleLock: () => {}, setLock: () => {}, suggestLock: () => {}, playerYield: () => {}, arenaHoldLabel: () => null, arenaHoldE: () => {}, finishable: () => null, finishBody: () => {},
  };
  const pc = new PlayerCombat(host);
  const bot = makeBot(o.bot, botRng);
  let lull = 0;
  let steps = 0;
  const limit = o.limit ?? 90;
  while (elapsed < limit) {
    elapsed += dt;
    const near = foes.filter((f) => f.active && f.brain?.state !== 'flee').sort((a, b) => dist2D(a.position, p.position) - dist2D(b.position, p.position));
    if (!near.length || !p.active) break;
    const t = near[0];
    player.yaw = Math.atan2(-(t.position.x - pb.position.x), -(t.position.z - pb.position.z));
    p.lockTarget = t;
    bot({ now: elapsed, core, p, near, input });
    pc.update();
    input.endFrame();
    if (elapsed < freezeUntil) continue;
    // The controller: camera-relative movement at the fight's speeds.
    p.body.heading = Math.atan2(t.position.x - pb.position.x, t.position.z - pb.position.z);
    const m = core.motionFor(p);
    if (m) pb.move(m, dt);
    else {
      const fx = -Math.sin(player.yaw);
      const fz = -Math.cos(player.yaw);
      let v = 4.4 * 0.95;
      if (p.guardActive) v *= 0.75;
      if (p.attacking()) v *= p.action?.kind === 'charge' ? 0.7 : 0.65;
      const { x, z } = input.axes;
      const l = Math.hypot(x, z) || 1;
      pb.move({ x: ((-fz * x - fx * z) / l) * v, z: ((fx * x - fz * z) / l) * v }, dt);
    }
    core.fixedStep(dt);
    // Bodies don't pass through one another.
    for (const a of core.list)
      for (const b of core.list) {
        if (a === b || !a.active || !b.active || a.isPlayer) continue;
        const d = dist2D(a.position, b.position) || 1e-3;
        if (d < 0.7) {
          a.position.x += ((a.position.x - b.position.x) / d) * (0.7 - d);
          a.position.z += ((a.position.z - b.position.z) / d) * (0.7 - d);
        }
      }
    steps++;
    if (!near.some((f) => dist2D(f.position, p.position) < 5 && (f.attacking() || f.stun || core.now - f.lastHitAt < 0.5))) lull++;
  }
  R.seconds = elapsed;
  R.hp = p.active ? p.healthFrac() : 0;
  R.timeout = elapsed >= limit;
  R.won = p.active && !R.timeout;
  R.lull = lull / Math.max(1, steps);
  return R;
}

// ---------------------------------------------------------------------------- the scripted players

interface BotView {
  now: number;
  core: CombatCore;
  p: Combatant;
  near: Combatant[];
  input: FakeInput;
}

/** A finger on keys: taps last 90 ms (what a person's do). */
function makeBot(kind: BotKind, rng: () => number) {
  const upAt = new Map<string, number>();
  const tap = (i: FakeInput, a: string, now: number, len = 0.09) => {
    if (i.down(a)) return;
    i.set(a, true);
    upAt.set(a, now + len);
  };
  /** Presses to come: the guard must be up before F bashes. */
  const later: { at: number; a: string; len: number }[] = [];
  const releases = (v: BotView) => {
    for (const [a, t] of upAt) if (v.now >= t) (v.input.set(a, false), upAt.delete(a));
    for (let i = later.length - 1; i >= 0; i--) if (v.now >= later[i].at) (tap(v.input, later[i].a, v.now, later[i].len), later.splice(i, 1));
  };
  let nextTap = 0;
  const approach = (v: BotView, want: number) => {
    const d = dist2D(v.near[0].position, v.p.position);
    v.input.axes.x = 0;
    v.input.axes.z = d > want ? -1 : 0;
    return d;
  };
  const range = (v: BotView) => meleeRange(v.p.weapon.reach, v.near[0].body.radius);
  if (kind === 'masher')
    return (v: BotView) => {
      releases(v);
      const d = approach(v, range(v) - 0.25);
      if (d < 3 && v.now >= nextTap) {
        tap(v.input, 'attack', v.now);
        nextTap = v.now + 0.17 + rng() * 0.05;
      }
    };
  if (kind === 'passive')
    return (v: BotView) => {
      releases(v);
      const d = approach(v, range(v));
      if (d < 3 && v.now >= nextTap) {
        tap(v.input, 'attack', v.now);
        nextTap = v.now + 2.2 + rng() * 0.8;
      }
    };
  if (kind === 'power')
    return (v: BotView) => {
      releases(v);
      const d = approach(v, range(v));
      if (d < 3 && v.now >= nextTap) {
        tap(v.input, 'attack', v.now, 0.75);
        nextTap = v.now + 1.35;
      }
    };
  // turtle: hides behind the guard, strikes only after a blow has landed on it.
  // good: reads a wind-up after about a quarter of a second, parries some, blocks most, steps off the
  // big ones; opens a guard with a bash or a power attack; one to three cuts into an opening.
  const good = kind === 'good';
  const seen = new Map<object, { at: number; plan: 'parry' | 'block' | 'dodge' | 'none'; err: number }>();
  let burst = 0;
  let guardSeen = 0;
  return (v: BotView) => {
    releases(v);
    const { now, core, p, near, input } = v;
    const d = approach(v, range(v) - 0.1);
    let threat: { c: Combatant; inS: number } | null = null;
    for (const f of near) {
      const a = f.action;
      if (!a || a.hitAt === undefined || a.resolved || dist2D(f.position, p.position) > meleeRange(f.weapon.reach, 0.35) + 0.9) continue;
      let s = seen.get(a);
      if (!s) {
        const r = rng();
        const big = a.kind === 'power';
        const plan = a.unblockable ? 'dodge' : !good ? 'block' : big ? (p.shield && r < 0.4 ? 'parry' : r < 0.85 ? 'dodge' : 'block') : r < 0.35 ? 'parry' : r < 0.85 ? 'block' : 'none';
        s = { at: now + 0.2 + rng() * 0.1, plan, err: (rng() + rng() - 1) * 0.14 };
        seen.set(a, s);
      }
      const inS = a.hitAt - core.now;
      if (now >= s.at && s.plan !== 'none' && (!threat || inS < threat.inS)) threat = { c: f, inS };
    }
    const plan = threat ? seen.get(threat.c.action!)! : null;
    if (threat && plan) {
      input.set('attack', false);
      if (plan.plan === 'parry') {
        if (threat.inS < 0.1 + plan.err) tap(input, 'block', now, 0.12);
      } else if (plan.plan === 'dodge') {
        if (threat.inS < 0.22 + plan.err * 0.5) {
          input.axes.x = 0;
          input.axes.z = 1;
          tap(input, 'dodge', now);
          plan.plan = 'none';
        }
      } else input.set('block', true), upAt.set('block', now + 0.12);
      return;
    }
    const t = near[0];
    if (!good) {
      // The turtle keeps its guard up and answers a blocked blow.
      const open = t.action?.resolved || t.stunned(core.now);
      if (open && d < range(v) + 0.3) {
        if (input.down('block')) input.set('block', false);
        else tap(input, 'attack', now);
      } else if (!input.down('attack')) (input.set('block', true), upAt.delete('block'));
      return;
    }
    if (d > range(v) + 0.7 || now < nextTap) return;
    if (t.guardActive && !t.stunned(core.now)) {
      guardSeen += 1 / 60;
      if (guardSeen > 0.25) {
        guardSeen = 0;
        // Open him: the pommel or the shield's boss, or a heavy blow.
        if (rng() < 0.5) (tap(input, 'block', now, 0.35), later.push({ at: now + 0.15, a: 'attack', len: 0.09 }));
        else tap(input, 'attack', now, 0.6);
        nextTap = now + 0.75;
      }
      return;
    }
    guardSeen = 0;
    if (t.stunned(core.now) && t.stun!.until - core.now > 0.75 && t.riposteUntil < core.now) {
      tap(input, 'attack', now, 0.5);
      nextTap = now + 0.8;
      return;
    }
    tap(input, 'attack', now);
    burst++;
    nextTap = now + 0.28 + rng() * 0.08;
    if (burst >= 2 + Math.floor(rng() * 2) && !t.stunned(core.now)) {
      burst = 0;
      nextTap = now + 0.6 + rng() * 0.5;
    }
  };
}

export function table(o: { lineups: string[]; difficulties: Difficulty[]; bots: BotKind[]; n: number; weapon?: string; shield?: string }) {
  const rows: Record<string, unknown>[] = [];
  for (const lineup of o.lineups)
    for (const difficulty of o.difficulties)
      for (const bot of o.bots) {
        const rs = Array.from({ length: o.n }, (_, i) => simulate({ lineup, difficulty, bot, seed: i + 1, weapon: o.weapon, shield: o.shield }));
        const avg = (f: (r: SimResult) => number) => rs.reduce((n, r) => n + f(r), 0) / rs.length;
        rows.push({ lineup, difficulty, bot, win: Math.round(avg((r) => +r.won) * 100), draw: Math.round(avg((r) => +r.timeout) * 100), secs: +avg((r) => r.seconds).toFixed(1), hp: Math.round(avg((r) => r.hp) * 100), swings: +avg((r) => r.swings).toFixed(1), dealt: +avg((r) => r.dealt).toFixed(1), taken: +avg((r) => r.taken).toFixed(1), blocked: +avg((r) => r.blocked).toFixed(1), parries: +avg((r) => r.parries).toFixed(1), foeAtk: +avg((r) => r.foeAttacks).toFixed(1), foeBlk: +avg((r) => r.foeBlocks).toFixed(1), fled: +avg((r) => r.fled).toFixed(1), lull: Math.round(avg((r) => r.lull) * 100) });
      }
  return rows;
}
