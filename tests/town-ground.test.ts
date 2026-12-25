/** The town stands on trodden earth painted by the terrain, not on grass or on hard-edged sheets of dirt. */
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { MeshBuilder } from '../src/gfx/MeshBuilder';
import { L, smoothstep, splatWeights, type SplatInput } from '../src/world/terrain/splat';
import { markTownGrid } from '../src/world/terrain/terrainData';
import { K } from '../src/world/city/raster';
import { countryVerge, findJunctions, junctionPoly, nearestOnPolyline, streetWork, GREEN_FALL, townGround, VERGE_FALL } from '../src/world/city/roads';
import { BatchPool } from '../src/world/city/batches';
import { getMaterial } from '../src/gfx/materials';
import { cityFixture } from './city.fixture';

const at = (x: number, z: number, urban: number): SplatInput => ({ x, z, ny: 1, nz: 0, hw: 12, roadSd: 50, padSd: 50, padKind: 0, urban, lush: 0 });
const mean = (urban: number, f: (w: Float32Array) => number) => {
  let s = 0, n = 0;
  for (let z = 0; z < 200; z += 3.7) for (let x = 0; x < 200; x += 3.7) { s += f(splatWeights(at(x, z, urban))); n++; }
  return s / n;
};

describe('town ground', () => {
  const { plan, hm } = cityFixture();

  it('is earth where the town is, with a few weeds, and grass where it is not', () => {
    const green = (w: Float32Array) => w[L.grass] + w[L.dry];
    expect(mean(1, green)).toBeLessThan(0.15);
    expect(mean(1, green)).toBeGreaterThan(0.005);
    expect(mean(0.3, green)).toBeGreaterThan(0.6);
  });

  it('marks built blocks, streets and margins, and leaves the river alone', () => {
    const t = townGround(plan), g = plan.grid;
    const seen = new Map<number, { on: number; n: number }>(), country = countryVerge(plan);
    for (let i = 0; i < g.cls.length; i += 7) {
      if (country[i]) continue;
      const x = g.cx(i % g.nx), z = g.cz(Math.floor(i / g.nx));
      const v = t(x, z), c = seen.get(g.cls[i]) ?? { on: 0, n: 0 };
      c.n++;
      if (v !== null) c.on++;
      seen.set(g.cls[i], c);
    }
    for (const k of [K.STREET, K.ROAD, K.MARGIN]) expect(seen.get(k)!.on / seen.get(k)!.n, `class ${k}`).toBeGreaterThan(0.95);
    expect(seen.get(K.WATER)?.on ?? 0).toBe(0);
  });

  it('thins the town out into gardens and open country over a verge, never at a line', () => {
    const t = townGround(plan), g = plan.grid;
    const town = new Set<number>([K.ROAD, K.STREET, K.PIAZZA, K.PLAZA, K.MARGIN]);
    const country = countryVerge(plan);
    let near = 0, far = 0, farOn = 0, steps = 0;
    for (let iz = 8; iz < g.nz - 8; iz += 3)
      for (let ix = 8; ix < g.nx - 8; ix += 3) {
        const i = iz * g.nx + ix;
        if (g.cls[i] !== K.GARDEN || [1, -1, g.nx, -g.nx].some((d) => country[i + d])) continue;
        const v = t(g.cx(ix), g.cz(iz));
        if ([1, -1, g.nx, -g.nx].some((d) => town.has(g.cls[i + d]))) {
          near++;
          expect(v).toBeGreaterThan(0.8);
          expect(v).toBeLessThan(1);
        }
        let clear = true;
        for (let b = -5; b <= 5; b++) for (let a = -5; a <= 5; a++) if (g.cls[i + b * g.nx + a] !== K.GARDEN) clear = false;
        if (clear) {
          far++;
          if (v !== null) farOn++;
        }
        // From one cell to the next the mark never falls by more than the verge's slope (steeper on the green: a yard's width of trodden earth, then grass).
        const w = t(g.cx(ix) + g.cell, g.cz(iz));
        if (v !== null && w !== null && g.cls[i + 1] === K.GARDEN) {
          steps++;
          expect(Math.abs(v - w)).toBeLessThan(VERGE_FALL * GREEN_FALL * 1.45 * g.cell + 1e-4);
        }
      }
    expect(near).toBeGreaterThan(20);
    expect(steps).toBeGreaterThan(20);
    expect(far).toBeGreaterThan(20);
    expect(farOn).toBe(0);
  });

  it('leaves the sides of a paved country road to the grass, worn unevenly, and keeps them bare in town', () => {
    const t = townGround(plan), g = plan.grid, country = countryVerge(plan);
    let out = 0, bare = 0, town = 0;
    for (let i = 0; i < g.cls.length; i++) {
      if (g.cls[i] !== K.ROAD) { expect(country[i]).toBe(0); continue; }
      const v = t(g.cx(i % g.nx), g.cz(Math.floor(i / g.nx)));
      if (!country[i]) town++;
      else { out++; if (v !== null && v > 0.9) bare++; }
    }
    expect(out).toBeGreaterThan(500);
    expect(town).toBeGreaterThan(500);
    // (the first step off a street or a trodden yard is trodden too)
    expect(bare / out).toBeLessThan(0.25);
    // A metre from the stones it is grass in one place and earth or grit in another; at the stones it is mostly worn; three metres off it is grass.
    const green = (roadSd: number) => Array.from({ length: 400 }, (_, k) => { const w = splatWeights({ ...at(k * 1.3, k * 0.7, 0.2), roadSd }); return w[L.grass] + w[L.dry]; });
    const base = green(40), share = (r: number) => { const a = green(r); let s = 0, n = 0; a.forEach((v, k) => { if (base[k] > 0.8) { s += v > 0.5 ? 1 : 0; n++; } }); return s / n; };
    expect(share(0.3)).toBeLessThan(0.45);
    expect(share(1)).toBeGreaterThan(0.35);
    expect(share(1)).toBeLessThan(0.85);
    expect(share(3)).toBeGreaterThan(0.95);
  });

  it('softens the edge of the mark and never lowers what was there', () => {
    const nx = 12, nz = 8, b = new Uint8Array(nx * nz * 4).fill(40);
    markTownGrid(b, nx, nz, (i) => (i < 6 ? 1 : null));
    const row = Array.from({ length: nx }, (_, i) => b[(4 * nx + i) * 4 + 1]);
    expect(row.slice(1, 5)).toEqual([255, 255, 255, 255]);
    expect(row[5]).toBeLessThan(255);
    expect(row[6]).toBeGreaterThan(40);
    expect(row.slice(7)).toEqual([40, 40, 40, 40, 40]);
    expect(b[0]).toBe(40);
  });

  /** Vertices per material of the streets built inside an area. */
  const streetMats = (area: { minX: number; maxX: number; minZ: number; maxZ: number }) => {
    const mats = new Map<string, number>();
    for (const c of streetWork(plan, (x, z) => hm.heightAt(x, z), area, 128).cells.values()) {
      const b = new MeshBuilder();
      for (const item of c.items) item(b);
      b.build('t').traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        const name = (m.material as THREE.Material).name;
        mats.set(name, (mats.get(name) ?? 0) + m.geometry.getAttribute('position').count);
      });
    }
    return mats;
  };

  it('lays no sheet of dirt in the Subura', () => {
    const mats = streetMats({ minX: 180, maxX: 400, minZ: -300, maxZ: -100 });
    expect(mats.get('cobbles') ?? 0).toBeGreaterThan(100);
    expect(mats.get('dirt') ?? 0).toBe(0);
  });

  it('edges the basalt across the Forum with stone, not with a dirt shoulder', () => {
    const mats = streetMats({ minX: -10, maxX: 110, minZ: -45, maxZ: 45 });
    expect(mats.get('paving_basalt') ?? 0).toBeGreaterThan(100);
    expect(mats.get('dirt') ?? 0).toBe(0);
  });

  it('paves a crossing from leg to leg, not as a disc', () => {
    const J = findJunctions(plan.roads);
    expect(J.length).toBeGreaterThan(30);
    const inside = (poly: readonly (readonly number[])[], x: number, z: number) => {
      let sign = 0;
      for (let k = 0; k < poly.length; k++) {
        const a = poly[k], b = poly[(k + 1) % poly.length];
        const c = (b[0] - a[0]) * (z - a[1]) - (b[1] - a[1]) * (x - a[0]);
        if (Math.abs(c) < 1e-6) continue;
        if (sign && Math.sign(c) !== sign) return false;
        sign = Math.sign(c);
      }
      return true;
    };
    for (const j of J) {
      const poly = junctionPoly(plan, j);
      expect(poly.length, j.id).toBeLessThan(14);
      // The roads stop at r − 0.15 m from the crossing: their middles are paved up to there.
      for (const ri of j.roads) {
        const n = nearestOnPolyline(j.p, plan.roads[ri].points);
        if (n.d < 0.5) expect(inside(poly, n.p[0], n.p[1]), `${j.id} road ${ri}`).toBe(true);
      }
    }
  });

  it('wears the edges of the streets only in the city pool', () => {
    const m = getMaterial('cobbles');
    m.userData.skEdge = 2;
    const pool = (streetEdge?: boolean) => (new BatchPool(new THREE.Group(), { verts: 64, streetEdge }).get(m, false, true).mesh.material as THREE.MeshStandardMaterial).defines ?? {};
    expect(pool(true)).toHaveProperty('SK_EDGE', 2);
    expect(pool()).not.toHaveProperty('SK_EDGE');
  });

  it('buries a stone or leaves it, clears the kept paving and covers the foot of an edge', () => {
    // The numbers of SK_EDGE as the shader has them.
    const src = readFileSync('src/gfx/textures/shaderPatch.ts', 'utf8');
    const [noise, top] = /- 0\.5 \) \* ([\d.]+) \* smoothstep\( 0\.0, 0\.3, vSkEarth \) - \( skTop - 0\.5 \) \* ([\d.]+);/.exec(src)!.slice(1).map(Number);
    const [l0, l1, f0, f1] = /skEdgeK = max\( smoothstep\( ([\d.]+), ([\d.]+), skE \), smoothstep\( ([\d.]+), ([\d.]+), vSkEarth \) \)/.exec(src)!.slice(1).map(Number);
    const k = (earth: number, n: number, stone: number) => Math.max(smoothstep(l0, l1, earth + (n - 0.5) * noise * smoothstep(0, 0.3, earth) - (stone - 0.5) * top), smoothstep(f0, f1, earth));
    // Nothing on the middle of a street, whatever the noise and however dark the stone; all of it where it meets the ground.
    for (const n of [0, 0.5, 1]) for (const st of [0, 0.5, 1]) {
      expect(k(0, n, st)).toBe(0);
      expect(k(1, n, st)).toBe(1);
    }
    // At a lane's edge line the noise decides, and joints go before stones.
    expect(k(0.6, 0.2, 0.5)).toBe(0);
    expect(k(0.6, 0.8, 0.5)).toBe(1);
    expect(k(0.55, 0.5, 0)).toBeGreaterThan(k(0.55, 0.5, 1));
    // No wide half-transparent band.
    expect(l1 - l0).toBeLessThan(0.2);
  });
});
