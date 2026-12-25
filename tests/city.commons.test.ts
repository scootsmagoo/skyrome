/** The open ground between the blocks has a use (commons.ts), and minor streets run on into the street they meet (roads.ts streetJoins). */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { gameFixture } from './city.fixture';
import { MIN_AREA, planOpenGround, plotPoint, type Plot, type Use } from '../src/world/city/commons';
import { drawPlot, drawRock, drawTerrace } from '../src/world/city/commonsDraw';
import { Draw } from '../src/arch/fabric/draw';
import { compoundWall } from '../src/arch/fabric/enclosure';
import { storyPlaces } from '../src/world/rome/buildRome';
import { PAVE_MAX_GRADE } from '../src/world/city/forecourts';
import { MeshBuilder } from '../src/gfx/MeshBuilder';
import { cityPavedAt, streetJoins, streetWork } from '../src/world/city/roads';
import { landmarkPaved } from '../src/world/city/landmarkPaving';
import { K } from '../src/world/city/raster';
import { BIBLE_SPOTS, CONTRACT_SPOTS, FEATURE_LOCATIONS, LANDMARK_LOCATIONS, OPENING_SPOTS } from '../src/content/places';
import { CONTAINERS, routePoint } from '../src/content/containers';

const { hm, plan } = gameFixture();
const H = (x: number, z: number) => hm.heightAt(x, z);
const com = planOpenGround(plan, storyPlaces()); // (as buildCity does it)
const g = plan.grid;

/** How far (x, z) is outside a plot, m (0 = on it). */
function outside(p: Plot, x: number, z: number) {
  const s = Math.sin(p.rot), c = Math.cos(p.rot), dx = x - p.x, dz = z - p.z;
  const a = c * dx - s * dz, b = s * dx + c * dz;
  return Math.hypot(Math.max(0, Math.abs(a) - p.w / 2), Math.max(0, -b, b - p.d));
}

describe('open ground', () => {
  it('leaves next to no stretch over 150 m² without a use', () => {
    const idle = com.grounds.filter((o) => Math.hypot(o.x - 26, o.z) > 125 && !o.plots && !o.slope);
    expect(com.grounds.length).toBeGreaterThan(60);
    expect(com.grounds.every((o) => o.area >= MIN_AREA || (o.area >= 24 && o.steep >= 0.7))).toBe(true); // (a small bank is dressed too)
    expect(idle.map((o) => [Math.round(o.x), Math.round(o.z), Math.round(o.area)]).filter((o) => o[2] > 400)).toEqual([]);
    expect(idle.length).toBeLessThanOrEqual(6);
  });

  it('keeps plots, terraces and rocks on the open ground, off streets, houses and the story\'s squares', () => {
    const at = (x: number, z: number) => g.index(x, z);
    // (A bank too steep to pave is dressed whoever's it is: a story square's back, a monument's side.)
    const bank = (i: number) => Math.hypot(plan.hy[i + 1] - plan.hy[i - 1], plan.hy[i + g.nx] - plan.hy[i - g.nx]) / (2 * g.cell) > PAVE_MAX_GRADE;
    const ok = (x: number, z: number) => { const i = at(x, z); return i >= 0 && !plan.forecourts!.paved[i] && (bank(i) || ((g.cls[i] === K.SCRAP || g.cls[i] === K.STEEP) && !plan.kept!.has(i))) && !landmarkPaved(x, z); };
    for (const p of com.plots) for (let a = -p.w / 2; a <= p.w / 2; a += 1) for (let b = 0; b <= p.d; b += 1) {
      const [x, z] = plotPoint(p, a, b);
      expect(ok(x, z), `${p.use} ${x},${z}`).toBe(true);
    }
    for (const t of com.terraces) for (const [x, z] of t.line) expect(ok(x, z)).toBe(true);
    for (const r of com.rocks) expect(ok(r.x, r.z)).toBe(true);
    for (const f of com.fences) for (const [x, z] of f.line) expect(ok(x, z)).toBe(true);
  });

  it('does not repeat a use close by while another fits', () => {
    const uses = new Map<Use, number>();
    for (const p of com.plots) uses.set(p.use, (uses.get(p.use) ?? 0) + 1);
    // (most of the trades stand on the paving now: city.bare.test.ts)
    expect(Math.max(...uses.values())).toBeLessThanOrEqual(2);
    const twins = com.plots.filter((p, i) => com.plots.some((q, k) => k < i && q.use === p.use && Math.hypot(p.x - q.x, p.z - q.z) < 60));
    expect(twins.length).toBe(0);
  });

  it('stands clear of every place, person\'s door and container', () => {
    const places = new Map([...FEATURE_LOCATIONS, ...LANDMARK_LOCATIONS, ...CONTRACT_SPOTS, ...OPENING_SPOTS, ...BIBLE_SPOTS].map((p) => [p.id, [p.position.x, p.position.z]]));
    const boxes = CONTAINERS.flatMap((c) => {
      const o = typeof c.at === 'string' ? places.get(c.at) : routePoint(c.at);
      return o ? [[c.id, o[0] + (c.dx ?? 0), o[1] + (c.dz ?? 0)] as const] : [];
    });
    expect(boxes.length).toBeGreaterThan(20);
    const spots = [...[...places].map(([id, p]) => [id, p[0], p[1]] as const), ...boxes];
    const hit = spots.filter(([, x, z]) => com.plots.some((p) => outside(p, x, z) < 1) || com.rocks.some((r) => Math.hypot(r.x - x, r.z - z) < r.size + 1) || com.terraces.some((t) => t.line.some((q) => Math.hypot(q[0] - x, q[1] - z) < 1.5)));
    expect(hit).toEqual([]);
  });

  it('draws every one of them in the ground it stands on, within a few thousand triangles', () => {
    for (const [name, draw, max] of [
      ...com.plots.map((p) => [p.use, (b: MeshBuilder) => drawPlot(b, p, H), 5000] as const),
      ...com.terraces.slice(0, 20).map((t) => ['terrace', (b: MeshBuilder) => drawTerrace(b, t, H), 2500] as const),
      ...com.rocks.slice(0, 20).map((r) => ['rock', (b: MeshBuilder) => drawRock(b, r, H), 200] as const),
    ]) {
      const b = new MeshBuilder();
      draw(b);
      let tris = 0;
      const box = new THREE.Box3();
      b.build(name).traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        const geo = o.geometry as THREE.BufferGeometry;
        tris += (geo.index ? geo.index.count : geo.attributes.position.count) / 3;
        geo.computeBoundingBox();
        box.union(geo.boundingBox!);
      });
      expect(tris, name).toBeGreaterThan(4);
      expect(tris, name).toBeLessThan(max);
      expect([box.min.x, box.min.y, box.max.y].every(Number.isFinite), name).toBe(true);
    }
  });
});

describe('street mouths', () => {
  const joins = streetJoins(plan);

  it('pave every minor street through to the one it meets, with the kerb let down', () => {
    streetWork(plan, H, [{ minX: -1e4, minZ: -1e4, maxX: 1e4, maxZ: 1e4 }], 128);
    let n = 0;
    const bare: string[] = [];
    for (const [i, j] of joins.of) {
      if (j.pre <= 0) continue;
      const a = j.points[0], b = j.points[1];
      for (let k = 0; k <= 6; k++) { n++; const x = a[0] + ((b[0] - a[0]) * k) / 6, z = a[1] + ((b[1] - a[1]) * k) / 6; if (!cityPavedAt(x, z)) bare.push(`${i}: ${x.toFixed(1)},${z.toFixed(1)}`); }
    }
    expect(n).toBeGreaterThan(1000);
    expect(bare).toEqual([]);
    expect([...joins.dips.values()].flat().length).toBeGreaterThan(300);
  });

  it('lay the street that is run into before the one that runs into it, and each once', () => {
    expect(joins.order.length).toBe(plan.streets.length);
    expect(new Set(joins.order.map((s) => s.index)).size).toBe(plan.streets.length);
  });
});

describe('steep vici', () => {
  it('have flights of steps on open ground, ends on the pieces they join, none steeper than a stair', () => {
    const flights = plan.streets.filter((s) => s.steps.length && s.steps.every(Boolean));
    expect(flights.length).toBeGreaterThan(45);
    for (const f of flights.slice(-(plan.stats.streetFlights as number))) {
      for (let i = 0; i + 1 < f.points.length; i++) {
        const [a, b] = [f.points[i], f.points[i + 1]];
        expect(Math.abs(H(b[0], b[1]) - H(a[0], a[1])) / Math.hypot(b[0] - a[0], b[1] - a[1])).toBeLessThan(0.66);
      }
    }
  });
});

describe('garden walls', () => {
  /** What a straight wall along +x is made of besides the wall itself, near and far. */
  const wall = (len: number, seed: number, detail: boolean) => {
    const b = new MeshBuilder();
    compoundWall(new Draw(b), { a: [0, 0], b: [len, 0], gate: false, seed, run: seed }, () => 0, 0.5, detail);
    let tris = 0, street = 0, court = 0;
    b.build('w').traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const p = o.geometry.getAttribute('position');
      tris += (o.geometry.index?.count ?? p.count) / 3;
      for (let i = 0; i < p.count; i++) if (p.getY(i) < 1.8) { street = Math.max(street, -p.getZ(i)); court = Math.max(court, p.getZ(i)); }
    });
    return { tris, street, court };
  };
  it('have doors, notices, creepers or buttresses on a long street side near by, and only there', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const near = wall(40, seed, true), far = wall(40, seed, false);
      expect(near.tris).toBeGreaterThan(far.tris + 60);
      expect(Math.max(near.street, near.court) - Math.min(near.street, near.court)).toBeGreaterThan(0.05);
      expect(Math.max(near.street, near.court)).toBeLessThan(0.7);
    }
  });
});
