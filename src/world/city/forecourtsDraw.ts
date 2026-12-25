/** The things on the paved forecourts (forecourtPieces.ts), each built with its street cell, near the player. */
import * as THREE from 'three';
import { Rng } from '../../core/Rng';
import { Draw } from '../../arch/fabric/draw';
import { lacus } from '../../arch/fabric/fountain';
import { compitalShrine } from '../../arch/fabric/shrines';
import { groundIn, placeProp, type PropKind } from '../../arch/props/props';
import { bush, emitLeaves } from '../../arch/vegetation/decor';
import { LeafBuilder } from '../../arch/vegetation/leaves';
import type { MeshBuilder } from '../../gfx/MeshBuilder';
import type { Piece } from './forecourtPieces';
import type { LifeSpot } from './life';
import type { TreeSpot } from './vegetation';

type HeightFn = (x: number, z: number) => number;
const STEP = 0.25;

export function drawPiece(b: MeshBuilder, p: Piece, H: HeightFn) {
  const r = new Rng(p.seed);
  // Everything is made with its face to local -z.
  const d = new Draw(b).at(p.x, H(p.x, p.z) + 0.03, p.z, p.rot + Math.PI), g = groundIn(d, (x, z) => H(x, z) + 0.03);
  const prop = (kind: PropKind, x = 0, z = 0, rot = 0, collide = true, variant?: number) => placeProp(d, kind, x, g(x, z), z, rot, { rng: r, ground: g, maxStep: STEP, collide, variant });
  switch (p.kind) {
    case 'bench': return void prop('bench_masonry');
    case 'statue': return void prop('statue_pedestal', 0, 0, 0, true, p.seed % 3);
    case 'herm': return void prop('herm');
    case 'trough': return void prop('trough');
    case 'handcart': return void prop('handcart', 0, 0, Math.PI / 2 + r.range(-0.2, 0.2));
    case 'amphorae': return void prop(r.chance(0.6) ? 'amphora_stack' : 'amphora_rack');
    case 'stall': {
      if (!prop('stall')) return;
      prop(r.pick(['basket', 'crate', 'sack', 'amphora_globular'] as const), r.range(-0.9, 0.9), 1.3, r.range(0, 6), false);
      return;
    }
    case 'goods': {
      const n = r.int(3, 5);
      for (let i = 0; i < n; i++) prop(r.pick(['crate', 'sack', 'basket', 'dolium', 'crate', 'amphora_globular'] as const), -0.95 + (i * 1.9) / (n - 1), r.range(-0.3, 0.3), r.range(0, 6), i < 2);
      return;
    }
    case 'tub': {
      // A laurel clipped round, in a big clay pot.
      const h = r.range(0.42, 0.55), s = r.range(0.9, 1.15), y = Math.min(g(0.3, 0), g(-0.3, 0), g(0, 0.3), g(0, -0.3));
      d.cyl('terracotta', 0, y + h / 2, 0, 0.26 * s, h, 9, { rTop: 0.34 * s });
      d.cyl('terracotta', 0, y + h, 0, 0.38 * s, 0.07, 9);
      d.cyl('mud', 0, y + h + 0.03, 0, 0.31 * s, 0.03, 9, { shadow: false });
      d.rod('bark', { x: 0, y: y + h, z: 0 }, { x: 0.02, y: y + h + 0.5, z: 0 }, 0.03, 5);
      const b = new LeafBuilder();
      bush(b, 0, y + h + 0.72, 0, 0.42 * s, 0.46 * s, 44, p.seed);
      emitLeaves(d, b);
      d.solidCyl(0, y + h / 2 + 0.2, 0, 0.34 * s, h + 0.4);
      return;
    }
    case 'tree':
    case 'treeSeat': {
      // A ring of stones round the tree's earth; or a seat of them, worn round the edge.
      const seat = p.kind === 'treeSeat', R = seat ? 1.15 : 0.85, n = seat ? 9 : 11, h = seat ? 0.46 : 0.13, half = seat ? 0.22 : 0.12, w = 2 * (R + half) * Math.tan(Math.PI / n) + 0.01;
      let lo = Infinity, hi = -Infinity;
      for (let i = 0; i < 6; i++) { const y = g(Math.cos(i) * R, Math.sin(i) * R); lo = Math.min(lo, y); hi = Math.max(hi, y); }
      const top = (seat ? lo * 0.4 + hi * 0.6 : hi) + h;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const y = seat ? top : g(Math.cos(a) * R, Math.sin(a) * R) + h + r.range(-0.02, 0.03);
        d.box('travertine', Math.cos(a) * R, (y + lo - 0.25) / 2, Math.sin(a) * R, half * 2, y - lo + 0.25, w, { ry: -a });
      }
      d.cyl('mud', 0, top - (seat ? 0.1 : 0.08), 0, R - (seat ? 0.16 : 0.08), 0.04, 11, { shadow: false });
      if (seat) d.solidCyl(0, (top + lo) / 2, 0, R + 0.2, top - lo);
      return;
    }
    case 'column': {
      // Somebody's statue, on two steps, with a rail of nobody's business to lean on.
      const lo = Math.min(g(1, 1), g(-1, 1), g(1, -1), g(-1, -1)), y = Math.max(0, g(0, 0));
      d.box('travertine', 0, (y + 0.16 + lo - 0.2) / 2, 0, 2.3, y + 0.16 - lo + 0.2, 2.3, { collide: true });
      d.box('travertine', 0, y + 0.24, 0, 1.7, 0.18, 1.7, { collide: true });
      placeProp(d, 'statue_pedestal', 0, y + 0.33, 0, 0, { rng: r, variant: p.seed % 3 });
      return;
    }
    case 'lacus':
    case 'shrine': {
      const lo = Math.min(g(1.2, 1.4), g(-1.2, 1.4), g(1.2, -1.4), g(-1.2, -1.4)), hi = Math.max(0, g(1.2, 1.4), g(-1.2, 1.4), g(1.2, -1.4), g(-1.2, -1.4));
      d.box('basalt', 0, (hi + 0.03 + lo - 0.15) / 2, 0.3, 3, hi + 0.03 - lo + 0.15, 4, { collide: true });
      const f = d.at(0, hi + 0.03, 0);
      if (p.kind === 'lacus') lacus(f, r); else compitalShrine(f, r);
      return;
    }
    case 'drain': {
      const y = g(0, 0);
      d.box('travertine', 0, y - 0.04, 0, 0.95, 0.13, 0.95, { shadow: false });
      for (let k = -2; k <= 2; k++) d.box('black', k * 0.15, y + 0.022, 0, 0.055, 0.012, 0.6, { shadow: false });
      return;
    }
  }
}

/** The trees standing in their rings. (Few planes: one costs four laurels, and all within 110 m are drawn whichever way one looks.) */
export function pieceTrees(pieces: readonly Piece[]): TreeSpot[] {
  return pieces.filter((p) => p.kind === 'tree' || p.kind === 'treeSeat').map((p) => {
    const r = new Rng(p.seed ^ 0x77);
    return { species: r.weighted(p.kind === 'treeSeat' ? ([['plane', 0.4], ['laurel', 1.4], ['fig', 0.8]] as const) : ([['laurel', 1.4], ['fig', 1.2], ['olive', 0.8], ['cypress', 0.6]] as const)), x: p.x, z: p.z, scale: r.range(0.55, 0.85) };
  });
}

/** Where people sit, sell and draw water among them. */
export function pieceSpots(pieces: readonly Piece[], H: HeightFn): (Omit<LifeSpot, 'kind'> & { kind: 'stall' | 'bench' | 'fountain' })[] {
  const out: ReturnType<typeof pieceSpots> = [];
  pieces.forEach((p, k) => {
    const fx = Math.sin(p.rot), fz = Math.cos(p.rot);
    const at = (f: number) => new THREE.Vector3(p.x + fx * f, H(p.x + fx * f, p.z + fz * f) + 0.04, p.z + fz * f);
    if (p.kind === 'bench') out.push({ id: `court:bench${k}`, kind: 'bench', position: at(0.35), heading: p.rot });
    else if (p.kind === 'stall') out.push({ id: `court:stall${k}`, kind: 'stall', position: at(-1.3), heading: p.rot, tag: 'market' });
    else if (p.kind === 'lacus') out.push({ id: `court:lacus${k}`, kind: 'fountain', position: at(1.85), heading: p.rot + Math.PI, tag: 'lacus' });
  });
  return out;
}
