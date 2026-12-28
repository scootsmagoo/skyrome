/**
 * What a foot raises from the ground it lands on (pure): dust off sand, earth and gravel, hardly any off paving, none off
 * grass, marble or boards; a splash instead once the ground is wet. The surface names are the footstep sounds'
 * (audio/sounds/footsteps.ts), so what is seen and what is heard always agree.
 */
import type { Gait, Surface } from '../audio/sounds/footsteps';

export interface FootEffect {
  /** 0 = nothing at all; 1 = a hard run on sand. */
  dust: number;
  splash: number;
  /** Colour of the dust (sRGB hex): well paler than the ground it comes off (fine dust in the air is; in the ground's own colour it cannot be seen against it). */
  color: number;
}

/** Dust off dry ground at a run, and the colour of it. */
const DUST: Record<Surface, readonly [amount: number, color: number]> = {
  sand: [1, 0xe8d9b6],
  dirt: [0.85, 0xdac6a3],
  gravel: [0.5, 0xd3c8b4],
  cobbles: [0.16, 0xcac2b4],
  stone: [0.13, 0xccc5b8],
  marble: [0, 0xd0cbc0],
  wood: [0, 0xa89880],
  grass: [0, 0x9a8f6a],
  water: [0, 0xffffff],
};

/** How much of a splash wet ground gives (sand and grass drink it). */
const SPLASH: Record<Surface, number> = { stone: 1, marble: 0.9, cobbles: 1, wood: 0.5, gravel: 0.5, dirt: 0.6, sand: 0.12, grass: 0.25, water: 1 };

const GAIT: Record<Gait, number> = { run: 1, walk: 0.2, sneak: 0 };

/** The ground stops dusting by the time it is this wet (SkySystem's wetness, 0..1). */
export const DAMP = 0.22;

/**
 * The ground a foot is seen to land on. The sounds read the terrain's own cover and do not know the streets the city lays
 * over it: where one of stone lies (`paved`), earth and grass under it raise nothing.
 */
export function seenSurface(heard: Surface, paved: boolean): Surface {
  return paved && (heard === 'dirt' || heard === 'grass' || heard === 'sand' || heard === 'gravel') ? 'cobbles' : heard;
}

/**
 * `speed` m/s over the ground, `wet` 0..1, `strength` 0..1 how hard the foot came down. `out` is filled and returned.
 */
export function footEffect(surface: Surface, gait: Gait, speed: number, wet: number, strength: number, out: FootEffect): FootEffect {
  const [amount, color] = DUST[surface];
  // A run at 4 m/s is the measure; a sprint raises half as much again.
  const pace = GAIT[gait] * Math.min(1.5, Math.max(0.6, speed / 4));
  const force = pace * (0.5 + 0.5 * Math.min(1, Math.max(0, strength)));
  out.color = color;
  out.dust = amount * force * Math.max(0, 1 - wet / DAMP);
  if (surface === 'water') out.splash = Math.max(0.35, force);
  else out.splash = wet > DAMP ? SPLASH[surface] * force * Math.min(1, (wet - DAMP) / 0.4) : 0;
  return out;
}

/** A body or both feet coming down at once: `impact` 0..1 (a fall, a landing, a dodge). */
export function fallEffect(surface: Surface, impact: number, wet: number, out: FootEffect): FootEffect {
  footEffect(surface, 'run', 4, wet, 1, out);
  const k = 0.6 + 1.2 * Math.min(1, Math.max(0, impact));
  out.dust *= k;
  out.splash *= k;
  return out;
}
