/**
 * Where the monuments have laid paving of their own: convex pieces in game metres, by the builders themselves
 * (`MeshBuilder.paving`, called by arch/fabric/streets.ts `buildPlaza` and by whoever lays a floor of another shape).
 *
 * The city lays its streets and forecourts up to the monuments and, knowing nothing of their paving, over the edge of it:
 * two pavings a finger apart in height, one sloping through the other, met in teeth and triangles. Now each spot has
 * one owner: what is walked along (carriageway, sidewalk) wins over a monument's slabs; an apron or a forecourt gives way to them.
 *
 * A solid piece (a basin, a pool) wins over everything: no street runs across it.
 *
 * Empty until the landmarks are built (tests and tools that build none see the city as before).
 */
import { inConv, makeConv, type Conv } from '../../arch/fabric/streets';
import type { Vec2 } from '../../arch/fabric/types';

const CELL = 16;
type Buckets = Map<number, Conv[]>;
const slabs: Buckets = new Map(), solids: Buckets = new Map();
const key = (i: number, j: number) => (j + 32768) * 65536 + i + 32768;

export function clearSlabs() {
  slabs.clear();
  solids.clear();
}

export function addSlab(pts: readonly Vec2[], solid = false) {
  if (pts.length < 3) return;
  const c = makeConv(pts), buckets = solid ? solids : slabs;
  for (let j = Math.floor(c.minZ / CELL); j <= Math.floor(c.maxZ / CELL); j++)
    for (let i = Math.floor(c.minX / CELL); i <= Math.floor(c.maxX / CELL); i++) {
      const l = buckets.get(key(i, j));
      if (l) l.push(c);
      else buckets.set(key(i, j), [c]);
    }
}

const NONE: Conv[] = [];
function within(buckets: Buckets, minX: number, minZ: number, maxX: number, maxZ: number): Conv[] {
  if (!buckets.size) return NONE;
  let out: Conv[] | null = null;
  const i0 = Math.floor(minX / CELL), i1 = Math.floor(maxX / CELL), j0 = Math.floor(minZ / CELL), j1 = Math.floor(maxZ / CELL), many = i0 !== i1 || j0 !== j1;
  for (let j = j0; j <= j1; j++)
    for (let i = i0; i <= i1; i++)
      for (const c of buckets.get(key(i, j)) ?? NONE) if (c.maxX >= minX && c.minX <= maxX && c.maxZ >= minZ && c.minZ <= maxZ && !(many && out?.includes(c))) (out ??= []).push(c);
  return out ?? NONE;
}

/** The paving, or the solids, overlapping a box. */
export const slabsIn = (minX: number, minZ: number, maxX: number, maxZ: number) => within(slabs, minX, minZ, maxX, maxZ);
export const solidsIn = (minX: number, minZ: number, maxX: number, maxZ: number) => within(solids, minX, minZ, maxX, maxZ);

/** Do a monument's slabs lie at (x, z)? */
export function slabAt(x: number, z: number): boolean {
  if (!slabs.size) return false;
  for (const c of slabs.get(key(Math.floor(x / CELL), Math.floor(z / CELL))) ?? NONE) if (inConv(c, x, z)) return true;
  return false;
}
