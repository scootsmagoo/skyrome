/**
 * Ground beaten bare by a landmark's own path. Grass keeps off whatever has a collider (dress.ts BuiltProbe), but a
 * trodden path is a skin on the ground and has none: the tufts stood through it. The builder says where its path runs
 * (`LandmarkContext.bare`), in discs along it.
 */
const CELL = 8;
const cells = new Map<string, [number, number, number][]>();

/** Nothing grows within `r` metres of (x, z) (game m). */
export function keepBare(x: number, z: number, r: number) {
  for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++)
    for (let j = Math.floor((z - r) / CELL); j <= Math.floor((z + r) / CELL); j++) {
      const key = `${i},${j}`, c = cells.get(key);
      if (c) c.push([x, z, r]);
      else cells.set(key, [[x, z, r]]);
    }
}

export function isBare(x: number, z: number): boolean {
  if (!cells.size) return false;
  const c = cells.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`);
  if (c) for (const [cx, cz, r] of c) if ((x - cx) * (x - cx) + (z - cz) * (z - cz) < r * r) return true;
  return false;
}
