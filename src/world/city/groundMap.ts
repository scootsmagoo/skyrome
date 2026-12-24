/**
 * What the ground of the city is made of, place by place, without a renderer: the street cells' own
 * triangles, the blocks' yards and houses, and the terrain's splat under them, laid on one raster
 * with the highest surface winning, as it does in the game. For audits (groundAudit.ts) and maps
 * (scripts/audit/ground-map.mjs). Pure: a landmark's own floors are not built here, its footprint is
 * one surface.
 */
import type * as THREE from 'three';
import { MeshBuilder } from '../../gfx/MeshBuilder';
import type { MaterialId } from '../../gfx/materialIds';
import { obbCorners } from '../../arch/fabric/polygon';
import { EARTH_K } from '../../arch/fabric/streets';
import type { Heightmap } from '../terrain/heightmap';
import { romeTerrainInputs } from '../terrain/romeInputs';
import { L, LAYER_COUNT, splatWeights } from '../terrain/splat';
import { buildTerrainData, decodeSdf, markTownGrid, sampleChannel, stampRoads, WATER_OFFSET_RANGE, type TerrainData } from '../terrain/terrainData';
import { fillUnits } from './fill';
import { layoutBlock } from './massing';
import type { Bounds, CityPlan } from './plan';
import { K, type Pt } from './raster';
import { pavedLines, townGround, type StreetWork } from './roads';

/** The surfaces a map tells apart. */
export const SURF = {
  none: 0, house: 1, landmark: 2, water: 3,
  // the terrain's own
  green: 10, earth: 11, grit: 12, rock: 13, sand: 14, slabs: 15, stones: 16,
  // laid
  basalt: 20, cobbles: 21, travertine: 22, gravel: 23, dirt: 24, kerb: 25, steps: 26,
} as const;
const OF_MATERIAL: Partial<Record<MaterialId, number>> = {
  paving_basalt: SURF.basalt, cobbles: SURF.cobbles, paving_travertine: SURF.travertine, gravel: SURF.gravel, dirt: SURF.dirt, travertine: SURF.kerb, tufa: SURF.steps, concrete: SURF.steps,
};
const OF_LAYER: number[] = [];
OF_LAYER[L.grass] = OF_LAYER[L.dry] = SURF.green;
OF_LAYER[L.dirt] = OF_LAYER[L.mud] = SURF.earth;
OF_LAYER[L.rock] = SURF.rock;
OF_LAYER[L.sand] = SURF.sand;
OF_LAYER[L.gravel] = SURF.grit;
OF_LAYER[L.basalt] = SURF.stones;
OF_LAYER[L.travertine] = SURF.slabs;

export interface GroundMap {
  x0: number;
  z0: number;
  s: number;
  nx: number;
  nz: number;
  surf: Uint8Array;
  /** Height of a laid surface over the ground (m; 0 on the terrain). */
  up: Float32Array;
  /**
   * How gradual the surface is there (0..1): on laid paving the earth over it (streets.ts EARTH_K), on the
   * terrain how much its strongest layer gives way to the next (1 = half and half).
   */
  soft: Float32Array;
}

/** The terrain's data maps as the game has them once the city is planned. */
export function townTerrain(hm: Heightmap, plan: CityPlan): TerrainData {
  const data = buildTerrainData(hm, romeTerrainInputs());
  const at = townGround(plan);
  markTownGrid(data.b, hm.nx, hm.nz, (i, j) => at(hm.minX + i * hm.spacing, hm.minZ + j * hm.spacing));
  stampRoads(data.a, hm, pavedLines(plan));
  return data;
}

export function groundMap(hm: Heightmap, plan: CityPlan, work: StreetWork, data: TerrainData, rect: Bounds, s = 0.5): GroundMap {
  const nx = Math.ceil((rect.maxX - rect.minX) / s), nz = Math.ceil((rect.maxZ - rect.minZ) / s);
  const x0 = rect.minX, z0 = rect.minZ;
  const surf = new Uint8Array(nx * nz);
  const up = new Float32Array(nx * nz);
  const soft = new Float32Array(nx * nz);
  const H = (x: number, z: number) => hm.heightAt(x, z);
  const inRect = (b: Bounds, m = 0) => b.maxX > x0 - m && b.minX < x0 + nx * s + m && b.maxZ > z0 - m && b.minZ < z0 + nz * s + m;

  // ---- the terrain
  const w = new Float32Array(LAYER_COUNT);
  for (let j = 0; j < nz; j++) {
    const z = z0 + (j + 0.5) * s;
    for (let i = 0; i < nx; i++) {
      const x = x0 + (i + 0.5) * s, k = j * nx + i;
      const c = plan.grid.at(x, z);
      if (c === K.LANDMARK) {
        surf[k] = SURF.landmark;
        continue;
      }
      if (c === K.WATER) {
        surf[k] = SURF.water;
        continue;
      }
      const n = hm.normalAt(x, z);
      splatWeights({
        x, z, ny: n.y, nz: n.z,
        hw: H(x, z) - (hm.waterLevelY + sampleChannel(hm, data.b, 3, x, z) * WATER_OFFSET_RANGE),
        roadSd: decodeSdf(sampleChannel(hm, data.a, 2, x, z) * 255), padSd: decodeSdf(sampleChannel(hm, data.a, 3, x, z) * 255),
        padKind: sampleChannel(hm, data.b, 0, x, z), urban: sampleChannel(hm, data.b, 1, x, z), lush: sampleChannel(hm, data.b, 2, x, z),
      }, w);
      w[L.grass] += w[L.dry];
      w[L.dry] = 0;
      w[L.dirt] += w[L.mud];
      w[L.mud] = 0;
      let best = 0;
      for (let q = 1; q < LAYER_COUNT; q++) if (w[q] > w[best]) best = q;
      surf[k] = OF_LAYER[best];
      let next = 0;
      for (let q = 0; q < LAYER_COUNT; q++) if (q !== best && w[q] > next) next = w[q];
      soft[k] = next / Math.max(w[best], 1e-6);
    }
  }

  // ---- what is laid on it
  const lay = (geo: THREE.BufferGeometry, id: number) => {
    const a = geo.getAttribute('position'), nm = geo.getAttribute('normal');
    const worn = (i: number) => Math.min(1, Math.max(0, (1 - Math.hypot(nm.getX(i), nm.getY(i), nm.getZ(i))) / EARTH_K));
    const idx = geo.index;
    const n = idx ? idx.count : a.count;
    for (let t = 0; t + 2 < n; t += 3) {
      const [p, q, r] = idx ? [idx.getX(t), idx.getX(t + 1), idx.getX(t + 2)] : [t, t + 1, t + 2];
      const ax = a.getX(p), ay = a.getY(p), az = a.getZ(p), bx = a.getX(q), by = a.getY(q), bz = a.getZ(q), cx = a.getX(r), cy = a.getY(r), cz = a.getZ(r);
      const det = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
      if (Math.abs(det) < 1e-7) continue;
      const i0 = Math.max(0, Math.ceil((Math.min(ax, bx, cx) - x0) / s - 0.5)), i1 = Math.min(nx - 1, Math.floor((Math.max(ax, bx, cx) - x0) / s - 0.5));
      const j0 = Math.max(0, Math.ceil((Math.min(az, bz, cz) - z0) / s - 0.5)), j1 = Math.min(nz - 1, Math.floor((Math.max(az, bz, cz) - z0) / s - 0.5));
      for (let j = j0; j <= j1; j++) {
        const z = z0 + (j + 0.5) * s;
        for (let i = i0; i <= i1; i++) {
          const x = x0 + (i + 0.5) * s;
          const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / det, v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / det, o = 1 - u - v;
          if (u < -1e-6 || v < -1e-6 || o < -1e-6) continue;
          const k = j * nx + i;
          const h = u * ay + v * by + o * cy - H(x, z);
          if (h < -0.12 || (surf[k] >= 20 && h <= up[k])) continue;
          surf[k] = id;
          up[k] = h;
          soft[k] = u * worn(p) + v * worn(q) + o * worn(r);
        }
      }
    }
  };
  const layBuilder = (b: MeshBuilder) => {
    for (const [key, geoms] of (b as unknown as { parts: Map<string, THREE.BufferGeometry[]> }).parts) {
      const id = OF_MATERIAL[key.split('|')[0] as MaterialId];
      if (id) for (const g of geoms) lay(g, id);
    }
  };
  for (const c of work.cells.values()) {
    if (!inRect({ minX: c.cx - 64, maxX: c.cx + 64, minZ: c.cz - 64, maxZ: c.cz + 64 }, 60)) continue;
    const b = new MeshBuilder();
    for (const it of c.items) it(b);
    layBuilder(b);
  }

  // ---- the blocks: yards, then houses on top of everything
  const poly = (p: readonly Pt[], id: number) => {
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const [x, z] of p) {
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minZ = Math.min(minZ, z);
      maxZ = Math.max(maxZ, z);
    }
    for (let j = Math.max(0, Math.floor((minZ - z0) / s)); j <= Math.min(nz - 1, Math.floor((maxZ - z0) / s)); j++)
      for (let i = Math.max(0, Math.floor((minX - x0) / s)); i <= Math.min(nx - 1, Math.floor((maxX - x0) / s)); i++) {
        const x = x0 + (i + 0.5) * s, z = z0 + (j + 0.5) * s;
        let inside = false;
        for (let a = 0, b = p.length - 1; a < p.length; b = a++) if (p[a][1] > z !== p[b][1] > z && x < ((p[b][0] - p[a][0]) * (z - p[a][1])) / (p[b][1] - p[a][1]) + p[a][0]) inside = !inside;
        if (inside) surf[j * nx + i] = id;
      }
  };
  for (const blk of plan.blocks) {
    if (blk.kind !== 'built' || !inRect({ minX: blk.centroid[0] - blk.radius, maxX: blk.centroid[0] + blk.radius, minZ: blk.centroid[1] - blk.radius, maxZ: blk.centroid[1] + blk.radius })) continue;
    const layout = layoutBlock(blk, H);
    if (blk.yard !== 'dirt') layBuilder((fillUnits(blk, layout, 'low', H).next().value as { builder: MeshBuilder }).builder);
    for (const p of layout.lots) if (p.kind === 'piazza') poly(obbCorners(p.obb), SURF.cobbles);
    for (const m of layout.masses) poly(obbCorners(m.obb), SURF.house);
  }
  return { x0, z0, s, nx, nz, surf, up, soft };
}
