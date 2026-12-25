/** Where two surfaces of the ground meet (docs/modules/city.md "Who owns the ground"): one owner a spot, a built edge between two pavings. */
import * as THREE from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import { MeshBuilder } from '../src/gfx/MeshBuilder';
import { buildPlaza, buildStreet, COURSE, inConv, makeConv, type StreetSpec } from '../src/arch/fabric/streets';
import type { Vec2 } from '../src/arch/fabric/types';
import { cityPavingAt, findJunctions, junctionPoly, nearestOnPolyline, openRoadPaving, pointAt, roadDrawn, streetWork } from '../src/world/city/roads';
import { planOpenGround } from '../src/world/city/commons';
import { addSlab, clearSlabs, slabAt, slabsIn, solidsIn } from '../src/world/city/slabs';
import { LIFT } from '../src/world/city/datum';
import { K } from '../src/world/city/raster';
import { builders as fountains } from '../src/world/landmarks/builders/colos-fountains';
import { gameFixture } from './city.fixture';
import { ctxFor } from './colos-ctx';

type Tri = { p: number[][]; c: number[]; up: number };
/** The triangles drawn in a material, with their middles and how far they face up. */
function drawn(b: MeshBuilder, mat: string): Tri[] {
  const out: Tri[] = [];
  b.build('t').traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !(m.name.endsWith(mat) || (m.material as THREE.Material).name === mat)) return;
    const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry, P = g.getAttribute('position');
    for (let i = 0; i < P.count; i += 3) {
      const p = [0, 1, 2].map((k) => [P.getX(i + k), P.getY(i + k), P.getZ(i + k)]);
      const n = new THREE.Vector3(...(p[1].map((v, k) => v - p[0][k]) as [number, number, number])).cross(new THREE.Vector3(...(p[2].map((v, k) => v - p[0][k]) as [number, number, number])));
      if (n.length() < 1e-9) continue;
      out.push({ p, c: [0, 1, 2].map((k) => (p[0][k] + p[1][k] + p[2][k]) / 3), up: n.normalize().y });
    }
  });
  return out;
}
const collides = (b: MeshBuilder, x: number, z: number) => b.colliders.some((c) => {
  if (c.kind !== 'trimesh') return false;
  const g = c.geometry as THREE.BufferGeometry, P = g.getAttribute('position'), I = g.index!;
  for (let i = 0; i < I.count; i += 3) {
    const t = [0, 1, 2].map((k): Vec2 => [P.getX(I.getX(i + k)), P.getZ(I.getX(i + k))]);
    const s = [0, 1, 2].map((k) => (t[(k + 1) % 3][0] - t[k][0]) * (z - t[k][1]) - (t[(k + 1) % 3][1] - t[k][1]) * (x - t[k][0]));
    if (s.every((v) => v > 0) || s.every((v) => v < 0)) return true;
  }
  return false;
});
const hill = (x: number, z: number) => 0.08 * x + 0.3 * Math.sin(z * 0.4);
const lane = (o: Partial<StreetSpec> = {}): StreetSpec => ({ points: [[0, 0], [0, 20]], kind: 'lane', roadWidth: 4, roadMaterial: 'paving_basalt', lift: 0.05, conform: {}, ...o });

describe('edges between two pavings', () => {
  afterEach(clearSlabs);

  it('lays a flat course along an open road, not a slope through the paving beside it', () => {
    const b = new MeshBuilder();
    buildStreet(b, lane({ apronMaterial: 'travertine' }), hill);
    const top = drawn(b, 'travertine').filter((t) => t.up > 0.5);
    expect(top.length).toBeGreaterThan(4);
    const over = top.flatMap((t) => t.p.map(([x, y, z]) => y - hill(x, z)));
    // (it follows the ground within the sheet's tolerance)
    expect(Math.max(...over) - Math.min(...over)).toBeLessThan(0.045);
    expect(Math.min(...over)).toBeGreaterThan(0.045);
    for (const t of top) for (const [x] of t.p) expect(Math.abs(x)).toBeLessThanOrEqual(2 + COURSE + 1e-3);
  });

  it('leads over the face of the course: no lip for a slow walker to stick at', () => {
    const b = new MeshBuilder();
    buildStreet(b, lane({ apronMaterial: 'travertine' }), hill);
    // The surface one walks on, from the paving outside to the carriageway, on both sides.
    const top = (x: number, z: number) => {
      let y = -Infinity;
      for (const c of b.colliders) {
        if (c.kind !== 'trimesh') continue;
        const P = (c.geometry as THREE.BufferGeometry).getAttribute('position'), I = c.geometry.index!;
        for (let i = 0; i < I.count; i += 3) {
          const [p, q, r] = [0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(P, I.getX(i + k)));
          const den = (q.z - r.z) * (p.x - r.x) + (r.x - q.x) * (p.z - r.z);
          if (Math.abs(den) < 1e-9) continue;
          const u = ((q.z - r.z) * (x - r.x) + (r.x - q.x) * (z - r.z)) / den, v = ((r.z - p.z) * (x - r.x) + (p.x - r.x) * (z - r.z)) / den;
          if (u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6) y = Math.max(y, u * p.y + v * q.y + (1 - u - v) * r.y);
        }
      }
      return y - hill(x, z);
    };
    for (const side of [-1, 1]) for (const z of [4.3, 11.1]) {
      let was = 0.06; // (the slabs of a square beside the road)
      for (let x = 2 + COURSE + 0.6; x > 1.8; x -= 0.02) {
        const y = Math.max(0.06, top(side * x, z));
        expect(Math.abs(y - was), `x ${(side * x).toFixed(2)} z ${z}`).toBeLessThan(0.012);
        was = y;
      }
    }
    // (and nobody sees it)
    for (const t of [...drawn(b, 'paving_basalt'), ...drawn(b, 'travertine')]) for (const [x] of t.p) expect(Math.abs(x)).toBeLessThanOrEqual(2 + COURSE + 1e-3);
  });

  it('opens the course where another carriageway comes in', () => {
    const way = makeConv([[1, 8], [9, 8], [9, 12], [1, 12]]);
    const b = new MeshBuilder();
    buildStreet(b, lane({ apronMaterial: 'travertine', conform: { mouths: () => [way] } }), hill);
    const inWay = (t: Tri) => t.up > 0.5 && t.c[0] > 2 && t.c[2] > 8.02 && t.c[2] < 11.98;
    expect(drawn(b, 'travertine').filter(inWay)).toHaveLength(0);
    expect(drawn(b, 'paving_basalt').filter(inWay).length).toBeGreaterThan(0);
    expect(drawn(b, 'travertine').some((t) => t.up > 0.5 && t.c[0] > 2 && t.c[2] < 8)).toBe(true);
  });

  it("does not draw a street's apron over a monument's slabs, but one still walks on it", () => {
    const slab = makeConv([[2.1, 5], [8, 5], [8, 15], [2.1, 15]]);
    const over = (o: StreetSpec['conform']) => {
      const b = new MeshBuilder();
      buildStreet(b, lane({ conform: o }), hill);
      return { b, n: drawn(b, 'paving_basalt').filter((t) => t.up > 0.3 && inConv(slab, t.c[0], t.c[2])).length };
    };
    expect(over({}).n).toBeGreaterThan(0);
    const { b, n } = over({ yield: () => [slab] });
    expect(n).toBe(0);
    expect(collides(b, 2.3, 10.03)).toBe(true);
    // The carriageway is the street's own: a slab takes none of it.
    const wide = makeConv([[-1, 5], [8, 5], [8, 15], [-1, 15]]);
    const c = new MeshBuilder();
    buildStreet(c, lane({ conform: { yield: () => [wide] } }), hill);
    expect(drawn(c, 'paving_basalt').some((t) => t.up > 0.5 && t.c[0] > 0 && t.c[0] < 2 && t.c[2] > 6 && t.c[2] < 14)).toBe(true);
  });

  it("lays a monument's paving on the ground between its corners too, and tells the city where it lies", () => {
    const bump = (x: number, z: number) => 0.4 * Math.exp(-((x - 5) ** 2 + (z - 5) ** 2) / 1.5);
    const poly: Vec2[] = [[0, 0], [10, 0], [10, 10], [0, 10]], hole: Vec2[] = [[1, 1], [3, 1], [3, 3], [1, 3]];
    const b = new MeshBuilder();
    b.paving = (pts, solid) => addSlab(pts as Vec2[], solid);
    buildPlaza(b, poly, bump, { cell: 5, lift: 0.07, exclude: [hole] });
    const top = drawn(b, 'paving_travertine').filter((t) => t.up > 0.3 && t.c[0] > 0 && t.c[0] < 10 && t.c[2] > 0 && t.c[2] < 10);
    for (const t of top) expect(t.c[1] - bump(t.c[0], t.c[2]), t.c.join()).toBeGreaterThan(0.02);
    expect(slabAt(5, 5)).toBe(true);
    expect(slabAt(9.9, 0.1)).toBe(true);
    expect(slabAt(2, 2)).toBe(false);
    expect(slabAt(10.2, 5)).toBe(false);
  });

  it('finds slabs and solids across the register’s cells, and forgets them', () => {
    addSlab([[-20, -20], [40, -20], [40, 3], [-20, 3]]);
    addSlab([[0, 0], [1, 0], [0, 1]], true);
    expect(slabsIn(-30, -30, 50, 50)).toHaveLength(1);
    expect(solidsIn(-30, -30, 50, 50)).toHaveLength(1);
    expect(slabsIn(-30, 4, 50, 50)).toHaveLength(0);
    clearSlabs();
    expect(slabAt(0, 0)).toBe(false);
    expect(solidsIn(-30, -30, 50, 50)).toHaveLength(0);
  });
});

describe('the roads of the plan', () => {
  const { plan, hm } = gameFixture();
  const H = (x: number, z: number) => hm.heightAt(x, z);

  it('leave no notch between a crossing and the sidewalks of its legs', () => {
    streetWork(plan, H, { minX: -450, maxX: 450, minZ: -350, maxZ: 650 });
    const bad: string[] = [];
    let legs = 0;
    for (const j of findJunctions(plan.roads)) {
      if (j.p[0] < -430 || j.p[0] > 430 || j.p[1] < -330 || j.p[1] > 630) continue; // the city that is played
      const poly = makeConv(junctionPoly(plan, j));
      for (const ri of j.roads) {
        const road = plan.roads[ri];
        if (road.style !== 'paved') continue;
        const c = nearestOnPolyline(j.p, road.points);
        if (c.d > j.r + 2) continue;
        for (const side of [-1, 1]) {
          const from = pointAt(road.points, c.s + side * (j.r + 0.3)), to = pointAt(road.points, c.s + side * (j.r - 0.35));
          const run = Math.hypot(from[0] - to[0], from[1] - to[1]);
          if (run < 0.6 || !inConv(poly, to[0], to[1])) continue;
          const n: Vec2 = [-(from[1] - to[1]) / run, (from[0] - to[0]) / run];
          for (const e of [-1, 1]) {
            const o = e * (road.half - 0.35);
            // The leg is drawn with its sidewalk (that wide) where it begins: so wide is the crossing there.
            if (!cityPavingAt(from[0] + n[0] * o, from[1] + n[1] * o).some((h) => h.rank === 7)) continue;
            legs++;
            if (!cityPavingAt(to[0] + n[0] * o, to[1] + n[1] * o).length) bad.push(`${j.id} ${road.id}`);
          }
        }
      }
    }
    expect(legs).toBeGreaterThan(20);
    expect(bad).toEqual([]);
  });

  it('do not change their edges for a few metres and back', () => {
    const slivers: string[] = [];
    let mended = 0;
    for (const road of plan.roads) {
      const { smp, ctx, as, cuts } = roadDrawn(plan, road);
      mended += as.filter((c, i) => c !== ctx[i]).length;
      for (let i = 1, j = 1; i < smp.length; i = j) {
        while (j < smp.length && as[j] === as[i]) j++;
        if (j >= smp.length || as[i - 1] !== as[j] || as[i] === 'skip' || as[j] === 'skip') continue;
        // (A crossing in it or beside it parts the run: what lies on its other side is another stretch.)
        if (cuts.some(([a, b]) => b > smp[i - 1].s && a < smp[j].s + 2)) continue;
        if (smp[j].s - smp[i].s < 8.9) slivers.push(`${road.id} ${smp[i].s.toFixed(1)} ${as[i]} in ${as[j]}`);
      }
    }
    expect(mended).toBeGreaterThan(0);
    expect(slivers).toEqual([]);
  });

  it("go on past a monument's corner: the rise beside the Temple of Concord has no hole", () => {
    const road = plan.roads.find((r) => r.id === 'clivus-argentarius')!;
    const b = new MeshBuilder();
    const w = streetWork(plan, H, { minX: -15, maxX: 20, minZ: -60, maxZ: -15 });
    for (const c of w.cells.values()) for (const item of c.items) item(b);
    const stones = drawn(b, 'paving_basalt').filter((t) => t.up > 0.5);
    for (let s = 4; s < 28; s += 0.5) {
      const [x, z] = pointAt(road.points, s);
      // (level with the carriageway: the ends of two pieces sloping down to the bare ground between them are the hole)
      const over = stones.filter((t) => { const d = [0, 1, 2].map((k) => (t.p[(k + 1) % 3][0] - t.p[k][0]) * (z - t.p[k][2]) - (t.p[(k + 1) % 3][2] - t.p[k][2]) * (x - t.p[k][0])); return d.every((v) => v >= 0) || d.every((v) => v <= 0); });
      expect(Math.max(...over.map((t) => t.c[1] - H(t.c[0], t.c[2]))), `s ${s}`).toBeGreaterThan(LIFT.road - 0.03);
    }
  });

  it('are paved up to beside an open road, and only within its own corridor', () => {
    const had = [plan.forecourts, plan.commons] as const;
    planOpenGround(plan);
    const g = plan.grid, was = plan.forecourts!.paved, now = openRoadPaving(plan);
    let more = 0;
    for (let i = 0; i < was.length; i++) {
      if (was[i]) expect(now[i]).toBe(was[i]);
      else if (now[i]) { more++; expect(g.cls[i]).toBe(K.ROAD); }
    }
    expect(more).toBeGreaterThan(20);
    [plan.forecourts, plan.commons] = had;
  });
});

describe('the Meta Sudans', () => {
  it('has a wall where the hill stands over its rim, and none on level ground', () => {
    const build = (ground: (x: number, z: number) => number) => {
      const laid: { pts: Vec2[]; solid?: boolean }[] = [];
      const ctx = { ...ctxFor('meta-sudans'), groundAt: ground, paving: (pts: Vec2[], solid?: boolean) => void laid.push({ pts, solid }) };
      const r = fountains.find((f) => f.handles.includes('meta-sudans'))!.build(ctx as never);
      return { boxes: r.colliders.filter((c) => c.kind === 'box').length, solid: laid.filter((l) => l.solid).length };
    };
    const flat = build(() => 0), bank = build((x) => (x < -3 ? 1.2 : 0));
    expect(flat.solid).toBe(0);
    expect(bank.solid).toBe(1);
    expect(bank.boxes).toBeGreaterThan(flat.boxes + 6);
  });
});
