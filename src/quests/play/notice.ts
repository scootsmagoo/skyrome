/**
 * How fast somebody notices the player: the formula of GDD §14.2, pure (no three.js, no game).
 * `stealth.ts` feeds it from the world five times a second for the few people who are watching.
 *
 *   rate = visual + hearing, in points a second; 35 = he wonders, 100 = he has seen you.
 *
 * Two rules are ours, for streets, where the design document has only guards in mind:
 *  - `street`: a man in a street has people behind him all day. A rate under `STREET_FLOOR` counts
 *    as nothing, so a player who keeps a dozen metres back, or stands still among people when the
 *    man looks round, is one of the crowd.
 *  - Nobody looks up: a player `HIGH` m or more above him is a fifth as easy to see.
 */

/** He stops and wonders. */
export const SUSPICIOUS = 35;
/** He has seen you. */
export const NOTICED = 100;
/** Points a second lost while he perceives nothing. */
export const DECAY = 15;
/** Street manners: less than this a second is just somebody behind you. */
export const STREET_FLOOR = 7;
/** Somebody who has stopped to look behind him makes out this much by night, and this far (m): the street has its lamps. */
export const KEEN_LIGHT = 0.7;
export const KEEN_RANGE = 24;
/** This far above his head he doesn't look (m). */
export const HIGH = 3;

export type Gait = 'still' | 'walk' | 'run' | 'sprint';

export interface NoticeInput {
  /** Distance to the player (m, on the ground). */
  distance: number;
  /** Angle between where he looks and the player (rad, 0..π). */
  angle: number;
  /** Nothing solid between his eyes and the player. */
  sight: boolean;
  gait: Gait;
  sneaking?: boolean;
  /** 0.2 dark … 1 sunlit (a torch in the player's hand adds 0.5). */
  light: number;
  night?: boolean;
  /** Three people or more stand within 3 m of the player. */
  crowd?: boolean;
  /** The perk Crowd Blend. */
  blend?: boolean;
  /** Stealth skill, 0..100. */
  stealth: number;
  /** He carries a light himself: he sees 18 m at night instead of 12. */
  hisLight?: boolean;
  /** He has stopped to look who is there (by night he sees more than in passing). */
  keen?: boolean;
  /** Metres the player is above him. */
  above?: number;
  /** The player carries something that people look at. */
  conspicuous?: boolean;
  /** The sheet's modifiers, as multipliers (1 = none). */
  noise?: number;
  visibility?: number;
  hobnails?: boolean;
  heavyArmor?: boolean;
  /** He sleeps: he can only hear. */
  asleep?: boolean;
  /** Street manners (above). */
  street?: boolean;
}

const VISUAL: Record<Gait, number> = { still: 0.6, walk: 1, run: 1.5, sprint: 2 };
const STEPS: Record<Gait, number> = { still: 0, walk: 1, run: 1.5, sprint: 2 };

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

export function visualRate(i: NoticeInput): number {
  if (!i.sight || i.asleep) return 0;
  const skill = 1 - Math.min(100, Math.max(0, i.stealth)) / 200;
  const light = i.keen ? Math.max(i.light, KEEN_LIGHT) : i.light;
  const v = light * (i.sneaking ? 0.5 : 1) * VISUAL[i.gait] * (i.crowd ? (i.blend ? 0.4 : 0.6) : 1) * skill * (i.conspicuous ? 1.5 : 1) * Math.max(0, i.visibility ?? 1);
  const a = i.angle <= 0.698 ? 1 : i.angle <= 1.396 ? 0.5 : 0.15;
  const range = i.night ? (i.keen ? KEEN_RANGE : i.hisLight ? 18 : 12) : 25;
  const p = clamp01(1 - i.distance / range) ** 2;
  return 100 * v * a * p * ((i.above ?? 0) >= HIGH ? 0.2 : 1);
}

export function hearingRate(i: NoticeInput): number {
  const range = i.gait === 'sprint' ? 12 : 8;
  const skill = 1 - Math.min(100, Math.max(0, i.stealth)) / 200;
  const noise = STEPS[i.gait] * (i.hobnails ? 1.2 : 1) * (i.heavyArmor ? 1.5 : 1) * (i.sneaking ? 0.3 : 1) * skill * (i.crowd ? 0.5 : 1) * Math.max(0, i.noise ?? 1);
  return 40 * noise * clamp01(1 - i.distance / range) ** 2;
}

/** Points a second: positive while he perceives the player, −DECAY while he doesn't. */
export function noticeRate(i: NoticeInput): number {
  const r = visualRate(i) + hearingRate(i);
  return r <= 0 || (i.street && r < STREET_FLOOR) ? -DECAY : r;
}

/** How light it is outdoors at a clock hour: 1 by day, 0.2 at night, a ramp at dawn and dusk. */
export function lightAt(hour: number): number {
  const up = clamp01((hour - 4.6) / 1.2);
  const down = clamp01((20.2 - hour) / 1.4);
  return 0.2 + 0.8 * Math.min(up, down);
}

export function gaitOf(speed: number, sprinting: boolean): Gait {
  return speed < 0.4 ? 'still' : sprinting ? 'sprint' : speed > 2.6 ? 'run' : 'walk';
}
