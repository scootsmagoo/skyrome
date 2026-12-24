/**
 * What weather and use have done to a house wall, put where the cause is: dirty water runs down from
 * the ends of a sill and from under a string course or cornice, damp takes the plaster off from the
 * foot up, carts knock it off the corners, and a patch comes away under a leaking sill. Quads a
 * centimetre or two off the wall with the `wall_damage` and `wall_stain` materials, all cut from one
 * atlas (gfx/textures/tools/wall-decals.py), so a whole city of them is two draw calls.
 *
 * Everything is seeded by the building, apart from the generators' own streams, so 'full' and 'mid'
 * agree and no other choice of theirs changes. The far levels carry none (the decals fade out first).
 */
import { Rng } from '../../core/Rng';
import type { Draw } from './draw';
import type { LocalGround } from './types';
import type { Opening } from './wall';

const ATLAS = 1024;
/** Metres per atlas pixel. */
const PX = 0.00375;

/** Rectangles of the atlas in pixels from its top left: [x, y, w, h] (wall-decals.py CELLS). */
export const CELLS = {
  /** Lost at the foot, over brick; over tufa rubble. The bottom edge is open. */
  footA: [0, 0, 640, 288],
  footB: [640, 0, 384, 288],
  /** Lost at a corner: the left edge is open, and the bottom. */
  corner: [0, 288, 256, 448],
  /** Runs from the two ends of a sill, which stand at 12 % and 88 % of the width. */
  sillA: [256, 288, 256, 448],
  sillB: [512, 288, 192, 448],
  /** An island in the open wall. */
  patch: [704, 288, 320, 224],
  /** Hanging from an edge above: the top is open. */
  top: [704, 512, 320, 224],
  /** A soiled edge with runs of all lengths; repeats along the wall. */
  course: [0, 736, 1024, 288],
} as const;
type Cell = keyof typeof CELLS;

export interface WeatherSpec {
  /** The wall's extent in its frame, and its top (the wall plate). */
  x0: number;
  x1: number;
  top: number;
  /** The openings cut in it. */
  openings: readonly Opening[];
  /** The openings among them with a projecting sill. */
  sills: readonly Opening[];
  /** Undersides of the projecting courses and the cornice. */
  courses: readonly number[];
  /** Ground in the building's root frame. */
  ground: LocalGround;
  /** Painted plaster: it comes off. Brick only streaks. */
  plaster: boolean;
  /** A masonry socle carries the plaster above ground that lies below the floor (y = 0). */
  socle?: boolean;
  /** Free corners at x0 and x1: a seed each, shared by the two walls that meet there. */
  corners?: readonly [number | null, number | null];
  seed: number;
  /** 0 poor (much lost) … 1 rich. */
  wealth?: number;
}

/** Draws one wall's weathering on its frame `F` (outer face at z = 0, out is −z). */
export function weatherWall(F: Draw, s: WeatherSpec) {
  const rng = new Rng((s.seed ^ 0x57a1b5) >>> 0);
  const g = F.ground(s.ground);
  const wear = 1.15 - 0.6 * (s.wealth ?? 0.4);
  const taken: [number, number, number, number][] = [];
  /** Is this rectangle clear of every opening (with its frame and shutters) and of other patches? */
  const clear = (x0: number, y0: number, x1: number, y1: number, pad = 0.14, except?: Opening) =>
    !s.openings.some((o) => o !== except && o.x0 - pad < x1 && o.x1 + pad > x0 && o.y0 - pad < y1 && o.y1 + pad > y0) && !taken.some((t) => t[0] < x1 && t[2] > x0 && t[1] < y1 && t[3] > y0);
  const take = (x0: number, y0: number, x1: number, y1: number) => taken.push([x0, y0, x1, y1]);

  if (s.plaster) {
    // ---- corners, from the ground up, as high on both faces
    [s.x0, s.x1].forEach((cx, end) => {
      const seed = s.corners?.[end];
      if (seed == null) return;
      const cr = new Rng((seed ^ 0xc02e) >>> 0);
      if (!cr.chance(0.5 * wear)) return;
      const k = cr.range(0.7, 1.25), dir = end ? -1 : 1;
      const w = 256 * PX * k * rng.range(0.75, 1.15), h = 448 * PX * k;
      const y = foot(g, s, cx + dir * 0.2);
      const a = Math.min(cx, cx + dir * w), b = Math.max(cx, cx + dir * w);
      if (!clear(a, y, b, y + h)) return;
      take(a, y, b, y + h);
      quad(F, 'wall_damage', 'corner', a, b, y - 0.05, y - 0.05, y + h, -0.024, dir < 0);
    });
    // ---- the foot, between the openings that reach down to it
    let x = s.x0 + rng.range(0.1, 2.5);
    while (x < s.x1 - 0.9) {
      const cell: Cell = rng.chance(0.6) ? 'footA' : 'footB';
      const k = rng.range(0.6, 1.2);
      const w = CELLS[cell][2] * PX * k, h = CELLS[cell][3] * PX * k * rng.range(0.7, 1.15);
      const flip = rng.chance(0.5);
      if (x + w < s.x1 - 0.05 && rng.chance(0.62 * wear)) {
        const ya = foot(g, s, x), yb = foot(g, s, x + w);
        if (clear(x, Math.min(ya, yb), x + w, Math.max(ya, yb) + h)) {
          take(x, Math.min(ya, yb), x + w, Math.max(ya, yb) + h);
          quad(F, 'wall_damage', cell, x, x + w, ya - 0.05, yb - 0.05, Math.max(ya, yb) + h, -0.024, flip);
        }
      }
      x += w * 0.8 + rng.range(0.2, 3.2);
    }
    // ---- under sills and courses, where water gets behind the coat
    for (const o of s.sills) {
      if (!rng.chance(0.16 * wear)) continue;
      const k = rng.range(0.7, 1.2), w = 320 * PX * k, h = 224 * PX * k;
      const cx = rng.chance(0.5) ? o.x0 : o.x1, y = o.y0 - 0.085;
      if (cx - w / 2 < s.x0 || cx + w / 2 > s.x1 || !clear(cx - w / 2, y - h, cx + w / 2, y, 0.05, o)) continue;
      take(cx - w / 2, y - h, cx + w / 2, y);
      quad(F, 'wall_damage', 'top', cx - w / 2, cx + w / 2, y - h, y - h, y, -0.014, rng.chance(0.5));
    }
    for (const y of s.courses) {
      for (let cx = s.x0 + rng.range(0.6, 7); cx < s.x1 - 0.8; cx += rng.range(4, 14)) {
        const k = rng.range(0.7, 1.5), w = 320 * PX * k, h = 224 * PX * k * 0.8;
        if (!rng.chance(0.55 * wear) || cx + w / 2 > s.x1 || cx - w / 2 < s.x0 || !clear(cx - w / 2, y - h, cx + w / 2, y)) continue;
        take(cx - w / 2, y - h, cx + w / 2, y);
        quad(F, 'wall_damage', 'top', cx - w / 2, cx + w / 2, y - h, y - h, y, -0.014, rng.chance(0.5));
      }
    }
    // ---- a few in the open wall
    const tries = Math.round(((s.x1 - s.x0) * s.top) / 34);
    for (let i = 0; i < tries; i++) {
      const k = rng.range(0.55, 1.35), w = 320 * PX * k, h = 224 * PX * k;
      const px = rng.range(s.x0 + 0.1, s.x1 - w - 0.1), py = rng.range(1.2, s.top - h - 0.6), flip = rng.chance(0.5);
      if (!rng.chance(0.4 * wear) || px < s.x0 || !clear(px, py, px + w, py + h, 0.3) || s.courses.some((y) => y > py - 0.2 && y < py + h)) continue;
      take(px, py, px + w, py + h);
      quad(F, 'wall_damage', 'patch', px, px + w, py, py, py + h, -0.014, flip);
    }
  }

  // ---- runs from the sills' ends, down to the head of what is below
  for (const o of s.sills) {
    if (!rng.chance(0.8)) continue;
    const w = (o.x1 - o.x0 + 0.1) / 0.76, cx = (o.x0 + o.x1) / 2, y = o.y0 - 0.085;
    const x0 = Math.max(s.x0, cx - w / 2), x1 = Math.min(s.x1, cx + w / 2);
    if (x1 - x0 < w * 0.98) continue;
    const h = Math.min(rng.range(0.7, 1.5), y - headBelow(s, x0, x1, y));
    if (h < 0.2) continue;
    quad(F, 'wall_stain', rng.chance(0.5) ? 'sillA' : 'sillB', x0, x1, y - h, y - h, y, -0.011, rng.chance(0.5));
  }
  // ---- and from the courses, piece by piece between the openings
  for (const y of s.courses) {
    const len = rng.range(0.6, 1.1), off = rng.range(0, 4);
    const xs = new Set<number>([s.x0, s.x1]);
    for (const o of s.openings) if (o.y1 < y && o.y1 > y - len) xs.add(Math.max(s.x0, o.x0)).add(Math.min(s.x1, o.x1));
    const cut = [...xs].sort((a, b) => a - b);
    for (let i = 0; i + 1 < cut.length; i++) {
      const a = cut[i], b = cut[i + 1];
      if (b - a < 0.05) continue;
      const h = Math.min(len, y - headBelow(s, a + 0.01, b - 0.01, y));
      if (h > 0.12) strip(F, a, b, y, h, len, off);
    }
  }
}

/** Where the plaster ends below: the ground in front, or the floor where a socle stands under it. */
function foot(g: LocalGround, s: WeatherSpec, x: number): number {
  const y = Math.min(g(x, -0.12), g(x, -0.35));
  return s.socle && y < -0.12 ? 0.05 : y;
}

/** The highest opening's head under `y` between x0 and x1 (−∞: none). */
function headBelow(s: WeatherSpec, x0: number, x1: number, y: number): number {
  let h = -Infinity;
  for (const o of s.openings) if (o.x0 < x1 && o.x1 > x0 && o.y1 < y) h = Math.max(h, o.y1);
  return h;
}

/** One cell on the wall from xa to xb; the bottom may slope (ya at xa, yb at xb). */
function quad(F: Draw, mat: 'wall_damage' | 'wall_stain', cell: Cell, xa: number, xb: number, ya: number, yb: number, top: number, z: number, flip: boolean) {
  const [cx, cy, cw, ch] = CELLS[cell];
  const pad = 1.5; // (the mips of a neighbour must not show at an open edge)
  let ua = (cx + pad) / ATLAS, ub = (cx + cw - pad) / ATLAS;
  if (flip) [ua, ub] = [ub, ua];
  emit(F, mat, xa, xb, ya, yb, top, z, ua, ub, 1 - (cy + ch - pad) / ATLAS, 1 - (cy + pad) / ATLAS);
}

/** A length of the `course` cell, `h` metres of the `len` it would reach down. */
function strip(F: Draw, xa: number, xb: number, y: number, h: number, len: number, off: number) {
  const [, cy, , ch] = CELLS.course;
  const u = (x: number) => (x + off) / (ATLAS * PX);
  const v0 = 1 - (cy + 1.5) / ATLAS;
  emit(F, 'wall_stain', xa, xb, y - h, y - h, y, -0.011, u(xa), u(xb), v0 - ((ch - 3) / ATLAS) * (h / len), v0);
}

/** Soot under a line that runs from ya (at xa) to yb: the runs of the `course` cell `len` metres down, stretched along `off` m of the sheet. */
export function sootRun(F: Draw, xa: number, xb: number, ya: number, yb: number, len: number, off: number, z = -0.012) {
  const [, cy, , ch] = CELLS.course;
  const u = (x: number) => (x + off) / (ATLAS * PX), v1 = 1 - (cy + 1.5) / ATLAS, v0 = v1 - (ch - 3) / ATLAS;
  F.tris('wall_stain', [xa, ya - len, z, xb, yb, z, xb, yb - len, z, xa, ya - len, z, xa, ya, z, xb, yb, z], { uvs: [u(xa), v0, u(xb), v1, u(xb), v0, u(xa), v0, u(xa), v1, u(xb), v1] });
}

function emit(F: Draw, mat: 'wall_damage' | 'wall_stain', xa: number, xb: number, ya: number, yb: number, top: number, z: number, ua: number, ub: number, v0: number, v1: number) {
  F.tris(mat, [xa, ya, z, xb, top, z, xb, yb, z, xa, ya, z, xa, top, z, xb, top, z], { uvs: [ua, v0, ub, v1, ub, v0, ua, v0, ua, v1, ub, v1] });
}
