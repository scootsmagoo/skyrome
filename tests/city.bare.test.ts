/** Nobody looks across a plain of bare earth inside the walls (forecourts.ts, forecourtPieces.ts, commons.ts, bareGround.ts). */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { gameFixture } from './city.fixture';
import { commonsDiscs, planOpenGround } from '../src/world/city/commons';
import { PAVE_MAX_GRADE } from '../src/world/city/forecourts';
import { houseFronts, OFF_WAY, PIECE_R, planPieces, plotDiscs } from '../src/world/city/forecourtPieces';
import { drawPiece, pieceTrees } from '../src/world/city/forecourtsDraw';
import { layoutBlock } from '../src/world/city/massing';
import { lifeWork } from '../src/world/city/life';
import { buildStreetGraph, rasterProbe } from '../src/world/city/network';
import { K } from '../src/world/city/raster';
import { cityPavedAt, streetWork } from '../src/world/city/roads';
import { MeshBuilder } from '../src/gfx/MeshBuilder';
import { storyPlaces } from '../src/world/rome/buildRome';

const { hm, plan } = gameFixture();
const H = (x: number, z: number) => hm.heightAt(x, z);
const places = storyPlaces();
planOpenGround(plan, places);
const g = plan.grid, P = plan.forecourts!.paved;
const X = (i: number) => g.x0 + ((i % g.nx) + 0.5) * g.cell, Z = (i: number) => g.z0 + (Math.floor(i / g.nx) + 0.5) * g.cell;
const lots = plan.blocks.filter((b) => b.kind === 'built' || b.walled).flatMap((b) => layoutBlock(b, H).lots);
const life = lifeWork(plan, H, () => true, () => {});
const { pieces, plots } = planPieces(plan, { clear: places, busy: life.placed, fronts: houseFronts(lots) });
const WAY = new Set<number>([K.ROAD, K.STREET, K.PIAZZA]);

describe('the ground between the streets and the walls', () => {
  it('is paved: next to none of it lies bare and level along a street in town', () => {
    let bare = 0, all = 0;
    for (let i = 2 * g.nx; i < P.length - 2 * g.nx; i++) {
      if (g.cls[i] !== K.MARGIN && g.cls[i] !== K.SCRAP) continue;
      if (![1, -1, g.nx, -g.nx].some((k) => WAY.has(g.cls[i + k])) || !plan.inDetail(X(i), Z(i))) continue;
      if (Math.hypot(plan.hy[i + 1] - plan.hy[i - 1], plan.hy[i + g.nx] - plan.hy[i - g.nx]) / (2 * g.cell) > PAVE_MAX_GRADE) continue;
      all++;
      if (!P[i] && !plan.commons!.worn.has(i)) bare++;
    }
    expect(all).toBeGreaterThan(3000);
    expect(bare / all).toBeLessThan(0.12);
  });

  it('leaves streets, houses, gardens and the river as they were', () => {
    for (let i = 0; i < P.length; i++) if (P[i] && !(g.cls[i] === K.ROAD && ['path', 'dirt'].includes(plan.roads[g.owner[i] - 1_000_000].style))) expect([K.MARGIN, K.SCRAP, K.AQUEDUCT, K.STEEP, K.STREET, K.PIAZZA, K.FREE]).toContain(g.cls[i]);
    // (a street it runs over is an alley of trodden earth, or has steps up the middle of it; it is under a house only beside such steps)
    const flights = plan.streets.flatMap((s) => s.points.filter((_, k) => s.steps[k] || s.steps[k - 1]));
    for (let i = 0; i < P.length; i++) if (P[i] && (g.cls[i] === K.FREE || (g.cls[i] === K.STREET && plan.streets[g.owner[i]]?.kind !== 'alley'))) expect(flights.some((p) => Math.hypot(p[0] - X(i), p[1] - Z(i)) < 25)).toBe(true);
  });

  it('is laid by street cells, up to the walls and no more than a hand over the ground', () => {
    const work = streetWork(plan, H, [{ minX: -1e4, minZ: -1e4, maxX: 1e4, maxZ: 1e4 }], 128);
    expect(cityPavedAt(0, 0) !== undefined).toBe(true);
    const cell = work.cells.get(`${Math.floor(300 / 128)},${Math.floor(560 / 128)}`)!;
    const b = new MeshBuilder();
    for (const it of cell.items) it(b);
    const box = new THREE.Box3(), at = new THREE.Vector3();
    let above = 0, n = 0;
    b.build('cell').traverse((o) => {
      if (!(o instanceof THREE.Mesh) || !/cobbles|paving_basalt/.test(o.name)) return;
      const p = o.geometry.getAttribute('position');
      for (let i = 0; i < p.count; i++) {
        at.fromBufferAttribute(p, i);
        const c = g.index(at.x, at.z);
        if (c < 0 || !P[c]) continue;
        n++;
        box.expandByPoint(at);
        above = Math.max(above, at.y - H(at.x, at.z));
      }
    });
    expect(n).toBeGreaterThan(200);
    expect(above).toBeLessThan(0.35);
  });
});

describe('what stands on it', () => {
  it('keeps off the streets, the story\'s places and the house fronts', () => {
    expect(pieces.length).toBeGreaterThan(700);
    for (const p of pieces) {
      const i = g.index(p.x, p.z), r = PIECE_R[p.kind];
      expect(P[i] || g.cls[i] === K.LANDMARK || g.cls[i] === K.FREE, `${p.kind} ${p.x},${p.z}`).toBeTruthy();
      if (!r) continue;
      for (const [x, z] of places) expect(Math.hypot(x - p.x, z - p.z), `${p.kind} at ${x},${z}`).toBeGreaterThan(3);
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) expect(WAY.has(g.at(p.x + a * (OFF_WAY - 1.1), p.z + b * (OFF_WAY - 1.1))) && !P[g.index(p.x + a * (OFF_WAY - 1.1), p.z + b * (OFF_WAY - 1.1))], `${p.kind} ${p.x},${p.z}`).toBe(false);
    }
  });

  it('has people at work before the blind walls, the same trade not twice in one place', () => {
    expect(plots.length).toBeGreaterThan(25);
    expect(new Set(plots.map((p) => p.use)).size).toBeGreaterThanOrEqual(7);
    for (const p of plots) {
      for (const q of plotDiscs(p)) { expect(P[g.index(q.x, q.z)], p.use).toBeGreaterThan(0); for (const [x, z] of places) expect(Math.hypot(x - q.x, z - q.z)).toBeGreaterThan(2.5); }
      expect(plots.some((q) => q !== p && q.use === p.use && Math.hypot(q.x - p.x, q.z - p.z) < 60)).toBe(false);
    }
  });

  it('walls nobody in: every place of the story still has its way to the street', () => {
    const discs = [...pieces.filter((p) => PIECE_R[p.kind] > 0).map((p) => ({ x: p.x, z: p.z, r: PIECE_R[p.kind] })), ...plots.flatMap(plotDiscs)];
    const before = rasterProbe(plan), after = rasterProbe(plan, discs);
    const shut: string[] = [];
    for (const [x, z] of places) {
      const i = g.index(x, z);
      if (i < 0 || !P[i]) continue;
      let best = -1, bd = 24;
      for (let b = -12; b <= 12; b++) for (let a = -12; a <= 12; a++) { const k = i + b * g.nx + a, d = Math.hypot(a, b) * g.cell; if (d < bd && WAY.has(g.cls[k])) { bd = d; best = k; } }
      if (best < 0) continue;
      const q: [number, number] = [X(best), Z(best)];
      if (before.clear([x, z], q) && !after.clear([x, z], q)) shut.push(`${x.toFixed(1)},${z.toFixed(1)}`);
    }
    expect(shut).toEqual([]);
  });

  it('is drawn within a few hundred triangles each, on its ground', () => {
    const most: Record<string, number> = {};
    for (const p of pieces.filter((_, k) => k % 7 === 0)) {
      const b = new MeshBuilder();
      drawPiece(b, p, H);
      let tris = 0;
      const box = new THREE.Box3();
      b.build(p.kind).traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        tris += (o.geometry.index?.count ?? o.geometry.getAttribute('position').count) / 3;
        o.geometry.computeBoundingBox();
        box.union(o.geometry.boundingBox!);
      });
      if (!tris) continue; // (left out: it would straddle a step)
      most[p.kind] = Math.max(most[p.kind] ?? 0, tris);
      expect(box.min.y, p.kind).toBeLessThan(H(p.x, p.z) + 0.1);
      expect(box.max.y, p.kind).toBeLessThan(H(p.x, p.z) + 6);
    }
    for (const [k, n] of Object.entries(most)) expect(n, k).toBeLessThan(4200);
    expect(pieceTrees(pieces).length).toBeGreaterThan(100);
  });

  it('the way from the street to every place of the story is open, and the walks go round what stands on the open ground', () => {
    const walls = commonsDiscs(plan.commons!);
    // (the bank before the camp on the Caelian had a wall at its foot, 40 m long: the way to the guard ran into it)
    for (const [px, pz] of places) {
      let best = 26, s: [number, number] | null = null;
      for (let z = pz - 26; z <= pz + 26; z += 2) for (let x = px - 26; x <= px + 26; x += 2) if ((g.at(x, z) === K.ROAD || g.at(x, z) === K.STREET) && Math.hypot(x - px, z - pz) < best) { best = Math.hypot(x - px, z - pz); s = [x, z]; }
      if (!s) continue;
      for (let t = 0; t <= 1; t += 0.05) { const x = px + (s[0] - px) * t, z = pz + (s[1] - pz) * t; expect(walls.some((w) => Math.hypot(w.x - x, w.z - z) < 0.8), `${px},${pz}`).toBe(false); }
    }
    const work = streetWork(plan, H, [{ minX: -1e4, minZ: -1e4, maxX: 1e4, maxZ: 1e4 }], 128), inArea = (x: number, z: number) => plan.inDetail(x, z);
    const reach = (obstacles: { x: number; z: number; r: number }[]) => { const G = buildStreetGraph(plan, work, null, inArea, { obstacles }), c = G.components(); return { share: c[0].length / G.nodes.length, G, main: new Set(c[0]) }; };
    const without = reach([]), round = reach([...walls, ...[...plan.commons!.plots, ...plots].flatMap(plotDiscs)]);
    expect(round.share).toBeGreaterThan(without.share - 0.004);
  });
});
