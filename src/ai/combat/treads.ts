/**
 * Stairs indoors. The straight-line probe (pathing.ts) sees a flight of stairs as a wall, and in a
 * cell there is no heightmap to say otherwise: this feels its way along the floor, a tread at a time.
 */

/** Height of the first solid thing within `len` metres below (or, for `ahead`, whether there is one in front). */
export interface Feeler {
  ahead(x: number, y: number, z: number, dx: number, dz: number, len: number): boolean;
  below(x: number, y: number, z: number, len: number): number | null;
}

const PACE = 0.3;
/** The probe's height over the feet: above any tread's edge at the next pace, below a man's chest. */
const REACH = 0.95;
const MAX_STEP = 0.45;
const MAX_DROP = 0.55;

/** Can a man walk `L` metres along the unit vector (dx, dz) from feet height `y`, taking what steps there are? */
export function climbs(f: Feeler, ax: number, az: number, dx: number, dz: number, L: number, y: number): boolean {
  const n = Math.ceil(L / PACE);
  for (let i = 1, feet = y; i <= n; i++) {
    const from = Math.min(L, (i - 1) * PACE);
    const to = Math.min(L, i * PACE);
    if (f.ahead(ax + dx * from, feet + REACH, az + dz * from, dx, dz, to - from + 0.05)) return false;
    const floor = f.below(ax + dx * to, feet + REACH, az + dz * to, REACH + MAX_DROP);
    if (floor === null || floor - feet > MAX_STEP) return false;
    feet = floor;
  }
  return true;
}
