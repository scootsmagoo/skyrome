/**
 * Combat AI (docs/GDD.md §6.13): a utility-scored state machine re-evaluated at 10 Hz, with
 * steering every fixed step.
 *
 *   approach  out of reach: run to the target, stop at reach + 0.3 m
 *   engage    holds an attack token: close in and attack every lerp(2.5, 0.9, aggression) s,
 *             70 % light / 30 % power (elites 40 %), feints from veteran up (0.25 × aggression);
 *             with chance blockSkill it waits for an opening (the target's recovery) rather than
 *             swinging into a wind-up [design]
 *   circle    no token: strafe at 3–5 m (1.5 m/s), switching direction every 2–4 s
 *   guard     pre-emptive spells of 1–3 s for blockSkill × 0.6 of the time (circle, and engage
 *             between attacks); reactive when the target enters reach facing us (chance
 *             blockSkill, −30 % under 30 % stamina, after the reaction time), held while it stays
 *             in reach and faces us, until we attack or tire (re-rolled when struck unguarded,
 *             [design]); also against a power wind-up;
 *             elites, champions and bosses may parry (blockSkill × 0.4)
 *   retreat   stamina < 25 %: back off 2–4 m until 60 %
 *   call-help at combat start and at 50 % health (the system shouts to allies)
 *   flee      health ≤ fleeAt;  yield: health ≤ yieldAt (the system kneels the actor)
 *   search    lost sight for 2 s: go to the last known position, search 20 s, then idle
 *   opener    scripted first exchanges (a light chain; a delayed, long power wind-up)
 *   read      from Normalis up they learn: the same cut a third time running is caught and answered with a shove that
 *             light blows don't stop, and a blow while the striker reels; a miss with a step in [design]
 *   bash      shield fighters pressed by a target who keeps swinging answer with the umbo [design]
 *   Styles (types.ts FightStyle) change how these are done: see STYLE below.
 *   shoot     archers (profile.shoot, mq-04): with arrows left and the target in sight and range,
 *             plant, face it and draw (the system looses the arrow), then wait a random interval;
 *             closer than the range, or out of arrows, fight hand to hand
 *
 * Bosses add a `BrainScript` (Nereus' net, phases). Pure logic: see ./types.ts.
 */
import { headingFromDir, lerp } from '../../core/math';
import { emptyIntent, type BrainProfile, type BrainServices, type BrainState, type Intent, type Perception } from './types';

/** Movement speeds (m/s) before the profile's speed multiplier. */
export const AI_SPEEDS = {
  /** Run ×0.85 while armed in combat (§6.6). */
  run: 4.4 * 0.85,
  walk: 1.9,
  circle: 1.5,
  /** Running away: a burst that fades to `fleeTired` over `fleeTire` seconds (the player can catch them). */
  flee: 5.2,
  fleeTired: 3.9,
  fleeTire: 8,
};

/** The circle band (§6.13). */
export const CIRCLE = { min: 3, max: 5 };

const DECIDE_EVERY = 0.1;

/** What a fighter's style changes [design]. */
export const STYLE = {
  /** Chance that a knife-man hops out of the nth swing of a string (1st, 2nd, 3rd, later), by difficulty. */
  hop: { tiro: [0.02, 0.09, 0.22, 0.26], normalis: [0.1, 0.6, 0.9, 0.95], difficilis: [0.15, 0.6, 0.9, 1] },
  /** …times this when he has hopped out of the last two. */
  breath: 0.35,
  /** …and that anybody else who can fight beats the nth aside and shoves the striker off balance, his own blow after it (one sooner for every string he has had). */
  read: { tiro: [0, 0, 0, 0], normalis: [0, 0.5, 0.85, 0.95], difficilis: [0.05, 0.5, 0.85, 1] },
  /** Chance to step in on a swing that met nothing. */
  stepIn: { tiro: 0, normalis: 0.7, difficilis: 0.9 },
  /** After a hop he comes straight back in this long later (s); from Normalis up, as soon as his feet are down. */
  dartAfter: [0.3, 0.55] as const,
  /** The ring a knife-man keeps between turns (m): close, on his toes. */
  knifeRing: [2.3, 3.1] as const,
  /** Big swings: the share of them, their wind-up (s; Tiro's is longer), the time between turns. */
  heavy: { power: 0.7, windup: 0.85, tiroExtra: 0.25, interval: 1.7, speed: 0.85 },
  drunk: { power: 0.8, windup: 0.95, interval: 1.35 },
  /** Shield up this share of the time while the foe is in reach; blows caught before he answers (1.5: one or two). */
  shield: { duty: { tiro: 0.6, normalis: 0.88, difficilis: 0.95 }, answerAfter: { tiro: 2, normalis: 1.5, difficilis: 1 } },
  /** Alone, hurt below this and with a way out, a man who runs, runs. */
  nerve: 0.45,
  /** …and with a friend down before he has a scratch himself, he may think better of the whole thing. */
  betterOfIt: 0.35,
  /** Behind the target: within this of dead astern (rad) he stops circling and waits his chance. */
  behind: 0.7,
};

/** Hooks for scripted fighters (bosses). */
export interface BrainScript {
  /** Called at every decision after the normal logic; may set `intent.special`, `minWindup`, `phase`. */
  decide(brain: CombatBrain, p: Perception, svc: BrainServices): void;
}



export class CombatBrain {
  state: BrainState = 'idle';
  readonly intent: Intent = emptyIntent();
  /** Seconds between attacks (§6.13 lerp unless the profile sets attackIntervalS). */
  attackInterval: number;
  /** For the scripted bosses: next attack's wind-up floor. */
  pendingMinWindup = 0;
  /** For the scripted bosses: the next attack's kind. */
  forceNext: 'light' | 'power' | null = null;
  script: BrainScript | null = null;
  /**
   * A scripted first exchange (docs/CONTENT.md §5.2, the mq-01 tutorial pair): 'chain' takes the
   * first turn with a three-hit light chain; 'delayed-power' waits 3 s, then opens with a power
   * attack wound up for a full second, so a beginner sees it coming and can parry.
   */
  opener: 'chain' | 'delayed-power' | null = null;

  private chainLeft = 0;
  /** How much of the time the target has been swinging lately (0..1, an average over ~1.5 s). */
  private pressure = 0;
  private nextDecide = 0;
  private circleDir = 1;
  private circleSwitchAt = 0;
  private circleRadius: number;
  private guardSpell = false;
  private guardToggleAt = 0;
  private reactive = false;
  private reactiveAt = Infinity;
  private powerGuard = false;
  private powerGuardAt = Infinity;
  private powerSeen = false;
  private parryRolled = false;
  private prevInReach = false;
  private prevBusy = false;
  private nextAttackAt = 0;
  private turnAttacks = 0;
  private tokenCooldownUntil = 0;
  private lastSeen = -Infinity;
  private lastKnown = { x: 0, y: 0, z: 0 };
  private goalPt = { x: 0, y: 0, z: 0 };
  private foeId = '';
  private searchUntil = 0;
  private shoutedStart = false;
  private shoutedHalf = false;
  private engaged = false;
  private waitForOpening = false;
  private lastStruck = -Infinity;
  private gaveUp = false;
  /** Lost sight of the foe and gave up the search. */
  get givenUp(): boolean {
    return this.gaveUp;
  }
  private hopRolled = false;
  private hops = 0;
  private dart = false;
  private hopBackAt = Infinity;
  private answer = false;
  private friendSeen = false;
  private dutyUp = true;
  private dutyAt = 0;
  private frontSince = Infinity;
  /** Archers: no new draw before this (combat clock). */
  private nextShotAt = 0;

  constructor(
    public profile: BrainProfile,
    private readonly rng: () => number = Math.random,
  ) {
    const st = profile.style;
    this.attackInterval = profile.attackIntervalS ?? (st === 'heavy' ? STYLE.heavy.interval : st === 'drunk' ? STYLE.drunk.interval : lerp(2.5, 0.9, profile.aggression));
    this.circleRadius = CIRCLE.min + 0.2 + rng() * (CIRCLE.max - CIRCLE.min - 0.6);
    this.circleDir = rng() < 0.5 ? -1 : 1;
    if (st === 'knife') this.circleRadius = lerp(STYLE.knifeRing[0], STYLE.knifeRing[1], rng());
  }

  /** Turn the other way round the target (the system, when circling runs into a wall). */
  flipCircle(now: number) {
    this.circleDir = -this.circleDir;
    this.circleSwitchAt = now + 2 + 2 * this.rng();
  }

  /** Force a state (scripts, the system: 'down' while knocked out, 'idle' when spared). */
  setState(s: BrainState) {
    if (s === 'flee' && this.state !== 'flee') this.fleeFor = 0;
    this.state = s;
  }

  /** Opened from a script (a quest's pair): he sees the lesson through. */
  private scripted = false;

  /** Seconds spent running away (fleeing tires). */
  private fleeFor = 0;

  /** Bring the next attack forward to `now + delay` (scripts: punishing an entangled target). */
  attackSoon(now: number, delay: number) {
    this.nextAttackAt = Math.min(this.nextAttackAt, now + delay);
  }

  /** Has this brain ever had a target (it called for help at the start). */
  get hasEngaged() {
    return this.engaged;
  }

  /** One fixed step: decide at 10 Hz, steer every step. */
  tick(p: Perception, svc: BrainServices, dt: number): Intent {
    const I = this.intent;
    // One-shot flags last a single step.
    I.shout = false;
    I.yield = false;
    I.flee = false;
    I.parry = false;
    I.hop = null;
    I.steady = false;
    I.phase = undefined;
    if (p.now >= this.nextDecide) {
      this.nextDecide = p.now + DECIDE_EVERY;
      I.attack = null;
      I.special = null;
      I.minWindup = undefined;
      this.decide(p, svc);
    } else {
      // An attack order is consumed by the system on the step it is issued.
      I.attack = null;
      I.special = null;
    }
    this.reactions(p);
    if (this.profile.style === 'knife') this.knifework(p);
    this.learn(p, svc);
    if (p.now < this.readUntil && !p.self.busy && !I.attack) I.guard = true;
    this.steer(p, dt);
    return I;
  }

  // ------------------------------------------------------------------ decisions

  private decide(p: Perception, svc: BrainServices) {
    const I = this.intent;
    const P = this.profile;
    const now = p.now;
    if (this.state === 'yield' || this.state === 'down') {
      svc.releaseToken();
      return;
    }
    const hp = p.self.health;
    if (!P.beast && P.yieldAt > 0 && hp <= P.yieldAt && !P.prefersFlee) {
      this.state = 'yield';
      I.yield = true;
      svc.releaseToken();
      return;
    }
    const fleeAt = P.prefersFlee ? Math.max(P.fleeAt, P.yieldAt) : P.fleeAt;
    if (this.state !== 'flee' && fleeAt > 0 && hp <= fleeAt) {
      this.setState('flee');
      I.flee = true;
      svc.releaseToken();
      return;
    }
    if (this.state === 'flee') return;
    // (never a man whose profile says that he neither yields nor runs)
    if (P.prefersFlee && (P.fleeAt > 0 || P.yieldAt > 0) && p.self.friendDown && this.losesHeart(hp)) {
      this.setState('flee');
      I.flee = true;
      svc.releaseToken();
      return;
    }

    const t = p.target;
    if (!t) {
      svc.releaseToken();
      if (this.state !== 'search') this.state = 'idle';
      else if (now > this.searchUntil) this.state = 'idle';
      return;
    }
    // An archer with arrows, and its target in sight and range, stands and shoots.
    if (this.shooting(p, svc)) return;
    // A new foe it was told to fight (engaged, called for help) is placed where it is at that
    // moment, seen or not: that is where the search starts.
    if (t.id !== this.foeId) {
      this.foeId = t.id;
      this.gaveUp = false;
      this.lastKnown.x = t.x;
      this.lastKnown.z = t.z;
      this.lastKnown.y = (p.self.y ?? 0) + (t.dy ?? 0);
      if (!t.visible) this.lastSeen = Math.max(this.lastSeen, now - 2.01);
    }
    if (t.visible) {
      this.lastSeen = now;
      this.lastKnown.x = t.x;
      this.lastKnown.z = t.z;
      this.lastKnown.y = (p.self.y ?? 0) + (t.dy ?? 0);
    } else if (now - this.lastSeen > 2) {
      svc.releaseToken();
      if (this.gaveUp) this.state = 'idle';
      else if (this.state !== 'search') {
        this.state = 'search';
        this.searchUntil = now + 20;
      } else if (now > this.searchUntil) {
        this.state = 'idle';
        this.gaveUp = true;
      }
      return;
    }
    this.gaveUp = false;

    if (!this.engaged) {
      this.engaged = true;
      if (!this.shoutedStart) {
        this.shoutedStart = true;
        I.shout = true;
      }
      // First swing a moment after contact, not instantly.
      this.nextAttackAt = now + 0.4 + this.rng() * 0.6;
      if (this.opener === 'chain') {
        this.chainLeft = 3;
        this.nextAttackAt = now + 0.6;
      } else if (this.opener === 'delayed-power') {
        this.tokenCooldownUntil = now + 3;
        this.nextAttackAt = now + 3;
        this.forceNext = 'power';
        this.pendingMinWindup = 1;
      }
      if (this.opener) this.scripted = true;
      this.opener = null;
    }
    if (!this.shoutedHalf && hp <= 0.5) {
      this.shoutedHalf = true;
      I.shout = true;
    }

    // Exhausted: back off to regenerate (§6.13 retreat).
    if (this.state === 'retreat') {
      if (p.self.stamina < 0.6 && !P.beast) {
        svc.releaseToken();
        this.script?.decide(this, p, svc);
        return;
      }
      this.state = 'circle';
    } else if (p.self.stamina < 0.25 && !P.beast && !p.self.busy) {
      this.state = 'retreat';
      svc.releaseToken();
      this.reactive = false;
      return;
    }

    const d = Math.hypot(t.x - p.self.x, t.z - p.self.z);
    this.pressure += ((t.attacking && d <= t.reach + 0.5 ? 1 : 0) - this.pressure) * 0.07;
    // Token turn-taking.
    if (svc.holdsToken() && !p.self.busy && (this.turnAttacks <= 0 || svc.tokenOverdue())) {
      svc.releaseToken();
      this.tokenCooldownUntil = now + 0.8 + this.rng() * 1.2;
    }
    // A shield man answers the blows that bounce off his shield, whoever's turn it is.
    if (P.style === 'shield' && !this.answer && this.answersNow(p.self.caught ?? 0, STYLE.shield.answerAfter[p.level ?? 'normalis']) && p.self.canAct && d <= p.self.reach && !t.barred && svc.requestToken(P.tokensCost)) {
      this.answer = true;
      this.nextAttackAt = now;
      this.waitForOpening = false;
      I.attack = p.level !== 'tiro' || this.rng() < 0.5 ? 'bash' : 'light';
      this.shoved = I.steady = p.level !== 'tiro';
      this.nextAttackAt = now + this.attackInterval;
      this.reactive = false;
      this.script?.decide(this, p, svc);
      return;
    }
    if (!p.self.caught) this.answer = false;
    let has = svc.holdsToken();
    if (!has && now >= this.tokenCooldownUntil && d <= CIRCLE.max + 3) {
      has = svc.requestToken(P.tokensCost);
      if (has) {
        this.turnAttacks = this.chainLeft > 0 ? this.chainLeft : 1 + Math.floor(this.rng() * 3);
        this.nextAttackAt = Math.max(this.nextAttackAt, now + 0.15 + this.rng() * 0.35);
      }
    }
    if (has) this.state = 'engage';
    else this.state = d > Math.max(CIRCLE.max + 1.5, p.self.reach + 0.3) ? 'approach' : 'circle';

    // Attack — a skilled fighter (chance blockSkill) doesn't swing into the target's wind-up: it
    // keeps its guard and strikes in the target's recovery instead (at most 1.5 s late).
    const chaining = this.chainLeft > 0;
    // (nobody swings at a post, or at boots three feet over his head)
    const opening = chaining || !(t.attacking && t.impactIn < Infinity) || !this.waitForOpening || now > this.nextAttackAt + 1.5;
    if (this.state === 'engage' && p.self.canAct && now >= this.nextAttackAt && d <= p.self.reach - 0.05 && opening && !t.barred) {
      let kind: 'light' | 'power' | 'feint' | 'bash' = this.rng() < P.powerChance ? 'power' : 'light';
      if (P.canFeint && this.rng() < 0.25 * P.aggression) kind = 'feint';
      // Against a target who keeps swinging, a shield fighter answers with the umbo [design]: the
      // bash knocks the next swing out of its wind-up instead of trading blows.
      const pressed = !!p.self.shield && this.pressure > 0.55;
      if (pressed && this.rng() < Math.min(0.9, P.blockSkill * 1.5)) kind = 'bash';
      if (this.forceNext) {
        kind = this.forceNext;
        this.forceNext = null;
      }
      const st = P.style;
      if (!chaining && kind !== 'feint' && !this.pendingMinWindup && (st === 'heavy' || st === 'drunk')) {
        const S = STYLE[st];
        kind = this.rng() < S.power ? 'power' : 'light';
        if (kind === 'power') this.pendingMinWindup = S.windup + (p.level === 'tiro' ? STYLE.heavy.tiroExtra : 0);
      }
      if (this.dart) {
        // In on the heels of the swing he let pass: one quick stab, no more, and no cut in the air puts him off it.
        kind = 'light';
        this.dart = false;
        I.steady = p.level !== 'tiro';
      }
      if (chaining) kind = 'light';
      I.attack = kind;
      if (this.pendingMinWindup > 0) {
        I.minWindup = this.pendingMinWindup;
        this.pendingMinWindup = 0;
      }
      if (kind !== 'feint') this.turnAttacks--;
      // The knife's turn over, he is off out of reach again.
      if (st === 'knife' && this.turnAttacks <= 0) this.hopBackAt = now + 0.1;
      // A chain swings again as soon as the last blow is over (inside the 0.35 s chain gap).
      if (chaining) this.chainLeft--;
      // Pressed behind the shield, it picks its moments more sparingly.
      this.nextAttackAt = this.chainLeft > 0 ? now : now + this.attackInterval * (0.85 + 0.3 * this.rng()) * (pressed ? 1.3 : 1);
      // A shield fighter fights from behind the shield: more often it waits for the opening [design].
      this.waitForOpening = this.rng() < (p.self.shield ? Math.min(0.9, P.blockSkill * 1.5) : P.blockSkill);
      // Taking the token to attack drops a reactive guard (§6.13).
      this.reactive = false;
      this.powerGuard = false;
    }

    this.preemptiveGuard(p);
    this.script?.decide(this, p, svc);
  }

  /**
   * The archer's turn (profile.shoot): true while it shoots, false to fight hand to hand (no
   * arrows left, the target out of sight, nearer than the range's minimum or beyond its maximum).
   * Not yet shooting, it wants the target 0.75 m beyond the minimum, so it doesn't flip between bow
   * and blade at the line. A draw under way is always finished.
   */
  private shooting(p: Perception, svc: BrainServices): boolean {
    const S = this.profile.shoot;
    const t = p.target;
    if (!S || !t) return false;
    const now = p.now;
    // A draw under way is finished whatever happens (the system looses the arrow).
    const drawing = this.state === 'shoot' && p.self.busy;
    if (!drawing) {
      if (!((p.self.ammo ?? 0) > 0) || !t.los) return false;
      const d = Math.hypot(t.x - p.self.x, t.z - p.self.z, t.dy ?? 0);
      const min = S.range[0] + (this.state === 'shoot' ? 0 : 0.75);
      if (d < min || d > S.range[1]) return false;
    }
    const I = this.intent;
    if (t.id !== this.foeId) {
      this.foeId = t.id;
      this.gaveUp = false;
    }
    this.lastSeen = now;
    this.lastKnown.x = t.x;
    this.lastKnown.z = t.z;
    if (this.state !== 'shoot') {
      this.state = 'shoot';
      // A beat to aim on first sight: its reaction time.
      this.nextShotAt = Math.max(this.nextShotAt, now + this.profile.reactionS);
      this.reactive = this.powerGuard = false;
    }
    // Tokens are for hand-to-hand turns.
    svc.releaseToken();
    if (!this.shoutedStart) {
      this.shoutedStart = true;
      I.shout = true;
    }
    if (!drawing && p.self.canAct && now >= this.nextShotAt) {
      I.special = 'shoot';
      const [a, b] = S.interval;
      this.nextShotAt = now + S.drawS + a + (b - a) * this.rng();
    }
    return true;
  }

  /** Pre-emptive guard spells: up for blockSkill × 0.6 of the time, in spells of 1–3 s. */
  private preemptiveGuard(p: Perception) {
    const f = this.profile.blockSkill * 0.6;
    if (f <= 0) {
      this.guardSpell = false;
      return;
    }
    if (this.guardToggleAt === 0) {
      // Start with the guard down for a random spell-gap.
      this.guardToggleAt = p.now + (1 + 2 * this.rng()) * ((1 - f) / f);
      return;
    }
    if (p.now < this.guardToggleAt) return;
    if (this.guardSpell) {
      this.guardSpell = false;
      const off = (1 + 2 * this.rng()) * ((1 - f) / f);
      this.guardToggleAt = p.now + off;
    } else {
      this.guardSpell = true;
      this.guardToggleAt = p.now + 1 + 2 * this.rng();
    }
  }

  /** Reactive guard, power-wind-up guard and parries; every step (they hinge on the reaction time). */
  private reactions(p: Perception) {
    const I = this.intent;
    const P = this.profile;
    const t = p.target;
    const fighting = this.state === 'engage' || this.state === 'circle' || this.state === 'approach' || this.state === 'retreat';
    if (!t || !fighting || !p.self.guardable) {
      this.reactive = this.powerGuard = false;
      this.reactiveAt = this.powerGuardAt = Infinity;
      this.prevInReach = false;
      I.guard = false;
      return;
    }
    const d = Math.hypot(t.x - p.self.x, t.z - p.self.z);
    const inReach = d <= t.reach + 0.25 && t.facingMe;
    const tired = p.self.stamina < 0.3;
    // The target stepping into reach while facing us — or still there when our own swing ends.
    const ownSwingEnded = this.prevBusy && !p.self.busy;
    // Being struck with the guard down is a stimulus too [design]: roll again.
    const struck = p.self.lastHitAt !== undefined && p.self.lastHitAt > this.lastStruck;
    if (struck) this.lastStruck = p.self.lastHitAt!;
    if (inReach && (!this.prevInReach || ownSwingEnded || struck) && !this.reactive && this.reactiveAt === Infinity) {
      // Pressed by a target who keeps swinging, a shield fighter gets the shield back up more surely [design].
      const skill = p.self.shield && this.pressure > 0.5 ? Math.min(0.95, P.blockSkill * 1.5) : P.blockSkill;
      const chance = skill * (tired ? 0.7 : 1);
      if (this.rng() < chance) this.reactiveAt = p.now + P.reactionS;
    }
    this.prevInReach = inReach;
    this.prevBusy = p.self.busy;
    if (!inReach) {
      this.reactive = false;
      this.reactiveAt = Infinity;
    } else if (p.now >= this.reactiveAt) {
      this.reactive = true;
      this.reactiveAt = Infinity;
    }
    if (tired) this.reactive = false;

    // A power wind-up can be read and guarded against.
    if (t.power) {
      if (!this.powerSeen) {
        this.powerSeen = true;
        if (this.rng() < P.blockSkill) this.powerGuardAt = p.now + P.reactionS;
      }
      if (p.now >= this.powerGuardAt) this.powerGuard = true;
    } else {
      this.powerSeen = false;
      this.powerGuard = false;
      this.powerGuardAt = Infinity;
    }

    // Timed parry.
    if (t.attacking && P.canParry) {
      if (!this.parryRolled && t.impactIn <= 0.12 && d <= t.reach + 0.3) {
        this.parryRolled = true;
        if (this.rng() < P.blockSkill * 0.4) I.parry = true;
      }
    } else this.parryRolled = false;

    if (P.style === 'shield' && !p.self.busy) {
      // Behind the board as long as the foe is in front of it, but for a breath now and then.
      if (p.now >= this.dutyAt) {
        const duty = STYLE.shield.duty[p.level ?? 'normalis'];
        this.dutyUp = !this.dutyUp || this.rng() < duty;
        this.dutyAt = p.now + (this.dutyUp ? 1.4 + this.rng() : ((1 - duty) / duty) * 1.9 + 0.35);
      }
      if (!t.facingMe || d > t.reach + 0.9) this.frontSince = Infinity;
      else if (this.frontSince === Infinity) this.frontSince = p.now;
      const front = p.now - this.frontSince >= P.reactionS;
      I.guard = !I.attack && p.self.stamina > 0.12 && (this.powerGuard || (this.dutyUp && front));
      return;
    }
    const betweenAttacks = this.state === 'engage' && !p.self.busy;
    const spell = this.guardSpell && (this.state === 'circle' || betweenAttacks || this.state === 'retreat');
    I.guard = !p.self.busy && !I.attack && (this.reactive || this.powerGuard || spell);
  }

  /** Is it time to answer the blows on his shield: `after` of them, a half being the toss of a coin (one toss a blow). */
  private answersNow(caught: number, after: number): boolean {
    if (caught >= after) return true;
    if (caught !== this.tossedAt) this.toss = this.rng() < 1 - (after - Math.floor(after));
    this.tossedAt = caught;
    return caught > 0 && caught >= Math.floor(after) && this.toss;
  }

  private toss = false;
  private tossedAt = 0;

  /** Does he lose heart: hurt and alone, or (rolled once) unhurt but with a friend down in front of him. */
  private losesHeart(hp: number): boolean {
    if (hp <= STYLE.nerve) return true;
    if (this.friendSeen) return false;
    this.friendSeen = true;
    return hp > 0.95 && !this.scripted && this.rng() < STYLE.betterOfIt;
  }

  private readRolled = false;
  private missSeen = false;
  /** Strings of plain cuts he has had from this foe lately: he sees the next one coming sooner. */
  private wise = 0;
  /** The guard is up for the cut he has read until then; his answer comes at that time. */
  private readUntil = -Infinity;
  private answerAt = Infinity;
  /** A shove is under way; when it has landed, the blow comes after it. */
  private shoved = false;

  /**
   * What he makes of somebody who only ever does one thing (not on Tiro): the same cut again and again springs
   * back off his guard and is answered with a shove, then a blow while the striker reels; a swing that met nothing, with a step in.
   * Every step (it hinges on the other's swing), after the ordinary decisions.
   */
  private learn(p: Perception, svc: BrainServices) {
    const t = p.target;
    const P = this.profile;
    const I = this.intent;
    const level = p.level ?? 'normalis';
    if (!t || t.barred || level === 'tiro' || P.beast || P.tier === 'boss' || P.tier === 'civilian' || P.style === 'drunk') return;
    if (this.state !== 'engage' && this.state !== 'circle') return;
    const d = Math.hypot(t.x - p.self.x, t.z - p.self.z);
    const go = (kind: 'light' | 'power' | 'shove' | 'bash') => {
      if (!svc.holdsToken() && !svc.requestToken(P.tokensCost)) return false;
      this.state = 'engage';
      I.attack = kind;
      I.steady = true;
      I.hop = null;
      I.guard = this.reactive = this.powerGuard = false;
      this.turnAttacks = Math.max(this.turnAttacks, 1);
      this.nextAttackAt = p.now + this.attackInterval;
      return true;
    };
    if (this.shoved && p.self.canAct && !I.attack) {
      this.shoved = false;
      if (t.reeling && d < p.self.reach + 0.6) go(P.style === 'heavy' || P.style === 'shield' ? 'power' : 'light');
      return;
    }
    if (!t.missed) this.missSeen = false;
    else if (!this.missSeen && p.self.canAct && d < p.self.reach + 0.5) {
      this.missSeen = true;
      if (this.rng() < STYLE.stepIn[level] * (p.alone === false ? 0.5 : 1) && go('light')) return;
    }
    // Anything but a plain cut, and he has to think again.
    if (t.power) this.wise = 0;
    if (!t.attacking || t.power || t.impactIn === Infinity) {
      if (!t.attacking) this.readRolled = false;
      if (this.answerAt !== Infinity && p.now >= this.answerAt && p.self.canAct) {
        this.answerAt = Infinity;
        if (d < p.self.reach + 0.4 && go(p.self.shield ? 'bash' : 'shove')) this.shoved = true;
      }
      return;
    }
    if (this.readRolled || !t.facingMe || d > t.reach + 0.3 || !p.self.canAct) return;
    this.readRolled = true;
    const n = Math.max(1, t.strung ?? 1);
    // With friends about he leaves the clever part to them half the time.
    const mind = p.alone === false ? 0.5 : 1;
    if (n === 2) this.wise = Math.min(2, this.wise + 1);
    if (P.style === 'knife' || I.attack) return;
    if (this.rng() >= mind * STYLE.read[level][Math.min(n + (n > 1 ? this.wise - 1 : 0), 4) - 1]) return;
    // The guard is there before the cut is: it springs back off it, and he is on the striker before he has it back.
    this.readUntil = p.now + t.impactIn + 0.1;
    this.answerAt = p.now + t.impactIn + 0.04;
  }

  /** On his toes: out of the way of a string of cuts, back in while the other recovers, and off again after his own turn. */
  private knifework(p: Perception) {
    const t = p.target;
    const I = this.intent;
    if (!t || t.barred || (this.state !== 'engage' && this.state !== 'circle')) return;
    const dx = p.self.x - t.x;
    const dz = p.self.z - t.z;
    const d = Math.hypot(dx, dz) || 1e-3;
    const away = (side: number, dist: number) => {
      const ux = dx / d;
      const uz = dz / d;
      const x = ux - uz * side;
      const z = uz + ux * side;
      const l = Math.hypot(x, z) || 1;
      I.hop = { x: x / l, z: z / l, d: dist };
    };
    if (p.now >= this.hopBackAt && p.self.canAct && !I.attack) {
      this.hopBackAt = Infinity;
      if (d < t.reach + 0.6) away(0, 1.5);
      return;
    }
    if (!t.attacking || t.power || t.impactIn === Infinity) {
      if (!t.attacking) this.hopRolled = false;
      return;
    }
    // Still shaking off the last one: he looks again as soon as he can move.
    if (this.hopRolled || d > t.reach + 0.5 || !t.facingMe || (p.level !== 'tiro' && !p.self.canAct)) return;
    this.hopRolled = true;
    const n = Math.max(1, t.strung ?? 1);
    // Nobody dances for ever: two in a row, and the third time he is likely to be a step late.
    const chance = STYLE.hop[p.level ?? 'normalis'][Math.min(n, 4) - 1] * (this.hops >= 2 ? STYLE.breath : 1);
    if (!p.self.canAct || I.attack) return;
    if (this.rng() >= chance) {
      this.hops = 0;
      return;
    }
    this.hops++;
    away((this.rng() - 0.5) * 0.9, 1.7);
    this.dart = true;
    this.state = 'engage';
    this.nextAttackAt = p.now + (p.level === 'tiro' ? lerp(STYLE.dartAfter[0], STYLE.dartAfter[1], this.rng()) : 0);
    this.tokenCooldownUntil = p.now;
  }

  // ------------------------------------------------------------------ steering

  private steer(p: Perception, dt: number) {
    const I = this.intent;
    const P = this.profile;
    const m = I.move;
    m.x = m.z = 0;
    I.goal = null;
    I.round = false;
    const s = p.self;
    const t = p.target;
    const speed = P.speedMult;
    switch (this.state) {
      case 'idle':
      case 'yield':
      case 'down':
        I.face = null;
        return;
      case 'search': {
        const dx = this.lastKnown.x - s.x;
        const dz = this.lastKnown.z - s.z;
        const d = Math.hypot(dx, dz);
        if (d > 1) {
          m.x = (dx / d) * AI_SPEEDS.walk * speed;
          m.z = (dz / d) * AI_SPEEDS.walk * speed;
          I.face = headingFromDir(dx, dz);
          I.goal = this.lastKnown;
          // Up or down a winding stair after him, not at the wall under his feet.
          I.round = d < 3 && s.y !== undefined && Math.abs(this.lastKnown.y - s.y) > 1;
        }
        return;
      }
      case 'flee': {
        if (!t) return;
        this.fleeFor += dt;
        const k = Math.min(1, this.fleeFor / AI_SPEEDS.fleeTire);
        const run = (AI_SPEEDS.flee + (AI_SPEEDS.fleeTired - AI_SPEEDS.flee) * k) * speed;
        const dx = s.x - t.x;
        const dz = s.z - t.z;
        const d = Math.hypot(dx, dz) || 1;
        m.x = (dx / d) * run;
        m.z = (dz / d) * run;
        I.face = headingFromDir(dx, dz);
        return;
      }
    }
    if (!t) return;
    const dx = t.x - s.x;
    const dz = t.z - s.z;
    const d = Math.hypot(dx, dz) || 1e-3;
    const ux = dx / d;
    const uz = dz / d;
    I.face = headingFromDir(dx, dz);
    // An archer plants where it stands to shoot (no allies' shuffle either).
    if (this.state === 'shoot') return;
    this.goalPt.x = t.x;
    this.goalPt.z = t.z;
    this.goalPt.y = p.self.y !== undefined ? p.self.y + (t.dy ?? 0) : 0;
    // Round the post to him, up or down: whoever's turn it is, and nobody waits for his turn where he can't be got at.
    if (t.barred && this.state !== 'retreat') {
      const v = AI_SPEEDS.walk * 1.4 * speed;
      m.x = ux * v;
      m.z = uz * v;
      I.goal = this.goalPt;
      I.round = true;
      return;
    }
    switch (this.state) {
      case 'approach': {
        const stop = s.reach + 0.3;
        if (d > stop) {
          const v = (d > stop + 3 ? AI_SPEEDS.run : AI_SPEEDS.walk * 1.3) * speed;
          m.x = ux * v;
          m.z = uz * v;
          I.goal = this.goalPt;
        }
        break;
      }
      case 'engage': {
        // Close enough to strike, never hugging (a dagger's reach is short).
        const want = Math.max(1.15, s.reach - 0.25);
        if (d > want + 0.1) {
          const v = (d > want + 2.5 ? AI_SPEEDS.run : AI_SPEEDS.walk * 1.4) * speed;
          m.x = ux * v;
          m.z = uz * v;
          I.goal = this.goalPt;
        } else if (d < Math.max(0.95, want - 0.7)) {
          m.x = -ux * AI_SPEEDS.walk * 0.8;
          m.z = -uz * AI_SPEEDS.walk * 0.8;
        }
        break;
      }
      case 'circle': {
        if (p.now >= this.circleSwitchAt) {
          this.circleSwitchAt = p.now + 2 + 2 * this.rng();
          this.circleDir = -this.circleDir;
        }
        let round = AI_SPEEDS.circle;
        // His friend has the foe's attention: round behind, and wait there.
        if (p.partner && this.profile.style && this.profile.style !== 'shield' && p.level !== 'tiro') {
          const bearing = Math.atan2(s.x - t.x, s.z - t.z);
          const astern = Math.atan2(t.x - p.partner.x, t.z - p.partner.z);
          const off = Math.atan2(Math.sin(astern - bearing), Math.cos(astern - bearing));
          if (Math.abs(off) > STYLE.behind) {
            this.circleDir = off > 0 ? 1 : -1;
            this.circleSwitchAt = p.now + 1;
            round = 2.4;
          } else round = 0.4;
        }
        const tangent = round * speed * this.circleDir;
        const radial = Math.max(-1.5, Math.min(1.5, (d - this.circleRadius) * 1.5));
        m.x = -uz * tangent + ux * radial;
        m.z = ux * tangent + uz * radial;
        break;
      }
      case 'retreat': {
        if (d < s.reach + 3) {
          m.x = -ux * AI_SPEEDS.walk * speed;
          m.z = -uz * AI_SPEEDS.walk * speed;
        }
        break;
      }
    }
    // Keep a little room between allies so they don't stack in one spot.
    for (const a of p.allies) {
      const ax = s.x - a.x;
      const az = s.z - a.z;
      const ad = Math.hypot(ax, az);
      if (ad > 1e-3 && ad < 1.6) {
        const push = (1.6 - ad) * 1.8;
        m.x += (ax / ad) * push;
        m.z += (az / ad) * push;
      }
    }
    void dt;
  }
}
