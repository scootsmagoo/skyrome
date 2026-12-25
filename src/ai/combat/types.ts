/**
 * What the combat AI sees and what it asks for. The brain never touches the scene, physics or
 * avatars: the combat system fills a `Perception` each step and applies the returned `Intent`, so
 * tests drive brains with a fake world (tests/combat-ai.test.ts).
 */
import type { CombatProfile } from '../../rpg/types';

export type BrainState = 'idle' | 'approach' | 'engage' | 'circle' | 'retreat' | 'flee' | 'yield' | 'search' | 'down' | 'shoot';

/**
 * How a fighter fights, on top of his numbers (CombatBrain):
 *   knife   keeps out of reach, darts in, hops back; reads a string of the same cut and lets it miss
 *   heavy   a big man or a big stick: few swings, wound up a long time, not stopped by light blows,
 *           and carried on by the ones that miss
 *   shield  behind the board until it is shoved or beaten aside; answers blows that bounce off it
 *   drunk   weaves, swings from the floor, falls over his own misses
 * None: the plain §6.13 fighter (civilians, beasts, bosses, archers, spearmen).
 */
export type FightStyle = 'knife' | 'heavy' | 'shield' | 'drunk';

const KNIVES = /^(pugio|sica|culter)/;
const HEAVY = new Set(['fustis', 'clava', 'caestus', 'dolabra', 'falx']);
/** Things carried on the left arm that are no shield. */
const NOT_SHIELDS = new Set(['fax', 'galerus', 'pugio', 'rete']);

export function styleOf(p: CombatProfile): FightStyle | undefined {
  if (p.beast || p.shoot || p.tier === 'boss' || p.tier === 'civilian') return undefined;
  if (p.archetype === 'ebrius-rixator') return 'drunk';
  if (p.shield && !NOT_SHIELDS.has(p.shield)) return 'shield';
  if (p.weapon && KNIVES.test(p.weapon)) return 'knife';
  if (p.weapon && HEAVY.has(p.weapon)) return 'heavy';
  return undefined;
}

/** The §6.11 numbers the AI reads, plus behaviour switches derived from tier and archetype. */
export interface BrainProfile {
  tier: string;
  aggression: number;
  blockSkill: number;
  reactionS: number;
  speedMult: number;
  yieldAt: number;
  fleeAt: number;
  tokensCost: number;
  /** Overrides lerp(2.5, 0.9, aggression) (§6.13). */
  attackIntervalS?: number;
  /** Share of power attacks: 30 %, elites 40 % (§6.13). */
  powerChance: number;
  /** Tiers ≥ veteran feint (§6.13). */
  canFeint: boolean;
  /** Elites, champions and bosses can parry (chance blockSkill × 0.4). */
  canParry: boolean;
  /** Runs instead of kneeling (the grassator "flees at low HP"). */
  prefersFlee?: boolean;
  /** How he fights (styleOf). */
  style?: FightStyle;
  /** Beasts never yield or retreat to regain stamina. */
  beast?: boolean;
  /** An archer (CombatProfile.shoot): plants and shoots while it has arrows and the target is in range and sight. */
  shoot?: { interval: [number, number]; range: [number, number]; drawS: number };
}

/** An archer's numbers when its profile's `shoot` leaves them out: range 3–22 m, 1.6–2.4 s between shots, a 0.9 s draw. */
export const SHOOT_DEFAULTS = { range: [3, 22] as [number, number], interval: [1.6, 2.4] as [number, number], drawS: 0.9 };

const FEINT_TIERS = new Set(['veteran', 'champion', 'elite', 'boss']);
const PARRY_TIERS = new Set(['champion', 'elite', 'boss']);

/** Derive the AI profile from a CombatProfile (§6.11 tier defaults are already in it). */
export function brainProfileFrom(p: CombatProfile, extra: Partial<BrainProfile> = {}): BrainProfile {
  return {
    tier: p.tier,
    aggression: p.aggression,
    blockSkill: p.blockSkill,
    reactionS: p.reactionS ?? 0.4,
    speedMult: p.speedMult ?? 1,
    yieldAt: p.beast ? 0 : (p.yieldAt ?? 0),
    fleeAt: p.fleeAt ?? 0,
    tokensCost: p.tokensCost ?? (p.tier === 'boss' ? 2 : 1),
    attackIntervalS: p.attackIntervalS,
    powerChance: p.tier === 'elite' ? 0.4 : 0.3,
    canFeint: FEINT_TIERS.has(p.tier),
    canParry: PARRY_TIERS.has(p.tier),
    beast: !!p.beast,
    style: styleOf(p),
    ...(p.shoot ? { shoot: { interval: p.shoot.interval ?? SHOOT_DEFAULTS.interval, range: p.shoot.range ?? SHOOT_DEFAULTS.range, drawS: p.shoot.drawS ?? SHOOT_DEFAULTS.drawS } } : {}),
    ...extra,
  };
}

export interface SelfPerception {
  x: number;
  /** Height of the feet. */
  y?: number;
  z: number;
  heading: number;
  /** Health and stamina as fractions 0..1. */
  health: number;
  stamina: number;
  /** In an attack, a stagger or any action that ignores new orders. */
  busy: boolean;
  /** Can start an attack now (not busy, not exhausted, weapon drawn). */
  canAct: boolean;
  /** Centre-to-centre distance at which this NPC's weapon reaches the target. */
  reach: number;
  /** Has a shield or weapon to guard with. */
  guardable: boolean;
  /** Carries a shield (fights from behind it: more patient for an opening). */
  shield?: boolean;
  /** Boss props (Nereus' net). */
  hasNet?: boolean;
  /** When it was last struck (combat clock), for the guard reaction to a blow. */
  lastHitAt?: number;
  /** Arrows left (archers). */
  ammo?: number;
  /** Blows caught on the guard in a row, just now. */
  caught?: number;
  /** A friend in this fight has gone down or run. */
  friendDown?: boolean;
}

export interface TargetPerception {
  id: string;
  x: number;
  z: number;
  heading: number;
  /**
   * Seen (line of sight) or close enough to be heard: the brain keeps track of where it is. Never
   * for a target more than 2.5 m above or below (another floor: no chasing it hand to hand).
   */
  visible: boolean;
  /** Height of the target's feet above this NPC's (m). */
  dy?: number;
  /** A clear line of sight whatever the height (archers only; absent for the rest). */
  los?: boolean;
  /** Near enough in plan, but no blow gets there: the post of a winding stair between them, or too far up or down it. */
  barred?: boolean;
  /** Centre-to-centre distance at which the target's weapon reaches this NPC. */
  reach: number;
  /** Winding up or striking. */
  attacking: boolean;
  /** Charging or winding up a power attack. */
  power: boolean;
  /** Seconds until the target's current attack lands (Infinity if none). */
  impactIn: number;
  /** The target faces this NPC (±60°). */
  facingMe: boolean;
  /** Caught in a net (Nereus follows up). */
  entangled?: boolean;
  /** Light swings in a row, each close on the last. */
  strung?: number;
  /** Seconds the target still needs to recover from the swing it has just made. */
  open?: number;
  /** …and that swing met nothing. */
  missed?: boolean;
  /** Knocked off balance just now (staggered). */
  reeling?: boolean;
}

export interface Perception {
  now: number;
  self: SelfPerception;
  target: TargetPerception | null;
  /** Allies close by, for spacing in the circle. */
  allies: ReadonlyArray<{ x: number; z: number }>;
  night?: boolean;
  /** The friend whose turn it is with the same target. */
  partner?: { x: number; z: number } | null;
  /** Nobody else is on the same target. */
  alone?: boolean;
  /** The difficulty, in three bands (the easy ones: foes read less and never go round behind). */
  level?: 'tiro' | 'normalis' | 'difficilis';
}

/** Token access for this brain (the system binds holder id and target). */
export interface BrainServices {
  requestToken(cost: number): boolean;
  releaseToken(): void;
  holdsToken(): boolean;
  tokenOverdue(): boolean;
  rng(): number;
}

export interface Intent {
  /** Desired horizontal velocity (m/s, world). */
  move: { x: number; z: number };
  /** Heading to face, or null to keep. */
  face: number | null;
  /**
   * Where the movement is meant to lead (the target, its last known position), or null for moves
   * without a destination (circling, retreating, fleeing). The system routes `move` around
   * obstacles toward it (src/ai/combat/pathing.ts).
   */
  goal: { x: number; y?: number; z: number } | null;
  /** The goal is close, with something solid between: go round it. */
  round: boolean;
  guard: boolean;
  /** Try a timed parry now (elites, champions, bosses). */
  parry: boolean;
  /** 'bash': a shield fighter's umbo strike against a target who keeps swinging; 'shove': anybody's, with hand and shoulder. */
  attack: 'light' | 'power' | 'feint' | 'bash' | 'shove' | null;
  /** He has seen it coming: light blows don't put him off this attack. */
  steady: boolean;
  /** Hop this way (unit) and this far, out of a blow. */
  hop: { x: number; z: number; d: number } | null;
  /** Boss actions: 'net', 'sandKick'. */
  special: string | null;
  /** Stretch the next attack's wind-up to at least this (Nereus' telegraphed follow-up). */
  minWindup?: number;
  /** Call for help this step (combat start, 50 % health). */
  shout: boolean;
  /** Entered yield / flee this step. */
  yield: boolean;
  flee: boolean;
  /** Boss phase changed to this (1-based) this step. */
  phase?: number;
}

export function emptyIntent(): Intent {
  return { move: { x: 0, z: 0 }, face: null, goal: null, round: false, guard: false, parry: false, attack: null, steady: false, hop: null, special: null, shout: false, yield: false, flee: false };
}
