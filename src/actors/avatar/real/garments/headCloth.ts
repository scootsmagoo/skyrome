/**
 * Cloth drawn over the head (a priest's toga, a palla, the Vestal's veil) and what lies under it. Fitted and decimated
 * apart, cloth, hair and skull cross each other, the more the coarser the LOD. So what the cloth covers for good is
 * dropped (hair) or hidden (scalp), and hair near the front edge is laid flat under it.
 *
 * The cloth is read once as a map of directions from the middle of the head: how far out it lies (0: open).
 */
import * as THREE from 'three';
import type { Rig } from '../../rig';
import { B } from '../../rig';
import type { BodyArrays } from '../morph';
import type { RealContext } from '../types';
import { TriGrid } from './bind';
import { bakedPlan, fitBaked } from './fit';

export interface HeadCloth {
  position: ArrayLike<number>;
  index: ArrayLike<number>;
}

const LON = 60;
const LAT = 24;
/** The map reaches from straight up to this polar angle (radians); lower down it repeats its last row. */
const LOW = 2.3;
/** How far in from the cloth's edge hair and scalp stay, for whoever looks in at the front (radians, per LOD). */
const DEEP = [0.55, 0.45, 0.28];
/** Hair keeps this far inside the cloth (metres), and this near before its edge (radians) it is held down as well, per LOD. */
const GAP = [0.004, 0.006, 0.012];
const LIP = [0.6, 0.6, 0.7];

export class UnderCloth {
  /** Distance to the cloth per direction, 0 where it is open. */
  private readonly far = new Float32Array(LON * LAT);
  private readonly deep = new Uint8Array(LON * LAT);
  /** `far` with the openings within LIP of the edge taking the edge's distance. */
  private readonly lid = new Float32Array(LON * LAT);

  constructor(
    cloth: HeadCloth,
    private readonly c: THREE.Vector3,
    private readonly s: number,
    private readonly lod: number,
  ) {
    // The triangles round the head only (a toga is mostly elsewhere).
    const R = 0.34 * s;
    const p = cloth.position;
    const near: number[] = [];
    for (let t = 0; t < cloth.index.length; t += 3) {
      for (let k = 0; k < 3; k++) {
        const v = cloth.index[t + k] * 3;
        if (Math.hypot(p[v] - c.x, p[v + 1] - c.y, p[v + 2] - c.z) > R) continue;
        for (let q = 0; q < 3; q++) near.push(p[cloth.index[t + q] * 3], p[cloth.index[t + q] * 3 + 1], p[cloth.index[t + q] * 3 + 2]);
        break;
      }
    }
    if (!near.length) return;
    const grid = new TriGrid(Float32Array.from(near), Uint32Array.from({ length: near.length / 3 }, (_, i) => i), 0.04);
    const dirs: THREE.Vector3[] = [];
    for (let j = 0; j < LAT; j++)
      for (let i = 0; i < LON; i++) {
        const [a, b] = [((i + 0.5) / LON) * Math.PI * 2, ((j + 0.5) / LAT) * LOW];
        const d = new THREE.Vector3(Math.sin(b) * Math.sin(a), Math.cos(b), Math.sin(b) * Math.cos(a));
        dirs.push(d);
        this.far[j * LON + i] = Math.max(0, grid.raycast(c.x, c.y, c.z, d.x, d.y, d.z, R));
      }
    const [deep, lip] = [Math.cos(DEEP[lod]), Math.cos(LIP[lod])];
    // Directions further apart than this many rows are too far from each other to matter.
    const rows = Math.ceil((Math.max(DEEP[lod], LIP[lod]) / LOW) * LAT);
    for (let k = 0; k < dirs.length; k++) {
      let covered = this.far[k] > 0;
      let lid = this.far[k] || Infinity;
      const row = Math.floor(k / LON);
      for (let m = Math.max(0, row - rows) * LON; m < Math.min(LAT, row + rows + 1) * LON; m++) {
        if (this.far[k] > 0 === this.far[m] > 0) continue;
        const cos = dirs[k].dot(dirs[m]);
        if (cos > deep) covered = false;
        if (cos > lip && this.far[m]) lid = Math.min(lid, this.far[m]);
      }
      this.deep[k] = covered ? 1 : 0;
      this.lid[k] = lid;
    }
  }

  private cell(x: number, y: number, z: number): [number, number] {
    const r = Math.hypot(x, y, z) || 1;
    return [((Math.atan2(x, z) / (Math.PI * 2) + 1) % 1) * LON - 0.5, Math.min(LAT - 1, Math.max(0, (Math.acos(y / r) / LOW) * LAT - 0.5))];
  }

  /** The direction of the map a point lies in. */
  private at(x: number, y: number, z: number): number {
    const [i, j] = this.cell(x - this.c.x, y - this.c.y, z - this.c.z);
    return Math.round(j) * LON + ((Math.round(i) + LON) % LON);
  }

  /** Whether a point lies in a direction the cloth covers well inside its edge. */
  covers(x: number, y: number, z: number): boolean {
    return this.deep[this.at(x, y, z)] === 1;
  }

  /** Whether a point under the cloth lies outside it, or so near it that the hair laid flat there is below it. */
  private pokes(x: number, y: number, z: number): boolean {
    return this.far[this.at(x, y, z)] > 0 && Math.hypot(x - this.c.x, y - this.c.y, z - this.c.z) > this.room(x, y, z);
  }

  /** How far from the middle of the head something may lie in the direction of a point (Infinity: the open face). */
  room(x: number, y: number, z: number): number {
    const [i, j] = this.cell(x - this.c.x, y - this.c.y, z - this.c.z);
    const [i0, j0] = [Math.floor(i), Math.floor(j)];
    let r = Infinity;
    for (const jj of [j0, Math.min(LAT - 1, j0 + 1)]) for (const ii of [i0, i0 + 1]) r = Math.min(r, this.lid[jj * LON + ((ii + LON) % LON)]);
    return r - GAP[this.lod] * this.s;
  }

  /** Drop the hair the cloth covers and lay the rest flat under it, in place. Returns the triangles left. */
  hair(geo: THREE.BufferGeometry): number {
    const pos = geo.getAttribute('position') as THREE.BufferAttribute;
    const p = pos.array as Float32Array;
    const c = [this.c.x, this.c.y, this.c.z];
    const gone = new Uint8Array(pos.count);
    // In the opening hair is laid down as far as its own roots, no lower: the skull is there.
    const roots = new Float32Array(LON * LAT).fill(Infinity);
    const r = new Float32Array(pos.count);
    for (let v = 0; v < pos.count; v++) {
      const [x, y, z] = [p[v * 3] - c[0], p[v * 3 + 1] - c[1], p[v * 3 + 2] - c[2]];
      r[v] = Math.hypot(x, y, z);
      const [i, j] = this.cell(x, y, z);
      for (let jj = Math.max(0, Math.round(j) - 1); jj <= Math.min(LAT - 1, Math.round(j) + 1); jj++)
        for (let ii = Math.round(i) - 1; ii <= Math.round(i) + 1; ii++) {
          const at = jj * LON + ((ii + LON) % LON);
          roots[at] = Math.min(roots[at], r[v]);
        }
    }
    for (let v = 0; v < pos.count; v++) {
      const [x, y, z] = [p[v * 3], p[v * 3 + 1], p[v * 3 + 2]];
      if (this.covers(x, y, z)) gone[v] = 1;
      const at = this.at(x, y, z);
      const k = Math.max(this.room(x, y, z), this.far[at] ? 0 : roots[at]) / r[v];
      if (k < 1) for (let q = 0; q < 3; q++) p[v * 3 + q] = c[q] + (p[v * 3 + q] - c[q]) * k;
    }
    const ix = geo.index!.array;
    const keep: number[] = [];
    for (let t = 0; t < ix.length; t += 3) if (!gone[ix[t]] || !gone[ix[t + 1]] || !gone[ix[t + 2]]) keep.push(ix[t], ix[t + 1], ix[t + 2]);
    geo.setIndex(new THREE.BufferAttribute(pos.count > 65535 ? Uint32Array.from(keep) : Uint16Array.from(keep), 1));
    pos.needsUpdate = true;
    return keep.length / 3;
  }

  /** Hide the skin of the head the cloth covers (1 in `hide`, per body vertex). */
  scalp(body: BodyArrays, hide: Uint8Array) {
    for (let v = 0; v < hide.length; v++) {
      if (hide[v]) continue;
      let w = 0;
      for (let q = 0; q < 4; q++) if (body.skinIndex[v * 4 + q] === B.head) w += body.skinWeight[v * 4 + q];
      if (w <= 0.5) continue;
      const [x, y, z] = [body.position[v * 3], body.position[v * 3 + 1], body.position[v * 3 + 2]];
      if (this.covers(x, y, z) || this.pokes(x, y, z)) hide[v] = 1;
    }
  }
}

/** The middle of a person's head, near enough for the map. */
export function headMiddle(rig: Rig): THREE.Vector3 {
  return new THREE.Vector3(0, rig.height - 0.42 * rig.headH, rig.joints[B.head * 3 + 2] + 0.01 * rig.s);
}

/** Cloth already fitted to a body (its shells were built), so that the hair under it need not fit it again. */
const fitted = new WeakMap<Float32Array, HeadCloth>();

export function rememberHeadCloth(rc: RealContext, cloth: HeadCloth) {
  fitted.set(rc.body.position, cloth);
}

/** The baked cloth a person wears over the head at a LOD, or null (a palla over the head is the head module's veil). */
export function headCloth(rc: RealContext): HeadCloth | null {
  if (rc.app.hair.style !== 'veiled') return null;
  let c = fitted.get(rc.body.position);
  if (c) return c;
  const plan = bakedPlan(rc);
  if (!plan.ids.includes('toga_velata')) return null;
  c = fitBaked(rc, { ...plan, ids: ['toga_velata'] }).garments[0];
  if (c) rememberHeadCloth(rc, c);
  return c ?? null;
}
