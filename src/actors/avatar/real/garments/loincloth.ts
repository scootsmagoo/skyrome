/**
 * A gladiator's loincloth (subligaculum): a cloth wound round the hips, its folds slanting down from the sides, drawn up
 * over the thighs and longer behind, with its end hanging in front as a pleated flap from under the broad belt. Shaped on the person's
 * hips; the bones it follows and the thighs that push it are the short tunic's (`cloth`). The painted loincloth stays under it.
 */
import * as THREE from 'three';
import { shade, smooth } from '../../build/common';
import type { Levels } from '../../build/body';
import type { BodyProfile } from './profile';
import { PATTERN_BAKED_LINEN, type FittedGarment, type ShellPiece } from './fit';

export function loincloth(L: Levels, bp: BodyProfile, cloth: FittedGarment, color: THREE.Color, lod: number): ShellPiece[] {
  const s = L.s;
  const hi = lod === 0;
  const top = L.iliac - 0.005 * s;
  const zc = bp.centre(L.hip);
  /** Cloth hangs: never nearer the axis than the body a hand's breadth above. */
  const hang = (y: number, th: number) => {
    let r = 0;
    for (let k = 0; k < 6; k++) r = Math.max(r, bp.radius(Math.max(L.crotch, Math.min(top, y + 0.03 * s * k)), th));
    return r;
  };
  const wound = (th: number, t: number): [number, number, number, number] => {
    const front = Math.sin(th);
    const up = Math.cos(th) ** 2;
    const y = top + (L.crotch + (front > 0 ? -0.05 + 0.06 * up : -0.075 + 0.085 * up) * s - top) * t;
    // Folds run down toward the middle in front, where the cloth is drawn through.
    const side = Math.cos(th);
    const f = Math.sin(7 * Math.abs(side) * 1.5 + (front > 0 ? 9 : 4) * t + (side > 0 ? 0 : 1.3));
    const deep = smooth(0, 0.35, t);
    const r = hang(y, th) + (0.009 + 0.003 * lod + 0.012 * t + 0.008 * f * deep) * s;
    return [Math.cos(th) * r, y, zc + Math.sin(th) * r, 1 - 0.3 * (1 - deep) - 0.22 * Math.max(0, -f) * deep];
  };
  const flap = (u: number, t: number): [number, number, number, number] => {
    const y = top + (L.crotch - (0.135 - 0.03 * u * u) * s - top) * t;
    const x = u * (0.052 + 0.03 * t) * s + 0.006 * s * Math.sin(t * 3);
    const pleat = Math.cos(u * 8.5 + t * 0.8);
    let z = 0;
    for (let k = 0; k <= 4; k++) {
      const yk = top + (Math.max(y, L.crotch) - top) * (k / 4);
      const th = Math.atan2(1, x / (0.12 * s));
      z = Math.max(z, Math.sin(th) * wound(th, Math.min(1, (top - yk) / (top - L.crotch + 0.045 * s)))[2] - (Math.sin(th) - 1) * zc);
    }
    const open = smooth(0, 0.3, t);
    return [x, y, z + (0.004 + 0.004 * lod + 0.016 * open + 0.006 * pleat * open - 0.007 * u * u * t) * s, 1 - 0.25 * (1 - open) - 0.25 * Math.max(0, -pleat)];
  };
  return [
    sheet(cloth, hi ? 44 : 22, hi ? 8 : 5, true, (i, j) => wound((i / (hi ? 44 : 22)) * Math.PI * 2, j), shade(color, 0.8), s, zc),
    sheet(cloth, hi ? 13 : 7, hi ? 9 : 5, false, (i, j) => flap((i / (hi ? 12 : 6)) * 2 - 1, j), shade(color, 0.86), s, zc),
  ];
}

/** A grid of cloth (t = 0 .. 1 down it) with a lip turned in at its hem. */
function sheet(from: FittedGarment, cols: number, rows: number, wrap: boolean, at: (i: number, t: number) => [number, number, number, number], c: THREE.Color, s: number, zc: number): ShellPiece {
  const n = cols * (rows + 1);
  const F = (k: number) => new Float32Array(n * k);
  const piece: ShellPiece = { count: n, position: F(3), normal: F(3), color: F(3), surf: new Uint8Array(n * 4), skinIndex: new Uint8Array(n * 4), skinWeight: F(4), cloth: F(4), trim: F(4), clavus: F(4), legs: F(4), index: new Uint32Array(0) };
  for (let j = 0; j <= rows; j++)
    for (let i = 0; i < cols; i++) {
      const v = j * cols + i;
      const [x, y, z, ao] = at(i, Math.min(1, j / (rows - 1)));
      const lip = j === rows ? 0.005 * s : 0;
      const l = Math.hypot(x, z - zc) || 1;
      const p = [x - (x / l) * lip, y + lip * 0.6, z - ((z - zc) / l) * lip];
      piece.position.set(p, v * 3);
      piece.color.set([c.r, c.g, c.b], v * 3);
      piece.surf.set([220, Math.round(ao * 255), PATTERN_BAKED_LINEN, 0], v * 4);
      let near = 0;
      let d = Infinity;
      for (let k = 0; k < from.count; k++) {
        const q = (from.position[k * 3] - x) ** 2 + (from.position[k * 3 + 1] - y) ** 2 + (from.position[k * 3 + 2] - z) ** 2;
        if (q < d) [d, near] = [q, k];
      }
      for (let q = 0; q < 4; q++) {
        piece.skinIndex[v * 4 + q] = from.skinIndex[near * 4 + q];
        piece.skinWeight[v * 4 + q] = from.skinWeight[near * 4 + q];
        piece.legs[v * 4 + q] = from.legs[near * 4 + q];
      }
      piece.cloth.set([9, from.cloth[near * 4 + 1], Math.atan2(x, z - zc) * 0.16 * s, y], v * 4);
    }
  const index: number[] = [];
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < (wrap ? cols : cols - 1); i++) {
      const [a, b] = [j * cols + i, j * cols + ((i + 1) % cols)];
      // The wound sheet runs round from +x to +z, the flap from -x to +x: opposite hands.
      if (wrap) index.push(a, b + cols, a + cols, a, b, b + cols);
      else index.push(a, a + cols, b + cols, a, b + cols, b);
    }
  piece.index = Uint32Array.from(index);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(piece.position, 3));
  g.setIndex(new THREE.BufferAttribute(piece.index, 1));
  g.computeVertexNormals();
  piece.normal.set(g.getAttribute('normal').array as Float32Array);
  return piece;
}
