/**
 * CombatCore: the rules of a fight on a fixed-step clock — docs/GDD.md §6 and §13.
 *
 * It owns the combatants' action timelines (wind-up → hit → recovery), guards and parries,
 * dodges and i-frames, poise and staggers (with the §6.5 anti-loop rules from combat-math),
 * damage through src/rpg/combat-math (§6.2–6.4), knockouts, yields and flight (§6.9), attack
 * tokens and the AI brains (§6.13), Nereus' net, arrows and archers (mq-04), height (a foe on
 * another floor is out of reach), and the arena bout (§6.10). It knows nothing of
 * Three.js scenes, Rapier or the DOM: bodies and avatars come in through `CombatBody` /
 * `CombatView`, and everything else (sight lines, sound, hit-stop, HUD cues, events) through
 * `CombatEnv`. CombatSystem wires it into the Game; the tests drive it with fakes.
 */
import * as THREE from 'three';
import type { GameEvents } from '../core/Events';
import { DEG, approachAngle, clamp, wrapAngle } from '../core/math';
import type { ActionClip } from '../actors/Actor';
import { CombatBrain } from '../ai/combat/CombatBrain';
import { PathFollower, type NavProbe } from '../ai/combat/pathing';
import { AttackTokens } from '../ai/combat/tokens';
import type { BrainServices, Perception, TargetPerception } from '../ai/combat/types';
import {
  applyPoiseDamage,
  armorSkillFor,
  attackTypeFor,
  computeAttack,
  difficultyMult,
  parryWindow,
  playerPoise,
  resolveHit,
  resolveParry,
  tickPoise,
} from '../rpg/combat-math';
import { COMBAT, DIFFICULTY, STAMINA_COSTS, XP, type Difficulty } from '../rpg/data/tuning';
import type { ShieldStats, WeaponStats } from '../rpg/types';
import { ArenaBout, type BoutOptions } from './ArenaBout';
import { Combatant, type Action } from './Combatant';
import { BODY, HEIGHT, angleTo, hitClipFor, arcFor, dist2D, dy, meleeRange, segmentCapsule, sweepCapsule } from './geometry';
import { floorsTarget } from './knockdown';
import { TIMING, attackLength, attackPhases, chargeFraction, clipSpeedFor, type AttackKind } from './timing';
import './events';

/** Who struck whom, for the feel of it (CombatSystem.feedback). */
export interface Blow {
  att: Combatant;
  def: Combatant;
  blocked?: boolean;
  parried?: boolean;
  /** The blow killed or knocked out its target. */
  kill?: boolean;
}

/** Everything outside the rules: sight, sound, feedback, HUD cues, events, randomness. */
export interface CombatEnv {
  emit<K extends keyof GameEvents>(type: K, payload: GameEvents[K]): void;
  lineOfSight(a: Combatant, b: Combatant): boolean;
  sfx(id: string, pos?: { x: number; y: number; z: number }, volume?: number): void;
  /** Hit-stop, camera kick and the hit marker for a blow involving the player. */
  feedback(kind: 'light' | 'power' | 'heavy', blow?: Blow): void;
  /** HUD cues for the player: a refused stamina cost, an unblockable telegraph, sand, the net. */
  cue(kind: 'stamina' | 'unblockable' | 'blind' | 'entangled' | 'free', c: Combatant): void;
  night(): boolean;
  rng(): number;
  /** Accessibility override of the parry window (seconds), or null. */
  parryWindowOverride(): number | null;
  /** Show or remove a projectile's visual. */
  projectileVisual?(p: Projectile, on: boolean): void;
  /**
   * People in front of the player's blow who aren't combatants yet (the crowd, a shopkeeper): make
   * them combatants so the blow can land (an assault, §14.1). Returns how many were added.
   */
  adoptNear?(c: Combatant, radius: number, o: { power: boolean }): number;
  /**
   * Aim assist for the player's attack: the person it is meant for (the lock, the foe, else whoever
   * is nearest the line of the swing in a forgiving cone), adopted if need be; null for none.
   */
  assistTarget?(c: Combatant, weapon: WeaponStats): Combatant | null;
  /** The world's walls for the NPCs' steering (rays, the NPC crew's paths); none = open ground. */
  nav?: NavProbe;
  /**
   * Where a flying arrow's step from a to b first strikes the world: the fraction 0..1 along it, or
   * null for a clear flight. None = open air (arrows fly on until their time runs out).
   */
  worldHit?(ax: number, ay: number, az: number, bx: number, by: number, bz: number): number | null;
}

export const nullEnv: CombatEnv = {
  emit: () => {},
  lineOfSight: () => true,
  sfx: () => {},
  feedback: () => {},
  cue: () => {},
  night: () => false,
  rng: Math.random,
  parryWindowOverride: () => null,
};

export interface Projectile {
  id: number;
  kind: 'net' | 'arrow';
  owner: Combatant;
  /** Position (the net's centre, the arrow's head) and velocity (m/s); nets fly level (vy 0). */
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  /** Seconds left in flight (a stuck arrow: until it is removed). */
  ttl: number;
  radius: number;
  /** Arrows: the bow's base damage (its stats go through the normal damage formula); nets 0. */
  damage: number;
  /** Arrows: the bow (computeAttack's weapon). */
  weapon?: WeaponStats;
  /** Arrows: the one it was loosed at, struck even when not an enemy (a scripted shot). */
  target?: Combatant | null;
  /** Arrows: stuck in the world (no longer flying). */
  stuck?: boolean;
  /** Combatants who dodged through it. */
  dodged: Set<string>;
  visual?: unknown;
}

/** A plain bow for an archer without a `ranged` item (the arcus's numbers). */
export const FALLBACK_BOW: WeaponStats = { class: 'bow', skill: 'archery', damage: 16, damageType: 'thrust', speed: 1, reach: 0.5, stagger: 10, twoHanded: true };

/** Nereus' wooden practice dagger (§13.2: 6 blunt, phase 3). */
export const PRACTICE_DAGGER: WeaponStats = { class: 'blade', skill: 'blades', damage: 6, damageType: 'blunt', speed: 1.3, reach: 0.55, stagger: 6, practice: true };

const ZERO = { x: 0, z: 0 };
/** On Normalis, this many on one man come at him one at a time; the next joins in only when somebody's turn has lasted `JOIN` s. */
const CROWD = 4;
const JOIN = 3.5;
/** An NPC with an aggro radius notices a hostile this close without seeing it (it hears it). */
export const HEAR = 5;
/** An engaged NPC keeps track of its foe this close, round a corner or behind a cart. */
const TRACK = 6;
const tmpA = new THREE.Vector3();
const tmpB = new THREE.Vector3();
/** A viewed attack resolves at its clip's onHit, or this long after the timeline's hit time. */
const VIEW_GRACE = 0.05;
/** The avatar's bowDraw clip reaches full draw at this time (speed 1). */
const BOW_DRAW_CLIP = 0.9;
/** What an arrow strikes with, for the hit path (no chain, power or direction). */
const ARROW_ACTION: Action = { kind: 'shoot', start: 0, end: 0, resolved: true };
const TIER_RANK: Record<string, number> = { civilian: 0, thug: 1, skirmisher: 1, bruiser: 2, miles: 3, veteran: 4, champion: 5, elite: 6, boss: 7 };
const FRONT = 60 * DEG;

export class CombatCore {
  /** Combat clock (simulated seconds). */
  now = 0;
  difficulty: Difficulty = 'normalis';
  readonly list: Combatant[] = [];
  readonly tokens: AttackTokens;
  readonly projectiles: Projectile[] = [];
  bout: ArenaBout | null = null;
  player: Combatant | null = null;
  /** The player is in combat until this time (the §6 predicate). */
  playerCombatUntil = -Infinity;
  /** Who kept the player in combat lately (see tickCombatPredicate). */
  private readonly recentFoes = new Set<Combatant>();
  /** Lock-on, set by the player's input (preferred target of sweeps). */
  private byId = new Map<string, Combatant>();
  private hostileTeams = new Set<string>();
  private wasInCombat = false;
  private projectileSeq = 0;
  /** Line-of-sight cache per viewer → seen (pruned when a combatant leaves). */
  private los = new Map<Combatant, Map<Combatant, { at: number; ok: boolean }>>();
  /** Auto-aggro radius per NPC (spawned hostiles attack on sight). */
  readonly aggro = new Map<string, number>();
  /**
   * Within this radius an NPC with an aggro radius notices a hostile without seeing it (it hears
   * it, or it was told where the player is: a quest's ambush). Default `HEAR`.
   */
  readonly hearing = new Map<string, number>();
  /** Route-finding around obstacles per driven NPC (src/ai/combat/pathing.ts). */
  private followers = new Map<Combatant, PathFollower>();
  /** Reused perception records (one per NPC; the brain copies what it keeps). */
  private perceptions = new Map<Combatant, Perception>();

  constructor(public env: CombatEnv = nullEnv) {
    this.tokens = new AttackTokens((targetId) => (targetId === this.player?.id ? this.turns() : 2));
  }

  // ------------------------------------------------------------------ registry

  add(c: Combatant): Combatant {
    if (this.byId.has(c.id)) this.remove(this.byId.get(c.id)!);
    this.list.push(c);
    this.byId.set(c.id, c);
    if (c.isPlayer) this.player = c;
    return c;
  }

  remove(c: Combatant) {
    const i = this.list.indexOf(c);
    if (i >= 0) this.list.splice(i, 1);
    this.byId.delete(c.id);
    this.tokens.forget(c.id);
    this.aggro.delete(c.id);
    this.hearing.delete(c.id);
    this.followers.delete(c);
    this.perceptions.delete(c);
    this.los.delete(c);
    for (const o of this.list) {
      if (o.target === c) o.target = null;
      if (o.lockTarget === c) o.lockTarget = null;
      this.los.get(o)?.delete(c);
    }
    if (this.player === c) this.player = null;
  }

  get(id: string): Combatant | undefined {
    return this.byId.get(id);
  }

  /** Teams that fight on sight (both directions). */
  setHostile(a: string, b: string, on = true) {
    for (const k of [`${a}|${b}`, `${b}|${a}`]) {
      if (on) this.hostileTeams.add(k);
      else this.hostileTeams.delete(k);
    }
  }

  /** Would `a` strike `b` on purpose? Different hostile teams, or one is fighting the other. */
  hostile(a: Combatant, b: Combatant): boolean {
    if (a === b) return false;
    if (a.target === b || b.target === a) return true;
    if (a.team === b.team) return false;
    return this.hostileTeams.has(`${a.team}|${b.team}`);
  }

  /** How many may go for the player at once. */
  private turns(): number {
    const n = DIFFICULTY[this.difficulty].tokens;
    if (this.difficulty !== 'normalis') return n;
    let on = 0;
    for (const c of this.list) if (c.active && !c.isPlayer && c.target === this.player && c.brain?.state !== 'flee') on++;
    return on >= CROWD && this.tokens.longest(this.player!.id, this.now) < JOIN ? n - 1 : n;
  }

  /** `a` fights `b` (and an idle `b` fights back). */
  engage(a: Combatant, b: Combatant) {
    if (a === b || !b.active) return;
    if (a.status !== 'active' && a.status !== 'yielded') return;
    if (a.target !== b) {
      a.target = b;
      a.march = null;
      if (a.brain) a.driven = true;
    }
    if (!b.isPlayer && b.brain && !b.target && b.active) {
      b.target = a;
      b.march = null;
      b.driven = true;
    }
  }

  /** Stop fighting (the NPC module takes the body back). */
  disengage(a: Combatant) {
    a.target = null;
    this.tokens.release(a.id);
    a.guardWanted = false;
    if (a.brain && a.brain.state !== 'yield' && a.brain.state !== 'down') a.brain.setState('idle');
  }

  /** Fighting (or being fought) right now. */
  isInCombat(c: Combatant): boolean {
    if (!c.active) return false;
    if (c.isPlayer) return this.playerInCombat;
    return !!c.target;
  }

  get playerInCombat(): boolean {
    return this.now < this.playerCombatUntil;
  }

  // ------------------------------------------------------------------ the step

  fixedStep(dt: number) {
    this.now += dt;
    for (const c of this.list) this.tickState(c, dt);
    for (const c of this.list) if (c.driven && c.status !== 'fled') this.think(c, dt);
    this.tickProjectiles(dt);
    this.tickCombatPredicate();
    this.tickBout(dt);
  }

  private tickState(c: Combatant, dt: number) {
    const now = this.now;
    if (c.ownsVitals && c.status !== 'dead') {
      c.vitals.inCombat = !!c.target || c.status === 'ko';
      c.vitals.tick(dt);
    }
    tickPoise(c.poise, dt);
    if (c.isPlayer) {
      const heavy = c.inventory ? c.inventory.items.get(c.inventory.equipped('body') ?? '')?.armor?.weightClass === 'heavy' : false;
      const enemies = this.list.reduce((n, o) => n + (o.active && o.target === c ? 1 : 0), 0);
      const max = playerPoise(c.stats, { heavyBody: heavy, shieldRaised: c.guardActive && !!c.shield, enemies });
      if (max !== c.poise.max) {
        if (max > c.poise.max) c.poise.current += max - c.poise.max;
        c.poise.max = max;
        c.poise.current = Math.min(c.poise.current, max);
      }
    }
    const st = c.vitals.stamina;
    if (st.current <= 0.5) c.winded = true;
    else if (c.winded && st.current >= Math.min(st.max, STAMINA_COSTS.exhaustedUntil)) c.winded = false;
    if (c.bleeds.length) {
      c.bleeds = c.bleeds.filter((t) => t > now);
      if (c.bleeds.length && c.active) this.dealDamage(c.lastHitBy ? (this.get(c.lastHitBy) ?? null) : null, c, 2 * c.bleeds.length * dt, { bleed: true });
    }
    // Dead of an open cut or a poison that runs on the character sheet: down, like anyone killed by a blow.
    if (c.isPlayer && c.active && c.vitals.dead) this.kill(c, c.lastHitBy ? (this.get(c.lastHitBy) ?? null) : null);
    if (c.status === 'ko' && now >= c.koUntil) this.wake(c);
    if (c.status !== 'active') {
      if (c.guardActive) this.setGuardActive(c, false);
      return;
    }
    if (c.stun && now >= c.stun.until) c.stun = null;
    if (c.motion && now >= c.motion.until) c.motion = null;
    if (c.action) this.tickAction(c, c.action);
    const can = c.guardWanted && now >= c.guardShutUntil && c.drawn && !c.stunned(now) && !c.attacking() && c.action?.kind !== 'dodge' && c.action?.kind !== 'draw' && c.action?.kind !== 'sheathe';
    if (can !== c.guardActive) this.setGuardActive(c, can);
  }

  private setGuardActive(c: Combatant, on: boolean) {
    c.guardActive = on;
    c.guardSince = on ? this.now : Infinity;
    c.vitals.blocking = on;
    c.view?.setBlocking(on);
  }

  private tickAction(c: Combatant, a: Action) {
    const now = this.now;
    switch (a.kind) {
      case 'charge': {
        c.view?.setCharge(0.3 + 0.7 * chargeFraction(now - a.start));
        if (now - a.start >= TIMING.power.autoRelease) this.releaseCharge(c, a.direction ?? 'none');
        return;
      }
      case 'dodge':
      case 'draw':
      case 'sheathe':
        if (now >= a.end) c.action = null;
        return;
      case 'kneel':
        return;
    }
    if (a.cancelAt !== undefined && now >= a.cancelAt) {
      c.view?.setCharge(0);
      c.action = null;
      return;
    }
    // The key is still down: the blade waits at the top of the swing.
    if (a.held && a.hitAt !== undefined && now >= a.hitAt - TIMING.strikeLead) {
      const wait = now - (a.hitAt - TIMING.strikeLead);
      a.hitAt += wait;
      a.end += wait;
      c.view?.holdAction?.(true);
      return;
    }
    if (!a.swished && a.hitAt !== undefined && !a.resolved && now >= a.hitAt - TIMING.swishLead) this.swish(c, a);
    if (!a.resolved && a.hitAt !== undefined && now >= a.hitAt + (a.viewed ? VIEW_GRACE : 0)) this.resolve(c, a);
    if (now >= a.end) {
      if (a.kind === 'light' || a.kind === 'riposte' || a.kind === 'sprint') c.lastLightEnd = now;
      if (c.action === a) c.action = null;
    }
  }

  // ------------------------------------------------------------------ verbs

  /** Free to start something: active, not stunned or netted, nothing else going on. */
  free(c: Combatant): boolean {
    return c.active && !c.stunned(this.now) && !c.entangled(this.now) && !c.action;
  }

  /** Light, power (NPC), bash, riposte, sprint, feint, net, sand kick. Returns false if refused. */
  startAttack(
    c: Combatant,
    kind: AttackKind,
    opts: { steady?: boolean; sprint?: boolean; held?: boolean; minWindup?: number; direction?: 'none' | 'forward' | 'sideways' | 'back'; weapon?: WeaponStats } = {},
  ): boolean {
    const now = this.now;
    if (!this.free(c) || !c.drawn) return false;
    if (c.winded && kind !== 'net' && kind !== 'sandKick') {
      this.env.cue('stamina', c);
      return false;
    }
    const weapon = opts.weapon ?? c.weapon;
    // A light attack on a target whose riposte window is open is a riposte (§6.4).
    if (kind === 'light' && !opts.sprint && this.riposteOpen(c, weapon)) kind = 'riposte';
    if (opts.sprint && kind === 'light') kind = 'sprint';
    const npc = !c.isPlayer;
    const phases = attackPhases(kind, weapon.speed, { npc, minWindup: opts.minWindup, answer: opts.steady });
    let chain = 1;
    if (kind === 'light') chain = now - c.lastLightEnd <= TIMING.chainGap && c.lastChain < 3 ? c.lastChain + 1 : 1;
    const power = kind === 'power';
    const cost = this.staminaCost(c, weapon, { power, bash: kind === 'bash', sprint: kind === 'sprint', none: kind === 'feint' || kind === 'net' || kind === 'sandKick' });
    if (cost > 0) c.vitals.drain('stamina', cost);
    const a: Action = {
      kind,
      start: now,
      phases,
      hitAt: now + phases.windup,
      end: now + attackLength(phases),
      resolved: false,
      chain,
      charge: power ? Math.min(phases.windup, COMBAT.attack.chargeMaxSec) : undefined,
      direction: power ? (opts.direction ?? 'none') : undefined,
      sprint: kind === 'sprint',
      unblockable: kind === 'net' || kind === 'sandKick',
      hyperArmor: power && ((c.weaponItem?.weight ?? 0) >= 2 || c.profile?.tier === 'boss'),
      weapon: opts.weapon,
      held: (opts.held && kind === 'light') || undefined,
    };
    if (kind === 'feint') {
      a.cancelAt = now + phases.windup * TIMING.feintCancel;
      a.end = a.cancelAt;
    }
    c.action = a;
    c.lastAttackAt = now;
    if (kind === 'light') {
      c.strung = now - c.lastLightEnd <= TIMING.stringGap ? c.strung + 1 : 1;
      c.lastChain = chain;
    } else c.strung = 0;
    c.caught = 0;
    const style = c.brain?.profile.style;
    if (opts.steady || (power && (style === 'heavy' || style === 'drunk'))) a.shrugs = true;
    if (opts.steady) a.steady = true;
    if (c.isPlayer) {
      this.bout?.attacked();
      c.assist = kind === 'feint' ? null : (this.env.assistTarget?.(c, weapon) ?? null);
    }
    this.playAttackClip(c, a);
    this.stepFor(c, a);
    if (power || kind === 'net') this.env.sfx(this.voice(c, 'grunt'), this.chest(c), 0.9);
    if (a.unblockable && c.target?.isPlayer) this.env.cue('unblockable', c);
    return true;
  }

  /** Is the foe in front of `c` open to a riposte, and in reach of it (§6.4)? */
  riposteOpen(c: Combatant, weapon = c.weapon): boolean {
    const t = this.preferredTarget(c);
    return !!t && t.riposteUntil > this.now && dist2D(t.position, c.position) <= meleeRange(weapon.reach, t.body.radius) + 0.6;
  }

  /** The attack key came up: a swing waiting at the top comes down. */
  releaseSwing(c: Combatant) {
    const a = c.action;
    if (!a?.held) return;
    a.held = false;
    c.view?.holdAction?.(false);
  }

  /** The key stayed down past the hold threshold: the waiting swing becomes a held power attack. */
  chargeSwing(c: Combatant): boolean {
    if (!c.action?.held) return false;
    c.action = null;
    c.motion = null;
    c.lastChain = 0;
    c.view?.holdAction?.(false);
    c.view?.cancelAction?.();
    return this.beginCharge(c);
  }

  /**
   * May the player call off the swing under way, for a dodge or a guard: before the blade comes
   * down, and again once half the recovery is over?
   */
  canBail(c: Combatant): boolean {
    const a = c.action;
    if (!a || !c.isPlayer || a.hitAt === undefined || !a.phases) return false;
    if (a.kind !== 'light' && a.kind !== 'sprint' && a.kind !== 'power' && a.kind !== 'riposte' && a.kind !== 'bash') return false;
    if (!a.resolved) return a.kind === 'light' && this.now < a.hitAt - TIMING.bailOut;
    return this.now >= a.end - a.phases.recovery * (1 - TIMING.recoverEarly);
  }

  /** Break off the player's own swing (canBail). */
  private bail(c: Combatant) {
    const a = c.action;
    if (!a) return;
    if (a.resolved && (a.kind === 'light' || a.kind === 'riposte' || a.kind === 'sprint')) c.lastLightEnd = this.now;
    c.action = null;
    if (!a.resolved) c.motion = null;
    c.view?.holdAction?.(false);
    c.view?.cancelAction?.();
  }

  /** Player: start holding a power attack (§6.1). */
  beginCharge(c: Combatant): boolean {
    if (!this.free(c) || !c.drawn) return false;
    if (c.winded) {
      this.env.cue('stamina', c);
      return false;
    }
    c.action = { kind: 'charge', start: this.now, end: Infinity, resolved: false, direction: 'none' };
    return true;
  }

  /** Player: latch a direction while charging (§6.1 direction latch). */
  latchDirection(c: Combatant, dir: 'none' | 'forward' | 'sideways' | 'back') {
    if (c.action?.kind === 'charge') c.action.direction = dir;
  }

  /** Release a held power attack: 0.15 s to the hit, 0.45 s recovery (÷ weapon speed). */
  releaseCharge(c: Combatant, direction?: 'none' | 'forward' | 'sideways' | 'back'): boolean {
    const ch = c.action;
    if (!ch || ch.kind !== 'charge') return false;
    const now = this.now;
    const held = now - ch.start;
    const dir = direction ?? ch.direction ?? 'none';
    c.action = null;
    const phases = attackPhases('power', c.weapon.speed);
    const cost = this.staminaCost(c, c.weapon, { power: true });
    c.vitals.drain('stamina', cost);
    const a: Action = {
      kind: 'power',
      start: now,
      phases,
      hitAt: now + phases.windup,
      end: now + attackLength(phases),
      resolved: false,
      charge: held,
      direction: dir,
      hyperArmor: (c.weaponItem?.weight ?? 0) >= 2,
    };
    c.action = a;
    c.lastAttackAt = now;
    if (c.isPlayer) {
      this.bout?.attacked();
      c.assist = this.env.assistTarget?.(c, c.weapon) ?? null;
    }
    this.playAttackClip(c, a, held);
    this.stepFor(c, a);
    this.env.sfx(this.voice(c, 'grunt'), this.chest(c), 0.9);
    return true;
  }

  /** Cancel a held charge (dodge, block). */
  cancelCharge(c: Combatant) {
    if (c.action?.kind === 'charge') {
      c.action = null;
      c.view?.setCharge(0);
    }
  }

  /**
   * Dodge in a world direction (unit; zero = a backstep): 2.5 m over 0.3 s, i-frames for the first
   * 0.12 s, 0.2 s recovery; 15 stamina, the third dodge within 1 s costs double (§6.1).
   */
  dodge(c: Combatant, dx: number, dz: number): boolean {
    const now = this.now;
    if (!c.active || c.stunned(now) || c.entangled(now)) return false;
    const a = c.action;
    // A dodge can cancel a charge, an attack's recovery, or the previous dodge's recovery.
    const inRecovery = a && a.hitAt !== undefined && a.resolved && now >= a.hitAt + (a.phases?.active ?? 0);
    const dodgeRecovery = a?.kind === 'dodge' && now >= a.start + TIMING.dodge.move;
    const bail = this.canBail(c);
    if (a && a.kind !== 'charge' && !inRecovery && !dodgeRecovery && !bail) return false;
    if (c.winded) {
      this.env.cue('stamina', c);
      return false;
    }
    if (a?.kind === 'charge') this.cancelCharge(c);
    else if (bail) this.bail(c);
    const recent = c.dodges.filter((t) => now - t < TIMING.dodge.window);
    const cost = STAMINA_COSTS.dodge * (recent.length >= 2 ? 2 : 1);
    c.vitals.drain('stamina', cost);
    recent.push(now);
    c.dodges = recent;
    let x = dx;
    let z = dz;
    const len = Math.hypot(x, z);
    if (len < 1e-3) {
      x = -Math.sin(c.heading);
      z = -Math.cos(c.heading);
    } else {
      x /= len;
      z /= len;
    }
    const D = TIMING.dodge;
    c.action = { kind: 'dodge', start: now, end: now + D.move + D.recovery, resolved: true, dx: x, dz: z };
    c.strung = 0;
    c.view?.play(dodgeClip(c.heading, x, z));
    c.iframesUntil = now + D.iframes;
    const v = D.distance / D.move;
    c.motion = { vx: x * v, vz: z * v, until: now + D.move, accel: 60 };
    this.env.sfx('cloth.rustle', this.chest(c), 0.6);
    return true;
  }

  /** An NPC hops off the line of a blow: no untouchable moment as in a dodge, only the ground it covers. */
  hop(c: Combatant, dx: number, dz: number, distance = TIMING.hop.distance): boolean {
    if (!this.free(c) || c.winded) return false;
    const now = this.now;
    const H = TIMING.hop;
    const len = Math.hypot(dx, dz) || 1;
    const x = dx / len;
    const z = dz / len;
    // Not into a wall, nor off a landing: cornered, he has to stand.
    const p = c.position;
    if (this.env.nav?.blocked(p.x, p.z, p.x + x * distance, p.z + z * distance, p.y, c.body.radius)) return false;
    c.action = { kind: 'dodge', start: now, end: now + H.move + H.settle, resolved: true, dx: x, dz: z };
    const v = distance / H.move;
    c.motion = { vx: x * v, vz: z * v, until: now + H.move, accel: 60 };
    c.view?.play(dodgeClip(c.heading, x, z), { speed: 1.25 });
    this.env.sfx('cloth.rustle', this.chest(c), 0.6);
    return true;
  }

  /** Raise or lower the guard (it takes 0.1 s to protect). */
  setGuard(c: Combatant, wanted: boolean) {
    c.guardWanted = wanted;
  }

  /** A parry attempt: the window runs from now (§6.4). */
  pressParry(c: Combatant) {
    if (this.canBail(c)) this.bail(c);
    c.parryAt = this.now;
    c.parryUsed = false;
  }

  /** Parry window for a defender (difficulty, Practised Parry, the accessibility override). */
  parryWindow(c: Combatant): number {
    const o = this.env.parryWindowOverride();
    if (c.isPlayer && o !== null && o > 0) return o;
    return parryWindow(c.stats, c.isPlayer ? this.difficulty : 'normalis');
  }

  /** Draw or sheathe (0.5 s). */
  setDrawn(c: Combatant, drawn: boolean): boolean {
    if (drawn === c.drawn) return true;
    if (!c.active || c.action || c.stunned(this.now)) return false;
    c.drawn = drawn;
    c.action = { kind: drawn ? 'draw' : 'sheathe', start: this.now, end: this.now + (drawn ? TIMING.draw : TIMING.sheathe), resolved: true };
    c.view?.play(drawn ? 'drawWeapon' : 'sheathWeapon');
    c.view?.setDrawn(drawn);
    if (c.weapon.class === 'blade') this.env.sfx(drawn ? 'weapon.draw' : 'weapon.sheathe', this.chest(c), 0.8);
    if (!drawn) c.guardWanted = false;
    // Drawing a blade in a brawl makes it an assault (§6.9).
    if (drawn && c.brawl && c.weapon.class !== 'unarmed' && !c.weapon.practice) {
      for (const o of this.list) o.brawl = false;
      this.env.emit('combat:brawlEscalated', { by: c.id });
    }
    return true;
  }

  /** Caught in a net: no moving, attacking or dodging; a shield can still be raised (§6.8). */
  entangle(c: Combatant, seconds: number, by?: Combatant) {
    if (!c.active) return;
    if (c.action?.kind === 'charge') c.view?.setCharge(0);
    if (c.action && c.action.kind !== 'kneel') c.action = null;
    c.entangledUntil = this.now + seconds;
    c.parryUsed = true;
    c.view?.play('hitFront');
    this.env.cue('entangled', c);
    this.env.sfx('cloth.rustle', this.chest(c));
    if (by) this.env.emit('combat:hit', this.hitEvent(by, c, { kind: 'net', damage: 0 }));
  }

  /** One struggle press (E or F): −0.4 s of entanglement. */
  struggle(c: Combatant): boolean {
    if (!c.entangled(this.now)) return false;
    c.entangledUntil -= TIMING.net.perPress;
    c.view?.play('hitBack');
    if (!c.entangled(this.now)) this.env.cue('free', c);
    return true;
  }

  // ------------------------------------------------------------------ hits

  /** The sound of the swing itself, just ahead of the blow. */
  private swish(c: Combatant, a: Action) {
    a.swished = true;
    if (a.kind === 'net' || a.kind === 'sandKick' || a.kind === 'feint' || a.kind === 'shoot') return;
    const speed = (a.weapon ?? c.weapon).speed * (a.shrugs ? 0.8 : 1);
    this.env.sfx(speed >= 1.2 ? 'swing.fast' : speed >= 0.95 ? 'swing.medium' : 'swing.slow', this.chest(c), c.isPlayer ? 1.1 : 1);
  }

  private viewHit(c: Combatant, a: Action) {
    if (c.action === a && !a.resolved && a.hitAt !== undefined && this.now >= a.hitAt - 0.12) this.resolve(c, a);
  }

  private resolve(c: Combatant, a: Action) {
    a.resolved = true;
    if (a.kind === 'shoot') return this.release(c);
    if (a.kind === 'net') return this.throwNet(c);
    if (a.kind === 'sandKick') return this.sandKick(c);
    if (a.kind === 'feint') return;
    const weapon = a.weapon ?? c.weapon;
    if (!a.swished) this.swish(c, a);
    const targets = this.sweepTargets(c, a, weapon);
    const missed = targets.every((t) => this.now < t.iframesUntil);
    if (c.isPlayer && missed) c.missedAt = this.now;
    for (const t of targets) this.applyHit(c, t, a, weapon);
    if (missed && a.shrugs && a.kind !== 'bash' && c.action === a) this.overcommitted(c, a);
    if (c.isPlayer) this.env.emit('combat:swing', { attackerId: c.id, power: a.kind === 'power', hits: targets.length, reach: BODY.handDist + weapon.reach });
  }

  /** The levels for the story: foes don't learn, and nothing costs more than it did. */
  get easy() {
    return this.difficulty === 'tiro' || this.difficulty === 'facilis';
  }

  /** Struck in the middle of his own swing, or reeling, by an answer or a big man's blow: he walked into it (not on the easy levels). */
  private caughtOut(a: Action, def: Combatant): boolean {
    if (a.kind === 'bash' || !(a.steady || a.shrugs) || this.easy) return false;
    return def.stunned(this.now) || def.attacking();
  }

  /** A big swing that met nothing carries the man on: open for a while; a drunk stumbles after it, or goes down. */
  private overcommitted(c: Combatant, a: Action) {
    const D = TIMING.drunk;
    if (c.brain?.profile.style !== 'drunk') {
      a.end += TIMING.overcommit;
      return;
    }
    if (this.env.rng() < D.fall) {
      this.pitchOver(c);
      this.env.sfx('hit.punch', c.position, 0.9);
      this.env.sfx(this.voice(c, 'pain'), this.chest(c), 0.7);
    } else {
      c.action = null;
      c.stun = { kind: 'stagger', until: this.now + D.stagger };
      c.view?.play('lurch');
      this.env.sfx(this.voice(c, 'grunt'), this.chest(c), 0.7);
    }
    // Wherever he is pointing, that is where he goes.
    c.motion = { vx: Math.sin(c.heading) * 1.9, vz: Math.cos(c.heading) * 1.9, until: this.now + 0.55, accel: 20 };
  }

  /** Who the swing touches: the hand-socket sweep (geometry.ts) against every capsule in reach. */
  sweepTargets(c: Combatant, a: Action, weapon: WeaponStats): Combatant[] {
    const type = a.kind === 'bash' ? 'blunt' : attackTypeFor(weapon, { chain: a.chain, power: a.kind === 'power', direction: a.direction });
    const sweep = a.kind === 'power' && a.direction === 'sideways';
    const arc = arcFor(type, { sweep, overhead: a.kind === 'power' && (a.direction ?? 'none') === 'none', bash: a.kind === 'bash' });
    const pivot = tmpA;
    const s = c.body.height / BODY.height;
    if (!c.view?.shoulder(pivot)) pivot.set(c.position.x, c.position.y + BODY.shoulder * s, c.position.z);
    let handDist = BODY.handDist;
    let handY = pivot.y - 0.1;
    if (c.view?.hand(tmpB)) {
      const fx = Math.sin(c.heading);
      const fz = Math.cos(c.heading);
      // Along the facing: what the hand reaches in front of the shoulder line.
      handDist = clamp((tmpB.x - pivot.x) * fx + (tmpB.z - pivot.z) * fz, BODY.minHand, BODY.maxHand);
      handY = tmpB.y;
    }
    // The player's aim is forgiven a little: a longer reach and a wider arc than an NPC's.
    const R = TIMING.playerReach;
    const spec = {
      x: pivot.x,
      y: pivot.y,
      z: pivot.z,
      heading: c.heading,
      handDist,
      reach: (a.kind === 'bash' ? 0.35 : weapon.reach) + (c.isPlayer ? R.extra : 0),
      arc: c.isPlayer ? Math.min(arc * R.arc, R.maxArcDeg * DEG) : arc,
      y0: Math.min(handY, pivot.y) - 0.95,
      y1: Math.max(handY, pivot.y) + 0.6,
    };
    const hits: { o: Combatant; ang: number; rank: number }[] = [];
    // The player's blows land on whoever they touch: anyone, anywhere (an attack on someone who
    // wasn't an enemy is an assault, §14.1). People in reach who aren't combatants yet are adopted
    // first so the blow can land. NPCs strike only their enemies (§6.1, AC-22).
    const power = a.kind === 'power';
    if (c.isPlayer) this.env.adoptNear?.(c, spec.handDist + spec.reach + 0.8, { power });
    const aim = c.isPlayer ? (c.assist ?? c.lockTarget ?? c.target) : (c.lockTarget ?? c.target);
    for (const o of this.list) {
      if (o === c || o.status === 'dead' || o.status === 'fled' || o.status === 'ko') continue;
      const hostile = this.hostile(c, o);
      if (!c.isPlayer && !hostile) continue;
      const yielded = o.status === 'yielded';
      // A sweep passes over the kneeling; the player's other blows take them only when they are
      // what the attack was aimed at.
      if (yielded && (sweep || (c.isPlayer && o !== aim))) continue;
      const p = o.position;
      // Another floor (a turn of the stair above, a cell below): out of reach.
      if (dy(p, c.position) > HEIGHT.melee) continue;
      const ang = sweepCapsule(spec, { x: p.x, z: p.z, y0: p.y + (yielded ? -0.3 : 0.1), y1: p.y + o.body.height, r: o.body.radius });
      if (ang < 0 || !this.sight(c, o)) continue;
      // Preference: the one aimed at, then an enemy on its feet, then anyone else.
      hits.push({ o, ang, rank: o === aim ? 0 : hostile ? 1 : 2 });
    }
    if (!hits.length) return [];
    if (sweep) return hits.map((h) => h.o);
    hits.sort((x, y) => x.rank - y.rank || x.ang - y.ang);
    return [hits[0].o];
  }

  /** Resolve one blow from `att` on `def` (§6.2–6.5, §6.7, §6.9, §6.10); none across floors. */
  applyHit(att: Combatant, def: Combatant, a: Action, weapon: WeaponStats = a.weapon ?? att.weapon) {
    if (dy(att.position, def.position) > HEIGHT.melee) return;
    this.land(att, def, a, weapon, null);
  }

  /**
   * A blow, or an arrow (`arrow` set): an arrow can't be parried, is blocked by a guard facing
   * where it came from (±70°) and then stops dead (the guard pays the stamina of a light blow), and
   * neither ripostes, takes down nor shoves.
   */
  private land(att: Combatant, def: Combatant, a: Action, weapon: WeaponStats, arrow: Projectile | null) {
    const now = this.now;
    const bout = this.bout;
    const player = att.isPlayer || def.isPlayer;
    // A blow by the player on someone who wasn't an enemy: an assault, with no skill XP and no
    // sneak bonus unless the player was deliberately sneaking.
    // (In a brawl whoever is in it is fair game: a fist that finds the player's own side is not one.)
    const bystander = att.isPlayer && !def.isPlayer && !this.hostile(att, def) && !(att.brawl && def.brawl);
    if (bystander && def.active) {
      if (this.accident(att, def)) return this.graze(att, def);
      att.aggressor = true;
      this.lastAssaultAt = now;
      this.env.emit('combat:assault', { attackerId: att.id, victimId: def.id, lawfulVictim: def.lawful });
    }
    if (now < def.iframesUntil) {
      if (a.unblockable && def.isPlayer) bout?.event('dodge-unblockable');
      return;
    }
    const toAtt = arrow ? angleTo(def.heading, -arrow.vx, -arrow.vz) : angleTo(def.heading, att.position.x - def.position.x, att.position.z - def.position.z);
    const frontal = Math.abs(toAtt) <= (arrow ? TIMING.arrow.blockArc * DEG : FRONT);
    const behind = Math.abs(toAtt) > 120 * DEG;
    const power = a.kind === 'power';
    const yieldedVictim = def.status === 'yielded';

    // Parry (§6.4): a press in the window before impact, facing the blow.
    let parryAsBlock = false;
    if (
      !arrow &&
      def.active &&
      !a.unblockable &&
      frontal &&
      def.drawn &&
      !def.parryUsed &&
      !def.entangled(now) &&
      !def.stunned(now) &&
      !def.attacking() &&
      now - def.parryAt <= this.parryWindow(def)
    ) {
      def.parryUsed = true;
      // A blade turns a big swing aside too [design; the GDD counts it a block]: most people start with
      // no shield, and the first lesson is a wound-up cudgel. It costs the arm some strength.
      const pr = resolveParry({ attackerPoiseMax: att.poise.max, power, withShield: !!def.shield || def.isPlayer });
      if (power && !def.shield) def.vitals.drain('stamina', TIMING.turnAsideStamina);
      if (pr.parried) {
        this.onParry(att, def, pr.attackerPoiseLoss, pr.attackerStagger, pr.riposteWindow);
        return;
      }
      parryAsBlock = true;
    }
    const blocking = def.active && !a.unblockable && frontal && (parryAsBlock || (def.guardActive && now - def.guardSince >= TIMING.guardUp));

    const unaware = !def.isPlayer && def.active && !def.target && (def.brain?.state ?? 'idle') === 'idle' && (!bystander || att.sneaking);
    const riposte = !arrow && def.riposteUntil > now && def.active;
    if (riposte) def.riposteUntil = -Infinity;
    const finisher = riposte && def.healthFrac() <= COMBAT.parry.finisherAtHealth;
    const soldier = def.profile?.tier === 'miles' || def.profile?.tier === 'elite';
    const atk = arrow
      ? computeAttack(att.stats, weapon, { sneak: unaware, item: att.ranged === weapon ? att.rangedItem : undefined, vsSoldier: soldier, vsBeast: !def.human, critRoll: this.env.rng() })
      : computeAttack(att.stats, weapon, {
          chain: a.chain,
          power,
          chargeSeconds: a.charge,
          direction: a.direction ?? 'none',
          sprint: a.sprint,
          bash: a.kind === 'bash',
          riposte,
          sneak: unaware,
          item: a.weapon ? undefined : att.weaponItem,
          condition: a.weapon ? 1 : att.weaponCondition,
          vsSoldier: soldier,
          vsBeast: !def.human,
          critRoll: this.env.rng(),
        });

    // Fists or a fustis from behind on an unaware human up to veteran: instant knockout (§6.7).
    if (!arrow && atk.takedown && behind && def.human && (TIER_RANK[def.profile?.tier ?? 'thug'] ?? 9) <= TIER_RANK.veteran) {
      this.knockout(def, att);
      if (att.isPlayer) att.sheet?.useSkill('brawling', XP.brawling.knockout);
      if (player) this.env.feedback('heavy', { att, def, kill: true });
      return;
    }

    const shield = this.effectiveShield(def);
    const hit = resolveHit({
      attack: atk,
      armor: def.armor,
      family: def.family,
      defender: def.stats,
      block: blocking
        ? {
            stats: def.stats,
            shield,
            twoHanded: !shield && (def.weapon.class === 'spear' || !!def.weapon.twoHanded),
            fists: !shield && def.weapon.class === 'unarmed',
            stamina: def.vitals.stamina.current,
            condition: def.shieldCondition,
            formation: this.formationBonus(def),
          }
        : undefined,
      mult: difficultyMult(this.difficulty, att.isPlayer, def.isPlayer) * (def.isPlayer && this.caughtOut(a, def) ? (this.difficulty === 'normalis' ? TIMING.answer.caught : TIMING.answer.caughtHard) : 1),
    });
    // A guarded arrow stops dead in the shield or on the blade.
    if (arrow && hit.blocked) hit.damage = 0;

    if (hit.blocked) {
      def.vitals.drain('stamina', hit.blockStamina);
      if (hit.guardBroken) {
        this.stagger(def, TIMING.guardBreak, arrow ? null : att, 'guardBreak');
        this.env.sfx('block.metal', this.chest(def));
      } else {
        def.view?.play('blockHit');
        if (!arrow) this.push(def, att, TIMING.steps.blockImpact, 0.15);
        if (!arrow) this.caughtOnGuard(att, def, a, power, !!shield);
        this.env.sfx(arrow ? (shield ? 'arrow.impact.wood' : 'clash.metal') : shield ? 'block.shield' : weapon.class === 'blade' || weapon.class === 'spear' ? 'clash.metal' : 'hit.punch', this.chest(def));
      }
      if (def.isPlayer) {
        def.sheet?.useSkill('shield', XP.shield.block + XP.shield.perAbsorbed * Math.max(0, atk.damage - hit.damage));
        if (shield) def.inventory?.wear('offHand', atk.damage);
      }
    }

    // Who struck comes first: a yield or flight the blow causes reads it ('actor:yielded' → the decision).
    def.lastHitAt = now;
    def.lastHitBy = att.id;
    const outcome = this.dealDamage(att, def, hit.damage, { finisher, weapon });

    let stagger = 'none';
    // Shoved in the middle of a string of cuts: off balance for a moment, whatever his poise.
    if (a.kind === 'bash' && a.steady && def.isPlayer && !hit.blocked && def.active && !def.stunned(now)) {
      this.stagger(def, TIMING.shove.stagger, att);
      this.push(def, att, TIMING.shove.push, 0.25);
      stagger = 'stagger';
    } else if (a.steady && def.isPlayer && !hit.blocked && def.active && def.attacking()) {
      // Caught in the middle of the next cut: that one is not coming.
      def.action = null;
      def.motion = null;
      def.view?.holdAction?.(false);
      def.view?.setCharge(0);
      def.stun = { kind: 'stagger', until: now + TIMING.answer.flinch };
      def.view?.play(hitClipFor(toAtt));
      stagger = 'flinch';
    } else if (def.active && def.status === 'active') {
      const heavy = power || a.kind === 'bash' || a.kind === 'sprint';
      // A big swing isn't stopped by a light blow; a heavy one stops anybody's but a boss's.
      const winding = def.inWindup(now);
      const steady = !!def.action?.hyperArmor && (def.isPlayer || !!def.boss || !heavy);
      const immune = winding && (steady || (!!def.action?.shrugs && !heavy));
      // A heavy blow that carries nearly the victim's whole poise floors them (combat/knockdown.ts).
      const knockdown = floorsTarget({ heavy, blocked: hit.blocked, poiseDamage: hit.poise, poiseMax: def.poise.max, braced: def.inWindup(now), boss: !!def.boss, isPlayer: def.isPlayer });
      // A shield takes the weight of a light cut as well as its edge: no beating a man off his feet through it.
      const poise = hit.blocked && shield && !def.isPlayer && !heavy && a.kind === 'light' && !this.easy ? hit.poise * TIMING.shieldTakes : hit.poise;
      const pr = applyPoiseDamage(def.poise, poise, { heavy, immune, riposte, knockdown });
      stagger = pr.result;
      if (pr.result === 'stagger') {
        this.stagger(def, pr.seconds, arrow ? null : att, 'stagger');
        if (pr.riposteWindow) def.riposteUntil = now + COMBAT.parry.riposteWindow;
      } else if (pr.result === 'knockdown') this.knockdown(def, arrow ? null : att);
      else if (pr.result === 'flinch') this.flinch(def, att, toAtt, heavy && !def.isPlayer && !def.boss);
      else if (!hit.blocked && !def.action) def.view?.play(hitClipFor(toAtt));
      // The body rocks away from the blow (an additive spring on top of the hit clip), left or right.
      if (hit.damage > 0 || hit.blocked) {
        const bx = arrow ? arrow.vx : def.position.x - att.position.x;
        const bz = arrow ? arrow.vz : def.position.z - att.position.z;
        def.view?.impact?.(bx, bz, (arrow ? 0.4 : power ? 1 : 0.65) * (hit.blocked ? 0.35 : 1) * (stagger === 'knockdown' ? 0.5 : 1));
      }
      // A blow that lands shoves its target back a little (more for a power blow): the hit reads.
      if (!arrow && !hit.blocked && player && (stagger === 'none' || stagger === 'flinch')) this.push(def, att, power ? TIMING.steps.knockPower : TIMING.steps.knockLight, power ? 0.22 : 0.14);
      if (heavy && !arrow && !def.isPlayer && stagger !== 'knockdown') this.intoWall(def, att);
    }

    if (!hit.blocked) {
      this.env.sfx(arrow ? 'arrow.impact.flesh' : atk.damageType === 'blunt' ? 'hit.punch' : 'hit.flesh', this.chest(def), player ? 1.3 : 1);
      // Weight under a blade blow the player is part of: a body thump, louder for a power blow.
      if (!arrow && player && atk.damageType !== 'blunt') this.env.sfx('hit.punch', this.chest(def), power ? 1.1 : 0.65);
      if (def.status === 'active') this.env.sfx(this.voice(def, 'pain'), this.chest(def), 0.8);
      if (def.isPlayer) {
        this.env.emit('ui:hit', { x: att.position.x, z: att.position.z });
        const worn = def.inventory?.worn().map((w) => w.def) ?? [];
        const skill = armorSkillFor(worn);
        if (skill) def.sheet?.useSkill(skill, Math.min(XP.armor.max, XP.armor.hit + XP.armor.perDamage * hit.damage));
        def.inventory?.wear('body', hit.damage);
      }
      if (hit.bleedChance > 0 && this.env.rng() < hit.bleedChance && def.active) {
        if (def.isPlayer) def.sheet?.applyCondition('cruentus');
        else if (def.bleeds.length < 3) def.bleeds.push(now + 6);
      }
    }
    if (player) this.env.feedback(finisher || riposte ? 'heavy' : power && !hit.blocked ? 'power' : 'light', { att, def, blocked: hit.blocked, kill: outcome === 'dead' || outcome === 'ko' });

    if (att.isPlayer) {
      const xp = bystander ? null : this.attackXp(weapon, { power, riposte, sneak: unaware, bash: a.kind === 'bash' });
      if (xp) att.sheet?.useSkill(xp.skill, xp.amount);
      if (!a.weapon && !arrow) att.inventory?.wear('mainHand', hit.damage);
      if (bout && bout.foes.has(def.id)) {
        if (yieldedVictim) bout.event('strike-yielded');
        else if (finisher) bout.event('finisher');
        else if (riposte) bout.event('riposte');
        else if (power && !hit.blocked) bout.event('power-hit');
      }
    }

    // Striking down a yielded foe is the "kill" choice, made with the sword (§6.9, §6.10).
    if (yieldedVictim && att.isPlayer && (outcome === 'dead' || outcome === 'ko')) {
      if (bout?.foes.has(def.id)) {
        if (!bout.over) bout.decide(false);
        // lud-01's missio objective hears the choice made with the sword.
        this.env.emit('content:missio', { spared: false });
      }
      this.env.emit('combat:yieldChoice', { actorId: def.id, choice: 'kill' });
    }
    this.env.emit('combat:hit', this.hitEvent(att, def, { kind: arrow ? 'arrow' : a.kind, damage: hit.damage, blocked: hit.blocked, power, riposte, finisher, sneak: unaware, stagger }));
    if (outcome === 'hit' && !def.isPlayer && def.active && def.target !== att) {
      const wasIdle = !def.target;
      this.engage(def, att);
      if (wasIdle) this.callHelp(def);
    }
  }

  /** The mishaps of the last minute (their times) and who was hit in them, and when first. */
  private readonly mishaps: number[] = [];
  private readonly grazed = new Map<string, number>();
  private lastAssaultAt = -Infinity;

  /** Was this blow on a bystander a stray one in a fight with real enemies (TIMING.graze)? Records it if so. */
  private accident(att: Combatant, def: Combatant): boolean {
    const G = TIMING.graze;
    const now = this.now;
    // Meant for them, from hiding, or by someone who already set upon people here: no accident.
    if (att.aggressor || att.sneaking || att.assist === def || att.lockTarget === def) return false;
    if (!this.list.some((o) => o !== def && !o.isPlayer && o.active && o.target === att && dist2D(o.position, att.position) <= G.foeWithin)) return false;
    while (this.mishaps.length && now - this.mishaps[0] > G.memory) this.mishaps.shift();
    for (const [id, t] of this.grazed) if (now - t > G.memory) this.grazed.delete(id);
    const first = this.grazed.get(def.id);
    if (first !== undefined && now - first > G.spree) return false;
    const last = this.mishaps[this.mishaps.length - 1];
    if (last === undefined || now - last > G.spree) {
      if (this.mishaps.length >= G.most) return false;
      this.mishaps.push(now);
    }
    if (first === undefined) this.grazed.set(def.id, now);
    return true;
  }

  /** Something thrown from the crowd: no harm, but whoever has no guard up that way loses the moment. */
  pelted(c: Combatant, from: { x: number; z: number }, seconds: number) {
    if (!c.active || this.now < c.iframesUntil) return;
    const toIt = angleTo(c.heading, from.x - c.position.x, from.z - c.position.z);
    this.env.sfx(c.guardActive && Math.abs(toIt) <= FRONT ? 'block.shield' : 'hit.punch', this.chest(c), 0.8);
    if (c.guardActive && Math.abs(toIt) <= FRONT) return;
    c.view?.impact?.(c.position.x - from.x, c.position.z - from.z, 0.6);
    this.stagger(c, seconds, null);
  }

  /** A scratch and a fright: they yelp and flinch, and the NPC module sees them off ('combat:graze'). No fight, no crime. */
  private graze(att: Combatant, def: Combatant) {
    const v = def.vitals;
    const hurt = Math.min(v.health.max * TIMING.graze.damage, v.health.current * 0.5);
    if (hurt > 0 && !v.invulnerable) v.damage(hurt, att.id);
    def.lastHitAt = this.now;
    const toAtt = angleTo(def.heading, att.position.x - def.position.x, att.position.z - def.position.z);
    if (!def.action) def.view?.play(hitClipFor(toAtt));
    def.view?.impact?.(def.position.x - att.position.x, def.position.z - att.position.z, 0.4);
    this.env.sfx('hit.punch', this.chest(def), 0.6);
    this.env.sfx(this.voice(def, 'pain'), this.chest(def), 1);
    this.env.emit('combat:graze', { attackerId: att.id, victimId: def.id });
  }

  /**
   * What a guard is worth and what opens it: a light blow springs back off it and leaves the striker
   * open; an NPC's guard is beaten down by a heavy blow and shoved right aside by a bash (the next
   * cut is a riposte).
   */
  private caughtOnGuard(att: Combatant, def: Combatant, a: Action, power: boolean, shield: boolean) {
    const now = this.now;
    if (now - def.caughtAt > 1.6) def.caught = 0;
    def.caught++;
    def.caughtAt = now;
    const O = TIMING.openGuard;
    if (a.kind === 'bash' && !def.isPlayer && !def.boss) {
      def.guardShutUntil = now + O.bash;
      this.stagger(def, O.bash, att, 'guardBreak');
      def.riposteUntil = now + O.bash;
      return;
    }
    if (power || a.kind === 'sprint') {
      if (!def.isPlayer) def.guardShutUntil = now + O.power;
      return;
    }
    // A shove against a raised guard gets nowhere, and leaves the man who gave it open.
    if (a.kind === 'bash' && !att.isPlayer) {
      a.end = Math.max(a.end, now + TIMING.shove.caught);
      return;
    }
    // A club beats on a guard; a blade springs back off it.
    if (a.kind !== 'light' || att.action !== a || (att.isPlayer && (att.weapon.class === 'blunt' || att.weapon.twoHanded))) return;
    a.end = Math.max(a.end, now + (shield ? TIMING.recoil.shield : TIMING.recoil.weapon));
    att.lastChain = 0;
    att.view?.play('recoil');
  }

  private onParry(att: Combatant, def: Combatant, poiseLoss: number, staggerS: number, window: number) {
    const now = this.now;
    att.poise.current = Math.max(0, att.poise.current - poiseLoss);
    this.stagger(att, staggerS, def, 'stagger');
    att.riposteUntil = now + window;
    def.view?.play('blockHit');
    this.env.sfx(def.shield ? 'block.shield' : 'clash.metal', this.chest(def));
    if (att.isPlayer || def.isPlayer) this.env.feedback('heavy', { att, def, parried: true });
    if (def.isPlayer) {
      def.sheet?.useSkill('shield', XP.shield.parry);
      if (this.bout?.foes.has(att.id)) this.bout.event('parry');
    }
    this.env.emit('combat:parry', { defenderId: def.id, attackerId: att.id });
    this.env.emit('combat:hit', this.hitEvent(att, def, { kind: att.action?.kind ?? 'light', damage: 0, parried: true, stagger: 'stagger' }));
    if (!def.isPlayer && !def.target) this.engage(def, att);
  }

  /**
   * Apply health damage with the §6.9 rules: practice arms, knockout weapons, brawls and essential
   * NPCs knock out instead of killing; an NPC that can yield doesn't die from the blow that
   * crosses its yield threshold (bosses never skip their yield); a finisher takes the rest.
   */
  dealDamage(att: Combatant | null, def: Combatant, amount: number, o: { finisher?: boolean; weapon?: WeaponStats; bleed?: boolean } = {}): 'hit' | 'ko' | 'dead' | 'yield' | 'flee' {
    const v = def.vitals;
    if (def.status === 'dead' || def.status === 'ko' || !(amount > 0) || v.invulnerable) return 'hit';
    const max = v.health.max;
    const hp = v.health.current;
    const yieldAt = def.brain?.profile.yieldAt ?? def.profile?.yieldAt ?? 0;
    const canYield = !def.isPlayer && def.status === 'active' && yieldAt > 0 && !def.yieldedOnce && !def.profile?.beast;
    const floor = canYield && hp > yieldAt * max ? yieldAt * max : 0;
    if (o.finisher) amount = Math.max(amount, hp - floor);
    const dealt = floor > 0 ? Math.min(amount, hp - floor) : amount;
    const nonLethal = this.nonLethal(att, def, o.weapon);
    if (nonLethal && dealt >= hp - 1e-6) {
      v.set('health', 0);
      if (att) v.lastDamageSource = att.id;
      this.knockout(def, att);
      return 'ko';
    }
    v.damage(dealt, att?.id);
    if (v.dead) {
      this.kill(def, att);
      return 'dead';
    }
    if (!def.isPlayer && def.status === 'active') {
      const f = v.fraction('health');
      if (canYield && f <= yieldAt + 1e-6) {
        if (def.brain?.profile.prefersFlee) {
          this.startFlee(def);
          return 'flee';
        }
        this.yieldNpc(def, att);
        return 'yield';
      }
      const fleeAt = def.brain?.profile.fleeAt ?? def.profile?.fleeAt ?? 0;
      if (fleeAt > 0 && f <= fleeAt && def.brain?.state !== 'flee') {
        this.startFlee(def);
        return 'flee';
      }
    }
    return 'hit';
  }

  /** §6.9 / §6.10: does 0 health mean a knockout rather than death? */
  nonLethal(att: Combatant | null, def: Combatant, weapon?: WeaponStats): boolean {
    if (def.essential) return true;
    if (this.bout?.lusio && (def.isPlayer || this.bout.foes.has(def.id))) return true;
    if (def.brawl && (!att || att.brawl)) return true;
    const w = weapon ?? att?.weapon;
    if (!w || !def.human) return false;
    if (w.practice) return true;
    const tags = att?.weaponItem?.tags ?? [];
    if (w.class === 'unarmed' || tags.includes('knockout')) return true;
    if (tags.includes('knockout-miles')) {
      const rank = TIER_RANK[def.profile?.tier ?? (def.isPlayer ? 'miles' : 'thug')] ?? 9;
      const subdue = !!att?.stats.hasFlag('perk-brawling-subdue') && def.profile?.tier !== 'boss';
      return rank <= TIER_RANK.miles || subdue;
    }
    return false;
  }

  // ------------------------------------------------------------------ reactions

  stagger(c: Combatant, seconds: number, by: Combatant | null, kind: 'stagger' | 'guardBreak' = 'stagger') {
    if (!c.active) return;
    if (c.action?.kind === 'charge') c.view?.setCharge(0);
    if (c.action && c.action.kind !== 'kneel') c.action = null;
    c.stun = { kind, until: this.now + seconds };
    c.view?.play('stagger', { speed: clamp(1.15 / seconds, 0.6, 1.6) });
    if (by) this.push(c, by, seconds >= 1.2 ? TIMING.steps.staggerLong : TIMING.steps.staggerShort, 0.4);
  }

  knockdown(c: Combatant, by: Combatant | null) {
    if (!c.active) return;
    if (c.action && c.action.kind !== 'kneel') c.action = null;
    c.stun = { kind: 'knockdown', until: this.now + TIMING.knockdownTime };
    c.view?.play('knockdown', { speed: 2.75 / TIMING.knockdownTime });
    if (by) this.push(c, by, TIMING.steps.knockdown, 0.5);
  }

  /** Down on his face, the way he was going: a drunk after his own swing. */
  private pitchOver(c: Combatant) {
    c.action = null;
    c.stun = { kind: 'knockdown', until: this.now + TIMING.knockdownTime };
    c.view?.play('pitchOver', { speed: 2.75 / TIMING.knockdownTime });
    // His own weight takes him on, unless there is a wall.
    const F = TIMING.drunk.carry;
    const x = Math.sin(c.heading);
    const z = Math.cos(c.heading);
    const p = c.position;
    if (this.env.nav?.blocked(p.x, p.z, p.x + x * F.distance, p.z + z * F.distance, p.y, c.body.radius)) return;
    c.motion = { vx: (x * F.distance) / F.time, vz: (z * F.distance) / F.time, until: this.now + F.time, accel: 60 };
  }

  /** A flinch interrupts only a light wind-up, never a block, a dodge or a recovery (§6.5). */
  private flinch(c: Combatant, by: Combatant, toAtt: number, heavy = false) {
    const a = c.action;
    const lightish = a && (a.kind === 'light' || a.kind === 'riposte' || a.kind === 'sprint' || a.kind === 'feint' || a.kind === 'shoot') && c.inWindup(this.now);
    if (lightish || (heavy && a?.kind === 'power' && c.inWindup(this.now))) {
      c.action = null;
      c.view?.setCharge(0);
      c.stun = { kind: 'flinch', until: this.now + 0.25 };
      c.view?.play(hitClipFor(toAtt));
    } else if (!a && !c.guardActive) c.view?.play(hitClipFor(toAtt));
    void by;
  }

  /** Driven back into a wall, a stall or a cart: he stops there with the breath knocked out of him, open to a riposte. */
  private intoWall(c: Combatant, from: Combatant) {
    if (!this.env.worldHit || !c.active || c.boss || !c.human) return;
    const p = c.position;
    const dx = p.x - from.position.x;
    const dz = p.z - from.position.z;
    const d = Math.hypot(dx, dz) || 1;
    const W = TIMING.wall;
    const y = p.y + c.body.height * 0.6;
    if (this.env.worldHit(p.x, y, p.z, p.x + (dx / d) * W.within, y, p.z + (dz / d) * W.within) === null) return;
    this.stagger(c, W.stagger, null);
    c.riposteUntil = this.now + W.stagger;
    this.env.sfx('hit.punch', this.chest(c), 1.3);
    this.env.sfx('block.shield', this.chest(c), 0.6);
  }

  /** Push `c` away from `from` by `meters` (negative = back) over `seconds`. */
  private push(c: Combatant, from: Combatant, meters: number, seconds: number) {
    let dx = c.position.x - from.position.x;
    let dz = c.position.z - from.position.z;
    const d = Math.hypot(dx, dz) || 1;
    dx /= d;
    dz /= d;
    const v = -meters / seconds;
    c.motion = { vx: dx * v, vz: dz * v, until: this.now + seconds, accel: 30 };
  }

  knockout(def: Combatant, by: Combatant | null, seconds = def.isPlayer ? TIMING.playerKnockout : TIMING.knockout) {
    if (def.status === 'dead' || def.status === 'ko' || def.vitals.invulnerable) return;
    const essential = def.essential && !def.isPlayer;
    const foes = def.isPlayer ? this.list.filter((o) => o.target === def).map((o) => o.id) : undefined;
    def.status = 'ko';
    def.beaten = true;
    def.koUntil = this.now + (essential ? 3 : seconds);
    this.downed(def);
    def.view?.setDead(true);
    this.env.sfx('body.fall', this.chest(def));
    this.env.emit('combat:knockout', { actorId: def.id, byId: by?.id, seconds: essential ? 3 : seconds });
    // Out of the fight: quests count a knockout like a kill (docs/CONTENT.md `kill:<tag>`).
    this.env.emit('actor:killed', { victimId: def.id, killerId: by?.id, tags: this.outcomeTags(def, 'ko') });
    if (by?.isPlayer && (by.weapon.skill === 'brawling' || by.weapon.class === 'unarmed')) by.sheet?.useSkill('brawling', XP.brawling.knockout);
    const bout = this.bout;
    if (def.isPlayer) {
      const outcome = bout?.lusio ? 'saniarium-no-purse' : def.brawl ? 'brawl-lost' : 'knocked-out';
      this.boutOver('foe');
      this.env.emit('combat:playerDefeated', { outcome, byId: by?.id, lusio: !!bout?.lusio, foes });
    } else if (bout && bout.foes.has(def.id)) this.foeDown(def);
  }

  /** The tags 'actor:killed' carries: the combatant's own (quest tags, archetype) and how it ended. */
  outcomeTags(c: Combatant, how: 'dead' | 'ko' | 'fled'): string[] {
    const tags = [...c.tags];
    const arch = c.profile?.archetype;
    if (arch && !tags.includes(arch)) tags.push(arch);
    tags.push(how);
    return tags;
  }

  kill(def: Combatant, by: Combatant | null) {
    if (def.status === 'dead' || def.vitals.invulnerable) return;
    def.status = 'dead';
    // Dead by the rules even when the blow didn't take the last point (a refused missio, Hold F).
    if (!def.vitals.dead) def.vitals.damage(def.vitals.health.current + 1, by?.id);
    this.downed(def);
    def.view?.setDead(true);
    def.body.setGhost?.(true);
    this.env.sfx(this.voice(def, 'death'), this.chest(def));
    this.env.sfx('body.fall', this.chest(def));
    const p = def.position;
    this.env.emit('actor:killed', { victimId: def.id, killerId: by?.id, tags: this.outcomeTags(def, 'dead') });
    this.env.emit('combat:death', {
      actorId: def.id,
      killerId: by?.id,
      loot: def.profile?.loot,
      worn: def.profile?.worn ? [...def.profile.worn] : [],
      weapon: def.weaponItem?.id ?? def.profile?.weapon,
      shield: def.shieldItem?.id ?? def.profile?.shield,
      x: p.x,
      y: p.y,
      z: p.z,
    });
    if (def.isPlayer) {
      this.boutOver('foe');
      this.env.emit('combat:playerDefeated', { outcome: 'death', byId: by?.id, lusio: !!this.bout?.lusio });
    } else if (this.bout?.foes.has(def.id)) this.foeDown(def);
  }

  /** Common to death, knockout and yield: stop acting, give back tokens, drop out of fights. */
  private downed(c: Combatant) {
    // Down on the spot: no skid from a run into the kneel, the fall or the heap.
    c.body.halt?.();
    if (c.action?.kind === 'charge') c.view?.setCharge(0);
    c.action = null;
    c.stun = null;
    c.motion = null;
    c.guardWanted = false;
    if (c.guardActive) this.setGuardActive(c, false);
    c.bleeds.length = 0;
    this.tokens.forget(c.id);
    if (!c.isPlayer) this.friendDown(c);
    c.target = null;
    c.brain?.setState(c.status === 'yielded' ? 'yield' : 'down');
    for (const o of this.list) {
      if (o.target === c) {
        o.target = null;
        this.tokens.release(o.id);
      }
      if (o.lockTarget === c && c.status !== 'yielded') o.lockTarget = null;
    }
  }

  private foeDown(def: Combatant) {
    const bout = this.bout!;
    const foesLeft = [...bout.foes].some((id) => this.get(id)?.active);
    if (!foesLeft && def.status !== 'yielded') this.boutOver('player');
  }

  /** Finish the bout (if it isn't already) and announce its end exactly once. */
  private boutOver(winner: 'player' | 'foe' | 'draw') {
    const b = this.bout;
    if (!b) return;
    b.finish(winner);
    if (b.reported) return;
    b.reported = true;
    b.crowdLeaves = this.now + 4;
    const w = b.winner ?? winner;
    this.env.emit('combat:bout', { phase: 'end', lusio: b.lusio, winner: w, favor: b.favor, purse: w === 'player' ? b.purse() : undefined });
  }

  /** Back on its feet after a knockout. */
  wake(c: Combatant) {
    c.status = 'active';
    c.koUntil = Infinity;
    c.vitals.set('health', Math.max(c.vitals.health.current, c.vitals.health.max * 0.25));
    c.poise.current = c.poise.max;
    c.view?.setDead(false);
    c.body.setGhost?.(false);
    c.target = null;
    c.brain?.setState('idle');
  }

  /** Yield (§6.9): drop the weapon and kneel (in the arena: ad digitum). */
  yieldNpc(c: Combatant, by: Combatant | null) {
    if (c.status !== 'active') return;
    c.status = 'yielded';
    c.yieldedOnce = true;
    c.yieldedAt = this.now;
    this.downed(c);
    c.drawn = false;
    c.action = { kind: 'kneel', start: this.now, end: Infinity, resolved: true };
    // Fighters ask for mercy the arena's way (on one knee, a hand raised); a civilian cowers.
    c.view?.play(c.profile?.tier === 'civilian' ? 'cower' : 'yield');
    this.env.emit('actor:yielded', { actorId: c.id, byId: by?.id });
    const bout = this.bout;
    if (bout && bout.foes.has(c.id)) {
      const chant = bout.foeYielded({ foeFoughtWell: c.lastAttackAt > 0 && bout.t > 40 });
      this.env.emit('ui:subtitle', { text: chant === 'mitte' ? 'Mitte! Mitte!' : 'Iugula! Iugula!', speaker: 'The crowd', duration: 4 });
    }
  }

  /**
   * The player's decision over a yielded foe. Spare: he stands up and leaves the fight. Kill:
   * a deliberate blow (practice arms knock him out instead). The RPG consequences (Pietas,
   * Fama, crime) are applied by the caller through rpg/yield.ts.
   */
  decideYielded(c: Combatant, choice: 'spare' | 'rob' | 'arrest' | 'kill', o: { purse?: number } = {}) {
    if (c.status !== 'yielded') return;
    const bout = this.bout && this.bout.foes.has(c.id) ? this.bout : null;
    if (choice === 'kill') {
      bout?.decide(false);
      c.status = 'active';
      if (this.nonLethal(this.player, c)) this.knockout(c, this.player);
      else this.kill(c, this.player);
    } else {
      bout?.decide(true);
      c.action = null;
      c.status = 'active';
      c.team = `spared:${c.id}`;
      c.brain?.setState('idle');
      c.driven = false;
      c.view?.play('interact');
    }
    if (bout) this.boutOver('player');
    this.env.emit('combat:yieldChoice', { actorId: c.id, choice, purse: o.purse });
    // The arena's missio (lud-01 'Decide Nereus' missio' listens for it, docs/CONTENT.md).
    if (bout) this.env.emit('content:missio', { spared: choice !== 'kill' });
  }

  /**
   * Nobody decided (the player walked off, or the yield wasn't to the player): he gets up and goes
   * about his business, with no consequences for anyone.
   */
  releaseYielded(c: Combatant) {
    if (c.status !== 'yielded') return;
    c.action = null;
    c.status = 'active';
    c.team = `spared:${c.id}`;
    c.target = null;
    c.brain?.setState('idle');
    c.driven = false;
    c.view?.play('interact');
  }

  startFlee(c: Combatant) {
    if (!c.active) return;
    this.tokens.forget(c.id);
    this.friendDown(c);
    if (c.action?.kind === 'charge') c.view?.setCharge(0);
    c.action = null;
    c.guardWanted = false;
    c.brain?.setState('flee');
  }

  /** Call for help (§6.13): allies of the group within 30 m (20 at night) join; lawful guards join against an aggressor. */
  callHelp(c: Combatant) {
    const t = c.target;
    if (!t) return;
    const r = this.env.night() ? 20 : 30;
    for (const o of this.list) {
      if (o === c || !o.active || o.target || !o.brain || o.isPlayer) continue;
      if (dist2D(o.position, c.position) > r) continue;
      const ally = o.group === c.group;
      const law = o.lawful && t.isPlayer && t.aggressor;
      if (ally || law) this.engage(o, t);
    }
    this.env.emit('combat:callHelp', { actorId: c.id, targetId: t.id, x: c.position.x, z: c.position.z, radius: r });
  }

  // ------------------------------------------------------------------ AI bridge

  private think(c: Combatant, dt: number) {
    const now = this.now;
    if (!c.brain || c.status === 'dead' || c.status === 'ko') {
      c.body.move(this.motionFor(c) ?? ZERO, dt, 30);
      return;
    }
    if (c.target && (!c.target.active || c.target.status !== 'active')) {
      c.target = null;
      this.tokens.release(c.id);
    }
    if (c.status === 'yielded') {
      c.body.move(ZERO, dt, 30);
      return;
    }
    if (c.march && !c.target && c.brain.state !== 'flee') {
      this.marchStep(c, dt);
      return;
    }
    if (!c.target && c.brain.state !== 'flee') this.acquire(c);
    const b = c.brain;
    const I = b.tick(this.perceive(c), this.services(c), dt);
    if (I.yield) this.yieldNpc(c, c.lastHitBy ? (this.get(c.lastHitBy) ?? null) : null);
    if (I.flee) this.startFlee(c);
    if (c.status !== 'active') {
      c.body.move(ZERO, dt, 30);
      return;
    }
    // Bosses fight alone (adds are scripted, §13.2).
    if (I.shout && c.profile?.tier !== 'boss') this.callHelp(c);
    // He lost his foe and gave up the search: not someone's enemy for the rest of the day (nor held by the fight).
    if (b.givenUp && !c.keepDriven && c.target && !c.action) this.disengage(c);
    if (I.phase) this.env.emit('combat:phase', { actorId: c.id, phase: I.phase });
    if (c.target && !c.drawn && !c.action && b.state !== 'flee') this.setDrawn(c, true);
    // An archer done shooting takes up its melee weapon again.
    if (c.bowOut && b.state !== 'shoot' && !c.action) this.setBow(c, false);
    if (I.attack) this.npcAttack(c, I.attack, I.minWindup, I.steady);
    if (I.hop && !this.hop(c, I.hop.x, I.hop.z, I.hop.d)) I.hop = null;
    if (I.special) this.npcSpecial(c, I.special);
    if (I.parry) this.pressParry(c);
    c.guardWanted = I.guard;
    // Facing: track the target through the wind-up (slower), hold still while striking.
    const a = c.action;
    const striking = !!a && c.attacking() && a.kind !== 'charge' && !c.inWindup(now);
    if (I.face !== null && !c.stunned(now) && !striking && !c.entangled(now)) {
      const rate = a && c.inWindup(now) ? 3.5 : 9;
      c.body.heading = approachAngle(c.body.heading, I.face, rate * dt);
    }
    const m = this.motionFor(c);
    // Round walls, carts and stalls toward where the brain is heading (and never stuck, AC-22).
    if (!m && this.env.nav) this.follower(c).steer({ now, x: c.position.x, y: c.position.y, z: c.position.z, radius: c.body.radius, goal: I.goal, round: I.round, wish: I.move, free: !c.action && !c.stunned(now) });
    c.body.move(m ?? I.move, dt, m?.accel);
    // The fight is over for an NPC another module owns: hand the body back.
    if (!c.keepDriven && !c.target && b.state === 'idle' && !c.action && !c.motion) {
      c.driven = false;
      return;
    }
    if (b.state === 'flee') {
      // Away from whoever it runs from (the last to hit it, else its foe); gone at 30 m, out of sight for a moment, or after 15 s.
      const from = (c.lastHitBy ? this.get(c.lastHitBy) : null) ?? c.target ?? this.player;
      c.fleeSince ??= now;
      const d = from ? dist2D(from.position, c.position) : Infinity;
      if (from && (d > TIMING.away.near || dy(from.position, c.position) > HEIGHT.aware) && !this.sight(from, c)) c.unseenSince ??= now;
      else c.unseenSince = null;
      if (d > TIMING.away.far || now - c.fleeSince > TIMING.away.after || (c.unseenSince !== null && now - c.unseenSince > TIMING.away.unseen)) {
        c.status = 'fled';
        c.target = null;
        c.driven = false;
        // Somebody knocked out was beaten then; coming round minutes later and slinking off is no news.
        if (!c.beaten) {
          this.env.emit('combat:fled', { actorId: c.id });
          this.env.emit('actor:killed', { victimId: c.id, killerId: from?.id, tags: this.outcomeTags(c, 'fled') });
        }
        if (this.bout?.foes.has(c.id)) this.foeDown(c);
      }
    }
  }

  /** One step of a march order: walk to the mark (round what's in the way), then face its way. */
  private marchStep(c: Combatant, dt: number) {
    const m = c.march!;
    const dx = m.x - c.position.x;
    const dz = m.z - c.position.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.35) {
      c.body.move(ZERO, dt, 30);
      if (m.face !== undefined) {
        c.body.heading = approachAngle(c.body.heading, m.face, 5 * dt);
        if (Math.abs(((c.body.heading - m.face + Math.PI * 3) % (Math.PI * 2)) - Math.PI) > 0.05) return;
      }
      c.march = null;
      return;
    }
    const v = Math.min(m.speed, d * 2 + 0.3);
    const wish = { x: (dx / d) * v, z: (dz / d) * v };
    if (this.env.nav) this.follower(c).steer({ now: this.now, x: c.position.x, y: c.position.y, z: c.position.z, radius: c.body.radius, goal: { x: m.x, z: m.z }, wish, free: true });
    c.body.heading = approachAngle(c.body.heading, Math.atan2(wish.x, wish.z), 6 * dt);
    c.body.move(wish, dt);
  }

  /**
   * Spawned hostiles attack on sight within their aggro radius, and notice a hostile they can't
   * see within their hearing radius (default 5 m; a quest's ambushers know where you are).
   */
  private acquire(c: Combatant) {
    const r = this.aggro.get(c.id) ?? 0;
    if (r <= 0) return;
    const hear = Math.min(r, this.hearing.get(c.id) ?? HEAR);
    let best: Combatant | null = null;
    let bestD = r;
    for (const o of this.list) {
      if (o === c || !o.active || !this.hostile(c, o)) continue;
      // Not someone on another floor (a cell below the street, the next turn of a stair).
      if (dy(o.position, c.position) > HEIGHT.aware) continue;
      const d = dist2D(o.position, c.position);
      if (d < bestD && (d <= hear || this.sight(c, o))) {
        best = o;
        bestD = d;
      }
    }
    if (best) this.engage(c, best);
  }

  /** The route-finder of a driven NPC (created on first use). */
  follower(c: Combatant): PathFollower {
    let f = this.followers.get(c);
    if (!f) {
      f = new PathFollower(this.env.nav!);
      f.lastProgressAt = this.now;
      f.onStuck = () => c.brain?.state === 'circle' && c.brain.flipCircle(this.now);
      this.followers.set(c, f);
    }
    return f;
  }

  /** How long the longest-stuck driven NPC has been trying to move without progress (AC-22 logs). */
  worstStuck(): { id: string; seconds: number } | null {
    let best: { id: string; seconds: number } | null = null;
    for (const [c, f] of this.followers) {
      if (!c.driven || !c.active) continue;
      const s = f.stuckFor(this.now);
      if (!best || s > best.seconds) best = { id: c.id, seconds: s };
    }
    return best;
  }

  /** Its friends in the same fight take note when someone goes down. */
  private friendDown(c: Combatant) {
    for (const o of this.list) if (o !== c && !o.isPlayer && o.active && o.group === c.group && o.target && o.target === c.target) o.friendDownAt = this.now;
  }

  private npcAttack(c: Combatant, kind: 'light' | 'power' | 'feint' | 'bash' | 'shove', minWindup?: number, steady = false) {
    if (!this.free(c)) return;
    // An NPC's bash keeps a readable telegraph (§6.5) and needs the shield; a shove only a hand.
    if (kind === 'bash' || kind === 'shove') {
      if (c.shield || kind === 'shove') this.startAttack(c, 'bash', { steady, minWindup: Math.max(minWindup ?? 0, TIMING.npcMinWindup.bash) });
      else this.startAttack(c, 'light', { minWindup });
      return;
    }
    let weapon: WeaponStats | undefined;
    // Nereus in phase 3: the practice dagger at close range.
    if (c.script && c.script.phase >= 3 && c.target && dist2D(c.target.position, c.position) < 1.4 && kind === 'light') weapon = PRACTICE_DAGGER;
    this.startAttack(c, kind, { steady, minWindup, weapon });
  }

  private npcSpecial(c: Combatant, special: string) {
    if (!this.free(c)) return;
    if (special === 'net' && c.hasNet) this.startAttack(c, 'net');
    else if (special === 'sandKick') this.startAttack(c, 'sandKick');
    else if (special === 'shoot' && c.ammo > 0) this.startShot(c);
  }

  /** What an NPC brain sees this step. */
  perceive(c: Combatant): Perception {
    const now = this.now;
    const t = c.target;
    let p = this.perceptions.get(c);
    if (!p) {
      p = {
        now,
        self: { x: 0, z: 0, heading: 0, health: 1, stamina: 1, busy: false, canAct: false, reach: 1, guardable: true },
        partner: null,
        target: null,
        allies: [],
        night: false,
      };
      this.perceptions.set(c, p);
    }
    p.now = now;
    p.night = this.env.night();
    const self = p.self;
    self.x = c.position.x;
    self.y = c.position.y;
    self.z = c.position.z;
    self.heading = c.heading;
    self.health = c.healthFrac();
    self.stamina = c.vitals.fraction('stamina');
    self.busy = !!c.action || c.stunned(now) || c.entangled(now);
    self.canAct = this.free(c) && !c.winded;
    self.reach = meleeRange(c.weapon.reach, t?.body.radius ?? BODY.radius);
    self.guardable = true;
    self.shield = !!c.shield;
    self.hasNet = c.hasNet;
    self.lastHitAt = c.lastHitAt;
    self.ammo = c.ammo;
    self.caught = now - c.caughtAt < 1.2 ? c.caught : 0;
    self.friendDown = c.friendDownAt !== null;
    p.level = this.easy ? 'tiro' : this.difficulty === 'normalis' ? 'normalis' : 'difficilis';
    if (t) {
      const ta = t.action;
      const tp: TargetPerception = (p.target ??= { id: '', x: 0, z: 0, heading: 0, visible: false, reach: 1, attacking: false, power: false, impactIn: Infinity, facingMe: false });
      const d = dist2D(t.position, c.position);
      tp.id = t.id;
      tp.x = t.position.x;
      tp.z = t.position.z;
      tp.heading = t.heading;
      tp.dy = t.position.y - c.position.y;
      // Seen, or close enough to hear (an ambusher knows where you are): it keeps track. Not on
      // another floor, though: nobody chases a foe through the floor.
      tp.visible = Math.abs(tp.dy) <= HEIGHT.aware && (d <= Math.max(TRACK, this.hearing.get(c.id) ?? 0) || this.sight(c, t));
      // An archer with arrows shoots at whatever it can see, above or below.
      tp.barred = this.barred(c, t, d);
      tp.los = c.brain?.profile.shoot && c.ammo > 0 ? this.sight(c, t) : undefined;
      tp.reach = meleeRange(t.weapon.reach, c.body.radius);
      tp.attacking = t.attacking();
      tp.power = ta?.kind === 'charge' || (ta?.kind === 'power' && t.inWindup(now));
      tp.impactIn = ta && ta.hitAt !== undefined && !ta.resolved ? ta.hitAt - now : Infinity;
      tp.facingMe = Math.abs(angleTo(t.heading, c.position.x - t.position.x, c.position.z - t.position.z)) <= FRONT;
      tp.entangled = t.entangled(now);
      tp.strung = now - t.lastLightEnd > TIMING.stringGap && !ta ? 0 : t.strung;
      tp.missed = now - t.missedAt < 0.3;
      tp.reeling = t.stunned(now);
      tp.open = !!ta && ta.resolved && ta.hitAt !== undefined ? Math.max(0, ta.end - now) : 0;
      // The friend whose turn it is with the same foe: the other one goes round behind.
      p.partner = null;
      p.alone = true;
      for (const o of this.list) if (o !== c && !o.isPlayer && o.active && o.target === t && o.brain?.state !== 'flee') p.alone = false;
      for (const o of this.list) {
        if (o === c || !o.active || o.isPlayer || o.target !== t || o.group !== c.group || !this.tokens.holds(o.id, t.id)) continue;
        const at = (this.partners.get(c) ?? { x: 0, z: 0 });
        at.x = o.position.x;
        at.z = o.position.z;
        this.partners.set(c, at);
        p.partner = at;
        break;
      }
    } else p.target = null;
    // Allies close by, from a pool of points kept with the record.
    const allies = p.allies as { x: number; z: number }[];
    let n = 0;
    for (const o of this.list) {
      if (o === c || !o.active || o.isPlayer || o.team !== c.team) continue;
      if (Math.abs(o.position.x - c.position.x) >= 2 || Math.abs(o.position.z - c.position.z) >= 2) continue;
      const a = (allies[n] ??= { x: 0, z: 0 });
      a.x = o.position.x;
      a.z = o.position.z;
      n++;
    }
    allies.length = n;
    return p;
  }

  /** In reach in plan (`d`), but no blow of either gets to the other: something solid between them, or a height no blade covers. */
  private barred(a: Combatant, b: Combatant, d: number): boolean {
    if (d > meleeRange(Math.max(a.weapon.reach, b.weapon.reach)) + HEIGHT.barredBeyond) return false;
    return dy(a.position, b.position) > HEIGHT.blade || !this.sight(a, b);
  }

  private readonly partners = new WeakMap<Combatant, { x: number; z: number }>();

  private svc = new WeakMap<Combatant, BrainServices>();

  /** Token access bound to a combatant and its current target (cached; reads the target live). */
  private services(c: Combatant): BrainServices {
    let s = this.svc.get(c);
    if (!s) {
      s = {
        requestToken: (cost) => (c.target ? this.tokens.request(c.id, c.target.id, cost, this.now) : false),
        releaseToken: () => this.tokens.release(c.id),
        holdsToken: () => (c.target ? this.tokens.holds(c.id, c.target.id) : false),
        tokenOverdue: () => this.tokens.overdue(c.id, this.now),
        rng: () => this.env.rng(),
      };
      this.svc.set(c, s);
    }
    return s;
  }

  /** Line of sight, cached 0.2 s per pair (entries go with the combatant, see remove). */
  sight(a: Combatant, b: Combatant): boolean {
    let row = this.los.get(a);
    if (!row) this.los.set(a, (row = new Map()));
    const e = row.get(b);
    if (e && this.now - e.at < 0.2) return e.ok;
    const ok = this.env.lineOfSight(a, b);
    if (e) {
      e.at = this.now;
      e.ok = ok;
    } else row.set(b, { at: this.now, ok });
    return ok;
  }

  // ------------------------------------------------------------------ motion

  /**
   * Code displacement for this step (dodges, steps, pushes), or a stop; null = free movement. The
   * returned object is reused: read it at once.
   */
  motionFor(c: Combatant): { x: number; z: number; accel: number } | null {
    const now = this.now;
    const m = MOTION;
    if (c.status !== 'active' && c.status !== 'fled') return set3(m, 0, 0, 30);
    if (c.motion && now < c.motion.until) return set3(m, c.motion.vx, c.motion.vz, c.motion.accel);
    if (c.entangled(now) || c.stunned(now) || c.action?.kind === 'kneel') return set3(m, 0, 0, 20);
    if (!c.isPlayer && c.attacking() && c.action?.kind !== 'charge') return set3(m, 0, 0, 20);
    return null;
  }

  /** Attack steps (§6.15 displacement column): +0.3 light, +0.5 overhead, ±1.5 lunge/back, +0.6 riposte, +0.4 bash. */
  private stepFor(c: Combatant, a: Action) {
    const S = TIMING.steps;
    let m = 0;
    switch (a.kind) {
      case 'light':
        m = S.light;
        break;
      case 'riposte':
        m = S.riposte;
        break;
      case 'bash':
        m = S.bash;
        break;
      case 'sprint':
        m = 1.2;
        break;
      case 'power':
        m = a.direction === 'forward' ? S.lunge : a.direction === 'back' ? S.back : a.direction === 'sideways' ? 0 : S.power;
        break;
      default:
        return;
    }
    const w = Math.max(0.12, a.phases?.windup ?? 0.2);
    // The player's aim assist: close the gap to the one the attack is meant for over the wind-up
    // (up to a long step; a forward power attack lunges further), so a swing from a pace too far
    // still lands, and stop short of walking into them.
    const aim = c.isPlayer ? c.assist : null;
    if (aim && m >= 0) {
      const dx = aim.position.x - c.position.x;
      const dz = aim.position.z - c.position.z;
      const d = Math.hypot(dx, dz);
      const reach = (a.kind === 'bash' ? 0.35 : (a.weapon ?? c.weapon).reach) * 0.75 + BODY.handDist + aim.body.radius;
      const max = a.kind === 'power' && a.direction === 'forward' ? S.lunge + 0.5 : a.kind === 'power' || a.kind === 'sprint' ? 1.6 : 1.2;
      const gap = Math.min(max, Math.max(0, d - reach));
      if (d > 0.01 && gap > 0.02) {
        const v = gap / w;
        c.motion = { vx: (dx / d) * v, vz: (dz / d) * v, until: this.now + w, accel: 30 };
      }
      return;
    }
    const t = this.preferredTarget(c);
    // Don't step into someone already at arm's length.
    if (m > 0 && t && dist2D(t.position, c.position) < c.body.radius + t.body.radius + 0.35) return;
    const v = m / w;
    c.motion = { vx: Math.sin(c.heading) * v, vz: Math.cos(c.heading) * v, until: this.now + w, accel: 25 };
  }

  /** The lock or fight target, else the nearest hostile in front. */
  preferredTarget(c: Combatant): Combatant | null {
    if (c.lockTarget?.active || c.lockTarget?.status === 'yielded') return c.lockTarget;
    if (c.target?.active) return c.target;
    let best: Combatant | null = null;
    let bd = 3;
    for (const o of this.list) {
      if (o === c || !o.active || !this.hostile(c, o)) continue;
      const d = dist2D(o.position, c.position);
      if (d < bd && Math.abs(angleTo(c.heading, o.position.x - c.position.x, o.position.z - c.position.z)) < 70 * DEG) {
        best = o;
        bd = d;
      }
    }
    return best;
  }

  // ------------------------------------------------------------------ Nereus

  private throwNet(c: Combatant) {
    const t = c.target;
    if (!t || !c.hasNet) return;
    const N = TIMING.net;
    const from = this.chest(c);
    const flight = dist2D(t.position, c.position) / N.speed;
    const tv = t.body.velocity?.() ?? ZERO;
    const ax = t.position.x + tv.x * flight * 0.6 - from.x;
    const az = t.position.z + tv.z * flight * 0.6 - from.z;
    const d = Math.hypot(ax, az) || 1;
    const p: Projectile = {
      id: ++this.projectileSeq,
      kind: 'net',
      owner: c,
      x: from.x,
      y: from.y,
      z: from.z,
      vx: (ax / d) * N.speed,
      vy: 0,
      vz: (az / d) * N.speed,
      ttl: (N.range + 0.8) / N.speed,
      radius: 0.55,
      damage: 0,
      dodged: new Set(),
    };
    this.projectiles.push(p);
    this.env.projectileVisual?.(p, true);
    this.env.sfx('swing.slow', from);
  }

  private sandKick(c: Combatant) {
    const t = c.target;
    if (!t || !t.active) return;
    const K = TIMING.sandKick;
    if (dist2D(t.position, c.position) > K.range) return;
    if (Math.abs(angleTo(c.heading, t.position.x - c.position.x, t.position.z - c.position.z)) > FRONT) return;
    if (this.now < t.iframesUntil) {
      if (t.isPlayer) this.bout?.event('dodge-unblockable');
      return;
    }
    t.blindUntil = this.now + K.blind;
    this.env.cue('blind', t);
    this.env.sfx('cloth.rustle', this.chest(t));
  }

  // ------------------------------------------------------------------ arrows (mq-04)

  /**
   * An archer's shot at its target: planted, it draws for `drawS` (its profile's by default) in the
   * bowDraw pose, the telegraph, and looses at the end of the draw (release). A stagger or a flinch
   * in the draw spoils the shot. False if refused (busy, weapon not drawn).
   */
  startShot(c: Combatant, drawS = c.profile?.shoot?.drawS ?? TIMING.arrow.drawS): boolean {
    if (!this.free(c) || !c.drawn) return false;
    const now = this.now;
    const A = TIMING.arrow;
    const phases = { windup: drawS, active: A.release, recovery: A.recovery };
    c.action = { kind: 'shoot', start: now, phases, hitAt: now + drawS, end: now + attackLength(phases), resolved: false, viewed: false };
    c.lastAttackAt = now;
    this.setBow(c, true);
    c.view?.play('bowDraw', { speed: clamp(BOW_DRAW_CLIP / Math.max(0.1, drawS), 0.5, 2) });
    return true;
  }

  /** A scripted shot: `c` turns to `t`, takes up the bow and looses at once (no draw, no arrow spent). */
  shootNow(c: Combatant, t: Combatant): Projectile {
    c.body.heading = headingTo(c.position, t.position);
    this.setBow(c, true);
    c.view?.play('bowRelease');
    return this.loose(c, t);
  }

  /** The end of a draw: the arrow leaves the string, one fewer in the quiver. */
  private release(c: Combatant) {
    c.view?.play('bowRelease');
    const t = c.target;
    if (!t || !t.active) return;
    this.loose(c, t);
    c.ammo = Math.max(0, c.ammo - 1);
  }

  /**
   * Loose an arrow from `c` at `t`'s chest now (the end of a draw; scripted shots call it
   * directly), leading a moving target by a share of the flight and aimed up for the drop. It
   * strikes whoever it meets first: `t`, or anyone hostile to `c`.
   */
  loose(c: Combatant, t: Combatant, o: { lead?: number } = {}): Projectile {
    const A = TIMING.arrow;
    const weapon = c.ranged ?? FALLBACK_BOW;
    const speed = weapon.projectileSpeed ?? A.speed;
    // From the bow, at chest height a little ahead of the body.
    const from = this.chest(c);
    from.x += Math.sin(c.heading) * 0.45;
    from.y += 0.08;
    from.z += Math.cos(c.heading) * 0.45;
    const to = this.chest(t);
    const v = t.body.velocity?.() ?? ZERO;
    const lead = (o.lead ?? A.lead) * (Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z) / speed);
    to.x += v.x * lead;
    to.z += v.z * lead;
    const ex = to.x - from.x;
    const ey = to.y - from.y;
    const ez = to.z - from.z;
    const T = Math.max(0.05, Math.hypot(ex, ey, ez) / speed);
    const p: Projectile = {
      id: ++this.projectileSeq,
      kind: 'arrow',
      owner: c,
      x: from.x,
      y: from.y,
      z: from.z,
      // Straight at the mark over the flight time, raised by what gravity takes over it.
      vx: ex / T,
      vy: ey / T + 0.5 * A.gravity * T,
      vz: ez / T,
      ttl: A.ttl,
      radius: A.radius,
      damage: weapon.damage,
      weapon,
      target: t,
      dodged: new Set(),
    };
    this.projectiles.push(p);
    this.env.projectileVisual?.(p, true);
    this.env.sfx('bow.twang', from);
    return p;
  }

  /**
   * One step of an arrow: flight under gravity, then the first body its path crosses before any
   * wall (a capsule of 0.35 m from the feet to 1.8 m; a dodge's i-frames let it pass); a miss flies
   * on until it strikes the world, sticks there a while, and goes. True when it is done.
   */
  private tickArrow(p: Projectile, dt: number): boolean {
    p.ttl -= dt;
    if (p.stuck || p.ttl <= 0) return p.ttl <= 0;
    const now = this.now;
    const ax = p.x;
    const ay = p.y;
    const az = p.z;
    p.vy -= TIMING.arrow.gravity * dt;
    const bx = ax + p.vx * dt;
    const by = ay + p.vy * dt;
    const bz = az + p.vz * dt;
    const wall = this.env.worldHit?.(ax, ay, az, bx, by, bz) ?? null;
    let first: Combatant | null = null;
    let ft = wall ?? 1;
    for (const o of this.list) {
      if (o === p.owner || !o.active || p.dodged.has(o.id)) continue;
      if (o !== p.target && !this.hostile(p.owner, o)) continue;
      const q = o.position;
      const t = segmentCapsule(ax, ay, az, bx, by, bz, { x: q.x, z: q.z, y0: q.y, y1: q.y + BODY.height, r: p.radius });
      if (t < 0 || t > ft) continue;
      if (now < o.iframesUntil) {
        p.dodged.add(o.id);
        if (o.isPlayer) this.bout?.event('dodge-unblockable');
        continue;
      }
      first = o;
      ft = t;
    }
    if (first) {
      p.x = ax + (bx - ax) * ft;
      p.y = ay + (by - ay) * ft;
      p.z = az + (bz - az) * ft;
      this.land(p.owner, first, ARROW_ACTION, p.weapon ?? FALLBACK_BOW, p);
      return true;
    }
    if (wall !== null) {
      p.x = ax + (bx - ax) * wall;
      p.y = ay + (by - ay) * wall;
      p.z = az + (bz - az) * wall;
      p.stuck = true;
      p.ttl = TIMING.arrow.stick;
      this.env.sfx('arrow.impact.stone', { x: p.x, y: p.y, z: p.z }, 0.7);
      return false;
    }
    p.x = bx;
    p.y = by;
    p.z = bz;
    return false;
  }

  /** An archer's bow in hand (shooting) or its melee weapon (fighting close), on the avatar too. */
  private setBow(c: Combatant, on: boolean) {
    if (c.bowOut === on) return;
    c.bowOut = on;
    c.view?.setBow?.(on);
  }

  private tickProjectiles(dt: number) {
    const now = this.now;
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      if (p.kind === 'arrow') {
        if (this.tickArrow(p, dt)) {
          this.projectiles.splice(i, 1);
          this.env.projectileVisual?.(p, false);
        }
        continue;
      }
      p.x += p.vx * dt;
      p.z += p.vz * dt;
      p.ttl -= dt;
      let done = p.ttl <= 0;
      if (!done) {
        for (const o of this.list) {
          if (o === p.owner || !o.active || !this.hostile(p.owner, o) || p.dodged.has(o.id)) continue;
          if (Math.hypot(o.position.x - p.x, o.position.z - p.z) > p.radius + o.body.radius) continue;
          if (now < o.iframesUntil) {
            p.dodged.add(o.id);
            if (o.isPlayer) this.bout?.event('dodge-unblockable');
            continue;
          }
          const boss = o.profile?.tier === 'boss';
          this.entangle(o, boss ? TIMING.net.entangleBoss : TIMING.net.entangle, p.owner);
          done = true;
          break;
        }
      }
      if (done) {
        this.projectiles.splice(i, 1);
        this.env.projectileVisual?.(p, false);
      }
    }
  }

  // ------------------------------------------------------------------ the player's combat state, arena

  private tickCombatPredicate() {
    const p = this.player;
    if (!p) return;
    const now = this.now;
    const R = TIMING.inCombat;
    for (const c of this.list) {
      if (c === p || !c.active || c.target !== p || !c.brain) continue;
      const s = c.brain.state;
      if (s === 'flee' || s === 'yield' || s === 'idle') continue;
      if (dist2D(c.position, p.position) <= R.radius) {
        this.playerCombatUntil = now + R.memory;
        this.recentFoes.add(c);
      }
    }
    // The memory is for foes who lost sight of the player and may come back. When every one of
    // them is beaten (yielded, out cold, dead, fled) and still here, the fight is over now: the Ludus tells the
    // player to wait (T) right after a bout, and that must work.
    if (this.recentFoes.size && now < this.playerCombatUntil) {
      let anyLeft = false;
      // Gone from the fight (despawned, out of reach) isn't beaten: they may come back.
      for (const c of this.recentFoes) if (!this.list.includes(c) || (c.active && c.status === 'active')) anyLeft = true;
      if (!anyLeft) {
        this.playerCombatUntil = now;
        this.recentFoes.clear();
      }
    } else if (now >= this.playerCombatUntil) this.recentFoes.clear();
    const inC = p.active && now < this.playerCombatUntil;
    // The trouble the player started is over: the next fight is judged on its own (what the law is owed, the bounty keeps).
    if (p.aggressor && !inC && now - this.lastAssaultAt > TIMING.aggressorMemory) p.aggressor = false;
    if (!p.ownsVitals) p.vitals.inCombat = inC;
    if (inC !== this.wasInCombat) {
      this.wasInCombat = inC;
      this.env.emit(inC ? 'combat:started' : 'combat:ended', {});
    }
  }

  startBout(o: BoutOptions): ArenaBout {
    const bout = new ArenaBout({ ...o, tiro: o.tiro ?? this.difficulty === 'tiro' });
    bout.onChange = (favor, delta, reason) => this.env.emit('combat:favor', { favor, delta, reason });
    this.bout = bout;
    this.env.emit('combat:bout', { phase: 'start', lusio: bout.lusio, favor: bout.favor });
    return bout;
  }

  private tickBout(dt: number) {
    const b = this.bout;
    const p = this.player;
    if (!b || b.over || !p) return;
    let nearest: Combatant | null = null;
    let nd = Infinity;
    for (const id of b.foes) {
      const f = this.get(id);
      if (!f?.active) continue;
      const d = dist2D(f.position, p.position);
      if (d < nd) {
        nd = d;
        nearest = f;
      }
    }
    let retreating = false;
    const v = p.body.velocity?.();
    if (nearest && v && nd > 2.2) {
      const dx = (p.position.x - nearest.position.x) / nd;
      const dz = (p.position.z - nearest.position.z) / nd;
      retreating = v.x * dx + v.z * dz > 1;
    }
    b.tick(dt, retreating);
  }

  /** The player holds Y (§6.9): brawl → lose 10 % of the purse; arena → missio; a lawful foe → arrest. */
  playerYield(): { context: 'brawl' | 'arena' | 'arrest' | 'none'; spared?: boolean; outcome?: string } {
    const p = this.player;
    if (!p || !p.active) return { context: 'none' };
    const foes = this.list.filter((c) => c.active && c.target === p);
    const stop = () => {
      for (const f of foes) this.disengage(f);
      this.playerCombatUntil = this.now;
      p.action = null;
      p.guardWanted = false;
    };
    // Quests hear the player give up like any other yield ('actor:yielded', actorId 'player').
    const by = foes[0]?.id;
    if (this.bout && !this.bout.over) {
      const r = this.bout.playerYields(this.env.rng);
      stop();
      p.view?.play('yield');
      this.env.emit('actor:yielded', { actorId: p.id, byId: by });
      this.env.emit('combat:playerYielded', { context: 'arena', spared: r.spared, outcome: r.outcome });
      this.boutOver('foe');
      if (!r.spared && r.outcome === 'death') this.kill(p, null);
      return { context: 'arena', spared: r.spared, outcome: r.outcome };
    }
    if (foes.length && foes.every((f) => f.brawl)) {
      stop();
      this.env.emit('actor:yielded', { actorId: p.id, byId: by });
      const purse = p.inventory?.denarii ?? 0;
      if (purse > 0) p.inventory?.spendDenarii(Math.round(purse * 0.1 * 4) / 4);
      this.env.emit('combat:playerYielded', { context: 'brawl', outcome: 'lost 10% of the purse' });
      return { context: 'brawl' };
    }
    if (foes.some((f) => f.lawful)) {
      stop();
      this.env.emit('actor:yielded', { actorId: p.id, byId: by });
      this.env.emit('combat:playerYielded', { context: 'arrest' });
      return { context: 'arrest' };
    }
    return { context: 'none' };
  }

  /** Bring the player back (dev scenes, game flow after a defeat): full pools. */
  revive(c: Combatant) {
    c.vitals.revive();
    this.standUp(c);
  }

  /** On its feet again with its pools as they are (after a load restored them). */
  standUp(c: Combatant) {
    c.status = 'active';
    c.koUntil = Infinity;
    c.fleeSince = c.unseenSince = null;
    c.beaten = false;
    c.target = null;
    c.lockTarget = null;
    c.view?.setDead(false);
    c.body.setGhost?.(false);
    c.action = null;
    c.stun = null;
    c.entangledUntil = -Infinity;
    c.poise.current = c.poise.max;
  }

  // ------------------------------------------------------------------ helpers

  private playAttackClip(c: Combatant, a: Action, chargedFor = 0) {
    const v = c.view;
    if (!v || !a.phases) return;
    if (a.kind === 'feint') {
      v.setCharge(0.75);
      return;
    }
    const clip = clipFor(a);
    const hit = v.clipHit(clip);
    let from = 0;
    if (a.kind === 'power' && chargedFor > 0) {
      const w = v.clipWindup(clip) ?? 0;
      from = w * Math.min(1, chargedFor / 0.5);
    }
    v.play(clip, { speed: clipSpeedFor(hit, a.phases.windup, from), onHit: () => this.viewHit(c, a) });
    a.viewed = hit !== undefined;
  }

  private staminaCost(c: Combatant, weapon: WeaponStats, o: { power?: boolean; bash?: boolean; sprint?: boolean; none?: boolean }): number {
    // The player's light swings are free, as in Skyrim: stamina is for power attacks, bashes,
    // sprint attacks, dodges and blocking.
    if (o.none || (c.isPlayer && !o.power && !o.bash && !o.sprint)) return 0;
    return computeAttack(c.stats, weapon, { power: o.power, bash: o.bash, sprint: o.sprint, item: weapon === c.weapon ? c.weaponItem : undefined }).staminaCost;
  }

  private effectiveShield(c: Combatant): ShieldStats | undefined {
    const s = c.shield;
    if (!s) return undefined;
    // A pilum stuck in the shield halves its block until the shield is dropped (§6.8).
    return c.pila > 0 ? { ...s, blockMitigation: s.blockMitigation * 0.5 } : s;
  }

  /** §6.13 formation: 3+ miles in line (within 2.5 m of two others) add +0.15 block. */
  private formationBonus(c: Combatant): number {
    if (c.profile?.tier !== 'miles' || !c.shield) return 0;
    let n = 0;
    for (const o of this.list) if (o !== c && o.active && o.profile?.tier === 'miles' && o.team === c.team && dist2D(o.position, c.position) < 2.5) n++;
    return n >= 2 ? 0.15 : 0;
  }

  private attackXp(w: WeaponStats, o: { power: boolean; riposte: boolean; sneak: boolean; bash: boolean }): { skill: string; amount: number } | null {
    if (o.bash) return { skill: 'shield', amount: XP.shield.bash };
    const table = w.skill === 'spear' ? XP.spear : w.skill === 'blades' ? XP.blades : null;
    if (table) return { skill: w.skill, amount: o.sneak ? table.sneak : o.riposte ? table.riposte : o.power ? table.power : table.light };
    if (w.skill === 'brawling') return { skill: 'brawling', amount: w.class === 'blunt' ? XP.brawling.bluntHit : XP.brawling.hit };
    return null;
  }

  private voice(c: Combatant, kind: 'grunt' | 'pain' | 'death'): string {
    return `vox.${kind}.${c.voice}`;
  }

  private chest(c: Combatant) {
    const p = c.position;
    return { x: p.x, y: p.y + c.body.height * 0.72, z: p.z };
  }

  private hitEvent(att: Combatant, def: Combatant, o: Partial<GameEvents['combat:hit']> & { kind: string; damage: number }): GameEvents['combat:hit'] {
    return {
      attackerId: att.id,
      targetId: def.id,
      damage: o.damage,
      blocked: !!o.blocked,
      parried: !!o.parried,
      kind: o.kind,
      power: !!o.power,
      riposte: !!o.riposte,
      finisher: !!o.finisher,
      sneak: !!o.sneak,
      stagger: o.stagger ?? 'none',
      x: def.position.x,
      z: def.position.z,
    };
  }
}

/** The avatar clip for an attack. */
export function clipFor(a: Pick<Action, 'kind' | 'chain'>): ActionClip {
  switch (a.kind) {
    case 'light':
      return a.chain === 2 ? 'attackLight2' : a.chain === 3 ? 'attackLight3' : 'attackLight1';
    case 'power':
      return 'attackPower';
    case 'bash':
      return 'bash';
    case 'riposte':
      return 'riposte';
    case 'sprint':
      return 'attackLight3';
    case 'net':
      return 'throw';
    case 'shoot':
      return 'bowDraw';
    case 'sandKick':
      return 'pickup';
    default:
      return 'attackLight1';
  }
}

/** The hop clip for a move toward (x, z) by a body facing `heading`. */
export function dodgeClip(heading: number, x: number, z: number): ActionClip {
  const f = x * Math.sin(heading) + z * Math.cos(heading);
  const left = x * Math.cos(heading) - z * Math.sin(heading);
  if (Math.abs(f) >= Math.abs(left)) return f > 0 ? 'dodgeForward' : 'dodgeBack';
  return left > 0 ? 'dodgeLeft' : 'dodgeRight';
}

const MOTION = { x: 0, z: 0, accel: 0 };
function set3(m: typeof MOTION, x: number, z: number, accel: number) {
  m.x = x;
  m.z = z;
  m.accel = accel;
  return m;
}

/** Facing helper for the system: heading from a to b. */
export function headingTo(a: { x: number; z: number }, b: { x: number; z: number }) {
  return Math.atan2(b.x - a.x, b.z - a.z);
}

export { wrapAngle };
