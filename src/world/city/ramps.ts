/**
 * A bridge's ramp comes down to the street well inside the bank's block (the Fabrician Bridge's 12 m beyond
 * it), and the wall that closes the block ran straight across it: nobody could get on or off. The wall is cut
 * where the ramp goes through, and ends against its parapets.
 */
import type { FrontWall } from '../../arch/fabric/ring';
import { pointInPolygon } from '../../arch/fabric/polygon';
import { BRIDGES } from '../../data/atlas';
import { WORLD_SCALE as S } from '../coords';

/** How far the ramps run on beyond the atlas's ends, a and b (m; bridges/layout.ts works it out from the ground, tests/city.ramps.test.ts compares). */
export const RUN: Record<string, readonly [number, number]> = {
  'pons-mulvius': [8.5, 8.5], 'pons-neronianus': [5.5, 16.5], 'pons-agrippae': [16.5, 16], 'pons-fabricius': [12.5, 17.5],
  'pons-cestius': [0.5, 5], 'pons-aemilius': [11.5, 1], 'pons-sublicius': [1.5, 2.5],
};
/** What the parapets take beside the way (m). */
const PARAPET = 0.35;

export interface Ramp { x: number; z: number; ux: number; uz: number; from: number; to: number; half: number }

export const RAMPS: readonly Ramp[] = BRIDGES.map((b) => {
  const x = b.a[0] * S, z = b.a[1] * S, dx = b.b[0] * S - x, dz = b.b[1] * S - z, l = Math.hypot(dx, dz);
  const [ra, rb] = RUN[b.id] ?? [10, 10];
  return { x, z, ux: dx / l, uz: dz / l, from: -ra, to: l + rb, half: (b.width * S) / 2 + PARAPET };
});

/** The walls of a block with the bridges' ramps let through; a wall no ramp crosses is handed back as it is. */
export function throughWalls(walls: FrontWall[], ramps: readonly Ramp[] = RAMPS): FrontWall[] {
  let out = walls;
  for (const r of ramps) {
    const next: FrontWall[] = [];
    for (const w of out) {
      const u = (p: readonly number[]) => (p[0] - r.x) * r.ux + (p[1] - r.z) * r.uz;
      const v = (p: readonly number[]) => (p[1] - r.z) * r.ux - (p[0] - r.x) * r.uz;
      const va = v(w.a), vb = v(w.b);
      const t = (at: number) => (at - va) / (vb - va);
      const t0 = Math.max(0, Math.min(t(-r.half), t(r.half))), t1 = Math.min(1, Math.max(t(-r.half), t(r.half)));
      const mid = u(w.a) + (u(w.b) - u(w.a)) * ((t0 + t1) / 2);
      if (!(t0 < t1) || mid < r.from || mid > r.to) {
        next.push(w);
        continue;
      }
      const at = (k: number): FrontWall['a'] => [w.a[0] + (w.b[0] - w.a[0]) * k, w.a[1] + (w.b[1] - w.a[1]) * k];
      const l = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]);
      if (t0 * l > 0.4) next.push({ ...w, b: at(t0), gate: false, open: undefined });
      if ((1 - t1) * l > 0.4) next.push({ ...w, a: at(t1), gate: false, open: undefined });
    }
    out = next;
  }
  return out;
}

/** At a ramp's edge, where a cut wall ends against the parapet (the block audit's loose ends). */
export function atRamp(x: number, z: number): boolean {
  return RAMPS.some((r) => {
    const u = (x - r.x) * r.ux + (z - r.z) * r.uz, v = (z - r.z) * r.ux - (x - r.x) * r.uz;
    return u > r.from - 1 && u < r.to + 1 && Math.abs(v) < r.half + 0.5;
  });
}

/** Does a bridge come down inside this block? A garden is left open then: the Fabrician Bridge ended in a walled one. */
export function rampInside(outline: readonly (readonly number[])[]): boolean {
  return RAMPS.some((r) => [r.from, r.to].some((u) => pointInPolygon([r.x + r.ux * u, r.z + r.uz * u], outline as never)));
}
