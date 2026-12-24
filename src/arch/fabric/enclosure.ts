/** Free walls of a block: the garden and court walls that close the ring of houses (ring.ts), and their gates. */
import { Rng } from '../../core/Rng';
import type { MaterialId } from '../../gfx/materialIds';
import type { Draw } from './draw';
import { runMin } from './foundation';
import type { FrontWall } from './ring';
import { weatherWall } from './stains';
import type { HeightFn } from './types';

/**
 * A compound wall on the property line (2.6 m, plastered or brick, tile coping), stepped down a
 * slope in ≤ 3 m panels, with a timber gate in the middle of the longer stretches.
 */
export function compoundWall(d: Draw, w: FrontWall, H: HeightFn, wealth: number, detail: boolean) {
  const rng = new Rng(w.seed);
  const mat: MaterialId = rng.chance(0.45 - 0.2 * wealth) ? 'brick' : rng.pick(['plaster_cream', 'plaster_ochre', 'plaster_white'] as const);
  const dx = w.b[0] - w.a[0], dz = w.b[1] - w.a[1];
  const len = Math.hypot(dx, dz);
  if (len < 0.5) return;
  const rot = Math.atan2(dx, dz) - Math.PI / 2; // local +x along the wall
  const th = 0.45, hgt = 2.6;
  const gw = w.gate && detail ? Math.min(2.4, len - 0.5) : 0;
  const g0 = (len - gw) / 2, g1 = g0 + gw;
  const pieces: [number, number][] = gw ? [[0, g0], [g1, len]] : [[0, len]];
  const at = (s: number): [number, number] => [w.a[0] + (dx * s) / len, w.a[1] + (dz * s) / len];
  for (const [s0, s1] of pieces) {
    // Panels of 3 m, or 2 m where the ground falls more than 0.3 per metre, each standing on the
    // lowest ground under both its faces (sampled every metre) so none hangs over a dip.
    const steep = runMin(H, ...at(s0), ...at(s1), th / 2 + 0.35);
    const panel = (steep.max - steep.min) / Math.max(1, s1 - s0) > 0.3 ? 2 : 3;
    const n = Math.max(1, Math.ceil((s1 - s0) / panel));
    // (one collider for a run on level ground)
    const level = steep.max - steep.min < 0.4;
    if (level && s1 - s0 > 0.05) {
      const [mx, mz] = at((s0 + s1) / 2);
      d.at(mx, 0, mz, rot).solid(-(s1 - s0) / 2, steep.min - 0.45, -th / 2, (s1 - s0) / 2, steep.max + hgt, th / 2);
    }
    for (let k = 0; k < n; k++) {
      const a0 = s0 + ((s1 - s0) * k) / n, a1 = s0 + ((s1 - s0) * (k + 1)) / n;
      if (a1 - a0 < 0.05) continue;
      const [x0, z0] = at(a0), [x1, z1] = at(a1);
      const g = runMin(H, x0, z0, x1, z1, th / 2 + 0.35);
      const lo = g.min - 0.45, hi = g.max;
      const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, L = a1 - a0;
      const top = hi + hgt;
      const f = d.at(mx, 0, mz, rot);
      f.box(mat, 0, (lo + top) / 2, 0, L + 0.02, top - lo, th);
      coping(f, L + 0.06, top, th / 2 + 0.1);
      if (!level) f.solid(-L / 2, lo, -th / 2, L / 2, top, th / 2);
      if (detail) for (const face of [0, 1]) weatherWall(f.at(0, hi, face ? th / 2 : -th / 2, face * Math.PI), {
        x0: -L / 2, x1: L / 2, top: hgt, openings: [], sills: [], courses: [hgt], ground: H, plaster: mat !== 'brick', seed: w.seed + k * 7 + face, wealth: wealth * 0.5,
      });
    }
  }
  if (gw) {
    const [gx, gz] = at(len / 2);
    const y = H(gx, gz);
    const f = d.at(gx, y, gz, rot);
    // Posts, lintel with a little tiled hood, and the two leaves of the gate: shut, or back against the
    // sides of the passage where the court is anybody's (the walkable ground runs through).
    for (const sx of [-1, 1]) f.box('travertine', sx * (gw / 2 + 0.12), 1.4, 0, 0.3, 2.8, th + 0.1);
    f.box('travertine', 0, 2.88, 0, gw + 0.6, 0.24, th + 0.1);
    f.box('roof_tile', 0, 3.08, 0, gw + 0.9, 0.16, th + 0.5);
    if (w.open) {
      const lw = gw / 2 - 0.04;
      for (const sx of [-1, 1]) {
        const x = sx * (gw / 2 - 0.05);
        f.box('wood_dark', x, 1.2, th / 2 + lw / 2, 0.09, 2.4, lw);
        f.solid(x - 0.05, 0, th / 2, x + 0.05, 2.4, th / 2 + lw);
        f.solid(sx * (gw / 2 + 0.12) - 0.15, 0, -th / 2, sx * (gw / 2 + 0.12) + 0.15, 2.8, th / 2);
      }
      f.solid(-gw / 2, 2.76, -th / 2, gw / 2, 3.1, th / 2);
      return;
    }
    f.box('wood_dark', -gw / 4, 1.2, 0, gw / 2 - 0.04, 2.4, 0.09);
    f.box('wood_dark', gw / 4, 1.2, 0, gw / 2 - 0.04, 2.4, 0.09);
    f.box('iron', 0, 1.15, -0.06, 0.08, 0.08, 0.04);
    f.solid(-gw / 2, 0, -0.08, gw / 2, 2.4, 0.08);
  }
}

/** The tiled coping of a wall: two short slopes and their eaves (UVs as roof.ts: tiles run down them). */
function coping(f: Draw, len: number, y: number, half: number) {
  const rise = 0.13, lip = 0.05, h = len / 2;
  const pos: number[] = [], uv: number[] = [];
  const quad = (p: number[][], v: number[]) => {
    for (const k of [0, 1, 2, 0, 2, 3]) {
      pos.push(...p[k]);
      uv.push((p[k][0] + h) / 2, v[k] / 2);
    }
  };
  for (const s of [-1, 1]) {
    const a = -s * h, b = s * h; // counter-clockwise from outside on both sides
    quad([[b, y + lip, s * half], [a, y + lip, s * half], [a, y + lip + rise, 0], [b, y + lip + rise, 0]].reverse(), [0.05, 0.05, 0.45, 0.45]);
    quad([[b, y, s * half], [a, y, s * half], [a, y + lip, s * half], [b, y + lip, s * half]].reverse(), [0.05, 0.05, 0, 0]);
    f.poly('roof_tile', s > 0 ? [{ x: h, y, z: half }, { x: h, y, z: -half }, { x: h, y: y + lip, z: -half }, { x: h, y: y + lip + rise, z: 0 }, { x: h, y: y + lip, z: half }] : [{ x: -h, y, z: -half }, { x: -h, y, z: half }, { x: -h, y: y + lip, z: half }, { x: -h, y: y + lip + rise, z: 0 }, { x: -h, y: y + lip, z: -half }]);
  }
  f.poly('wood_dark', [{ x: -h, y, z: -half }, { x: h, y, z: -half }, { x: h, y, z: half }, { x: -h, y, z: half }]);
  f.tris('roof_tile', pos, { uvs: uv });
}
