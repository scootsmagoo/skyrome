/**
 * Counts bad meetings on a ground map (groundMap.ts): where a stranger would ask why this surface stops
 * here. Pure. `scripts/audit/ground-map.mjs --audit` prints it for the town, tests/city.ground.test.ts
 * holds it down.
 *
 *  - cut: metres of edge between paving and bare ground with neither a kerb, a wall or a step on it, nor
 *    earth over it (a natural edge is gradual, a built edge is built);
 *  - lawn: metres where grass comes straight up to paving (feet keep a strip of earth beside it);
 *  - mats: patches of paving too small to be a street or a square that no other paving touches;
 *  - stray: m² of the terrain's own basalt in the open, where no road is laid.
 */
import { SURF, type GroundMap } from './groundMap';

export interface GroundAudit {
  /** Metres of edge between paving and bare ground looked at. */
  edge: number;
  cut: number;
  lawn: number;
  mats: number;
  matsArea: number;
  stray: number;
  /** The worst places: x, z and metres of cut and lawn in their 16 m square. */
  worst: { x: number; z: number; m: number }[];
}

/** Paving smaller than this (m²) with no other paving at its edge is a mat. */
export const MAT_AREA = 90;
/** An edge is gradual where the surface beside it gives way at least this much. */
const SOFT = 0.45;

const LAID = (v: number) => v >= 20 && v < SURF.kerb;
const PAVED = (v: number) => LAID(v) || v === SURF.slabs || v === SURF.stones || v === SURF.grit;
const BARE = (v: number) => v === SURF.green || v === SURF.earth || v === SURF.sand || v === SURF.rock;
const BUILT = (v: number) => v === SURF.kerb || v === SURF.steps || v === SURF.house || v === SURF.landmark;

export function auditGround(m: GroundMap): GroundAudit {
  const { nx, nz, s, surf, soft } = m;
  const out: GroundAudit = { edge: 0, cut: 0, lawn: 0, mats: 0, matsArea: 0, stray: 0, worst: [] };
  const squares = new Map<string, number>();
  const near = (i: number, j: number, r: number, f: (v: number) => boolean) => {
    for (let b = Math.max(0, j - r); b <= Math.min(nz - 1, j + r); b++) for (let a = Math.max(0, i - r); a <= Math.min(nx - 1, i + r); a++) if (f(surf[b * nx + a])) return true;
    return false;
  };
  const at = (i: number, j: number, p: number, q: number) => {
    const P = surf[p], Q = surf[q];
    const pave = PAVED(P) && BARE(Q) ? p : PAVED(Q) && BARE(P) ? q : -1;
    if (pave < 0) return;
    const bare = pave === p ? q : p;
    // (The town's own grit lies in drifts in its earth: that seam is as gradual as they come.)
    out.edge += s;
    let bad = false;
    if (Math.max(soft[pave], LAID(surf[pave]) ? 0 : soft[bare]) < SOFT && !near(i, j, 1, BUILT)) {
      out.cut += s;
      bad = true;
    }
    if (surf[bare] === SURF.green && surf[pave] !== SURF.grit) {
      out.lawn += s;
      bad = true;
    }
    if (bad) {
      const key = `${Math.floor((m.x0 + i * s) / 16)},${Math.floor((m.z0 + j * s) / 16)}`;
      squares.set(key, (squares.get(key) ?? 0) + s);
    }
  };
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      if (i + 1 < nx) at(i, j, k, k + 1);
      if (j + 1 < nz) at(i, j, k, k + nx);
      if (surf[k] === SURF.stones && !near(i, j, Math.round(3 / s), (v) => LAID(v) || BUILT(v))) out.stray += s * s;
    }
  // Patches of laid paving (kerbs join it), by flood fill.
  const seen = new Uint8Array(nx * nz);
  const joins = (v: number) => LAID(v) || v === SURF.kerb || v === SURF.steps || v === SURF.landmark || v === SURF.slabs;
  const stack: number[] = [];
  for (let k0 = 0; k0 < surf.length; k0++) {
    if (seen[k0] || !LAID(surf[k0])) continue;
    let n = 0, walls = 0, open = true;
    stack.push(k0);
    seen[k0] = 1;
    while (stack.length) {
      const k = stack.pop()!, i = k % nx, j = (k / nx) | 0;
      if (LAID(surf[k])) n++;
      // (Cut by the map's own border, or part of a monument's court: not a mat.)
      if (i === 0 || j === 0 || i === nx - 1 || j === nz - 1 || surf[k] === SURF.landmark || surf[k] === SURF.slabs) open = false;
      for (const q of [i > 0 ? k - 1 : -1, i + 1 < nx ? k + 1 : -1, k - nx, k + nx]) {
        if (q < 0 || q >= surf.length) continue;
        if (surf[q] === SURF.house) walls++;
        if (seen[q] || !joins(surf[q])) continue;
        seen[q] = 1;
        if (surf[q] !== SURF.landmark) stack.push(q);
        else open = false;
      }
    }
    // (A sliver of a street a house stands across is not one either.)
    if (open && n * s * s < MAT_AREA && !(walls && n * s * s < 12)) {
      out.mats++;
      out.matsArea += n * s * s;
    }
  }
  out.worst = [...squares].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, v]) => {
    const [x, z] = k.split(',').map(Number);
    return { x: x * 16 + 8, z: z * 16 + 8, m: v };
  });
  return out;
}
