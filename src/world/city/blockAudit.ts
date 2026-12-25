/**
 * Does the city look built, not scattered? A pure audit of the block layouts against the streets
 * they stand on (tests/city.blocks.test.ts holds it to thresholds; `scripts/audit/blocks.mjs`
 * prints it by quarter):
 *
 *   - frontage: walking every street, what stands on either hand: a house, a wall that closes the
 *     block, or the open yard behind;
 *   - walls that end in the air (an end against no house, wall, gate or monument);
 *   - houses that do not stand along their street;
 *   - houses that stand in one another or in a monument.
 *
 * It reads the plan's streets and the footprints only, not how the planner came by them.
 */
import { distToSegment } from '../../arch/fabric/polygon';
import { convexOverlap, lotPoly, pointInLot, quadMeets, type Footprint } from '../../arch/fabric/quad';
import type { Polygon, Vec2 } from '../../arch/fabric/types';
import type { BlockLayout } from './massing';
import type { CityPlan, PlanBlock } from './plan';
import { atRamp } from './ramps';
import { K } from './raster';

export interface BlockIn {
  blk: PlanBlock;
  layout: BlockLayout | null;
}

export interface QuarterFront {
  /** Metres of street side with a block behind it. */
  metres: number;
  house: number;
  wall: number;
  open: number;
}

export interface BlockAudit {
  quarters: Record<string, QuarterFront>;
  all: QuarterFront;
  /** The sides of garden blocks: walled, or open to the street. */
  gardens: QuarterFront;
  /** Openings wider than 3 m through which the street sees a yard. */
  openings: { x: number; z: number; w: number; block: string }[];
  walls: number;
  looseEnds: { x: number; z: number; block: string }[];
  /** Front lots with a street before them, and those no face of which runs along it (within 8°). */
  fronts: number;
  askew: { id: string; deg: number }[];
  overlaps: [string, string][];
  inLandmarks: { lot: string; landmark: string }[];
  buildings: number;
}

const STEP = 2;

export function auditBlocks(plan: CityPlan, blocks: readonly BlockIn[], inArea: (x: number, z: number) => boolean = () => true): BlockAudit {
  const zero = (): QuarterFront => ({ metres: 0, house: 0, wall: 0, open: 0 });
  const out: BlockAudit = { quarters: {}, all: zero(), gardens: zero(), openings: [], walls: 0, looseEnds: [], fronts: 0, askew: [], overlaps: [], inLandmarks: [], buildings: 0 };
  const g = plan.grid;
  const byIndex = new Map(blocks.map((b) => [b.blk.index, b]));
  const solids = (b: BlockIn): Footprint[] => (b.layout ? [...b.layout.lots, ...b.layout.back] : []);

  // ---- what stands along the streets
  const lines = [
    ...plan.streets.map((s) => ({ points: s.points, half: s.width / 2 })),
    ...plan.roads.filter((r) => r.style !== 'path' && r.style !== 'stairs').map((r) => ({ points: r.points, half: r.half })),
  ];
  // (at a crossing the other street, not a block, lies beside this one)
  const crossing = (p: Vec2) => { const c = g.at(p[0], p[1]); return c === K.STREET || c === K.ROAD; };
  for (const ln of lines) {
    for (const side of [1, -1]) {
      let run = 0, runAt: Vec2 = [0, 0], runBlock = '';
      const flush = () => {
        if (run >= 3) out.openings.push({ x: Math.round(runAt[0]), z: Math.round(runAt[1]), w: run, block: runBlock });
        run = 0;
      };
      for (let i = 0; i + 1 < ln.points.length; i++) {
        const a = ln.points[i], b = ln.points[i + 1];
        const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (L < 0.5) continue;
        const ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L, nx = -uz * side, nz = ux * side;
        for (let s = STEP / 2; s < L; s += STEP) {
          const at = (d: number): Vec2 => [a[0] + ux * s + nx * d, a[1] + uz * s + nz * d];
          const p = at(ln.half + 3.2);
          const c = g.index(p[0], p[1]);
          const own = c >= 0 ? g.owner[c] - 2_000_000 : -1;
          const block = c >= 0 && (g.cls[c] === K.FREE || g.cls[c] === K.GARDEN) && own >= 0 ? byIndex.get(own) : undefined;
          if (!block || !inArea(p[0], p[1]) || crossing(at(ln.half + 1.7))) { flush(); continue; }
          let hit: 'house' | 'wall' | 'open' = 'open';
          const sol = solids(block).filter((f) => pointNear(p, f));
          for (let d = ln.half; d < ln.half + 4.6 && hit === 'open'; d += 0.35) {
            const q = at(d);
            if (sol.some((f) => pointInLot(q, f))) hit = 'house';
            else if (block.layout?.walls.some((w) => distToSegment(q, w.a, w.b) < 0.42)) hit = 'wall';
          }
          const key = block.blk.quarter ?? (block.blk.corridor ? 'golden-path' : block.blk.region);
          const rows = block.blk.kind === 'garden' ? [out.gardens] : [out.all, (out.quarters[key] ??= zero())];
          for (const r of rows) { r.metres += STEP; r[hit] += STEP; }
          if (hit === 'open' && block.blk.kind === 'built') {
            if (!run) runAt = p;
            run += STEP;
            runBlock = block.blk.id;
          } else flush();
        }
      }
      flush();
    }
  }

  // ---- the houses and walls themselves
  for (const b of blocks) {
    if (!b.layout || !inArea(b.blk.centroid[0], b.blk.centroid[1])) continue;
    const sol = solids(b);
    out.buildings += sol.length;
    for (const w of b.layout.walls) {
      out.walls++;
      for (const e of [w.a, w.b]) {
        const held = sol.some((f) => pointInLot(e, f, 0.5)) || b.layout.walls.some((o) => o !== w && distToSegment(e, o.a, o.b) < 0.6)
          || [K.LANDMARK, K.WALL].includes(g.at(e[0], e[1]) as never) || plan.landmarkPolys.some((l) => near(e, l.poly, 1)) || atRamp(e[0], e[1]);
        if (!held) out.looseEnds.push({ x: +e[0].toFixed(1), z: +e[1].toFixed(1), block: b.blk.id });
      }
    }
    for (const l of b.layout.lots) {
      // Along its street: one of the faces that look at the street before the door runs with it (a corner house may show it its side).
      const q = lotPoly(l);
      const mid = (k: number): Vec2 => [(q[k][0] + q[(k + 1) % 4][0]) / 2, (q[k][1] + q[(k + 1) % 4][1]) / 2];
      const seg = streetAt(plan, mid(0));
      if (!seg) continue;
      out.fronts++;
      let deg = 90;
      for (const k of [0, 1, 3]) {
        if (k && distToSegment(mid(k), seg.a, seg.b) - seg.half > 3.5) continue;
        const r = q[(k + 1) % 4], L = Math.hypot(r[0] - q[k][0], r[1] - q[k][1]) || 1, M = Math.hypot(seg.b[0] - seg.a[0], seg.b[1] - seg.a[1]) || 1;
        const cos = Math.abs((r[0] - q[k][0]) * (seg.b[0] - seg.a[0]) + (r[1] - q[k][1]) * (seg.b[1] - seg.a[1])) / L / M;
        deg = Math.min(deg, (Math.acos(Math.min(1, cos)) * 180) / Math.PI);
      }
      if (deg > 8) out.askew.push({ id: l.id, deg: Math.round(deg) });
    }
    const polys = sol.map((f) => lotPoly(f) as Polygon);
    const ids = [...b.layout.lots, ...b.layout.back].map((l) => l.id);
    for (let i = 0; i < polys.length; i++) {
      for (let j = i + 1; j < polys.length; j++) if (convexOverlap(polys[i], polys[j], 0.12)) out.overlaps.push([ids[i], ids[j]]);
      for (const l of plan.landmarkPolys) if (quadMeets(polys[i], l.poly as Polygon)) out.inLandmarks.push({ lot: ids[i], landmark: l.id });
    }
  }
  return out;
}

function pointNear(p: Vec2, f: Footprint): boolean {
  return Math.hypot(p[0] - f.obb.c[0], p[1] - f.obb.c[1]) < f.obb.hu + f.obb.hv + 12;
}

function near(p: Vec2, poly: readonly (readonly number[])[], r: number): boolean {
  for (let i = 0; i < poly.length; i++) if (distToSegment(p, poly[i] as Vec2, poly[(i + 1) % poly.length] as Vec2) < r) return true;
  return false;
}

/** The street in front of a house (its axis within 3.5 m of the carriageway's edge), or null when none is there. */
function streetAt(plan: CityPlan, p: Vec2): { a: Vec2; b: Vec2; half: number } | null {
  let best: { a: Vec2; b: Vec2; half: number } | null = null, bd = 3.5;
  const take = (pts: readonly (readonly number[])[], half: number) => {
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i] as Vec2, b = pts[i + 1] as Vec2;
      if (Math.min(a[0], b[0]) - half - 4 > p[0] || Math.max(a[0], b[0]) + half + 4 < p[0] || Math.min(a[1], b[1]) - half - 4 > p[1] || Math.max(a[1], b[1]) + half + 4 < p[1]) continue;
      if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 1) continue;
      const d = distToSegment(p, a, b) - half;
      if (d < bd) { bd = d; best = { a, b, half }; }
    }
  };
  for (const s of plan.streets) take(s.points, s.width / 2);
  for (const r of plan.roads) take(r.points, r.half);
  return best;
}
