/**
 * Accumulates the geometry of hair: cards (a lock or a curl clump of the texture along a path), sheets of
 * combed hair and tubes (plaits), all skinned to the head bone (or blended down the neck
 * for a tail). One BufferGeometry results, with the attributes the hair material wants:
 * position, normal, uv (hairTexture.ts regions), color (/ HAIR_GAIN), strand (direction root -> tip), fade (sheets:
 * 0 solid ... 1 bare), skinIndex, skinWeight.
 */
import * as THREE from 'three';
import { B } from '../../rig';
import { HAIR_UV, type Rect } from './hairTexture';

export type Region = readonly [number, number];
export type WeightsFn = (t: number) => readonly [number, number, number, number, number, number, number, number];
/** Vertex colours are stored this many times darker than drawn, so light hair stays inside the packed 0 ... 1. */
export const HAIR_GAIN = 2;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** u of the sheet region at column i, there and back every 3 columns: neighbours always join, without a seam. */
export const sheetU = (i: number) => {
  const k = i % 6;
  return lerp(HAIR_UV.fade[0], HAIR_UV.fade[1], (k <= 3 ? k : 6 - k) / 3);
};
const side = new THREE.Vector3();
const tan = new THREE.Vector3();
const pt = new THREE.Vector3();
const nn = new THREE.Vector3();
const col = new THREE.Color();
const HEAD_W = [B.head, 1, 0, 0, 0, 0, 0, 0] as const;

export interface VertexIn {
  p: THREE.Vector3;
  n: THREE.Vector3;
  u: number;
  v: number;
  c: THREE.Color;
  t: THREE.Vector3;
  w?: readonly number[];
  /** Sheet: bareness at this vertex (0 solid, 1 bare). Cards: a random number for the card's dither. */
  f?: number;
}

export class HairBuilder {
  private pos: number[] = [];
  private nor: number[] = [];
  private uvs: number[] = [];
  private col: number[] = [];
  private str: number[] = [];
  private fad: number[] = [];
  private si: number[] = [];
  private sw: number[] = [];
  private idx: number[] = [];

  get vertexCount() {
    return this.pos.length / 3;
  }
  get triangleCount() {
    return this.idx.length / 3;
  }

  vertex(a: VertexIn): number {
    const i = this.vertexCount;
    this.pos.push(a.p.x, a.p.y, a.p.z);
    this.nor.push(a.n.x, a.n.y, a.n.z);
    this.uvs.push(a.u, a.v);
    this.col.push(Math.min(1, a.c.r / HAIR_GAIN), Math.min(1, a.c.g / HAIR_GAIN), Math.min(1, a.c.b / HAIR_GAIN));
    this.str.push(a.t.x, a.t.y, a.t.z);
    this.fad.push(a.f ?? 0);
    const w = a.w ?? HEAD_W;
    for (let k = 0; k < 8; k += 2) {
      this.si.push(w[k] ?? 0);
      this.sw.push(w[k + 1] ?? 0);
    }
    return i;
  }

  tri(a: number, b: number, c: number) {
    this.idx.push(a, b, c);
  }

  /**
   * A card along `path` (>= 2 points), `width(t)` wide (t 0 root ... 1 tip), facing `normal[i]`: a lock or a curl
   * clump of the texture (`rect`). `across` 3 lifts the middle a little so the card has a rounded section, 2 is
   * flat and half the triangles.
   */
  card(
    path: readonly THREE.Vector3[],
    width: (t: number) => number,
    normal: readonly THREE.Vector3[],
    color: THREE.Color,
    rect: Rect,
    opts: { shade?: (t: number) => number; across?: 2 | 3; lift?: number; round?: number; weights?: WeightsFn; w?: readonly number[]; flip?: boolean; rnd?: number; v1?: number } = {},
  ) {
    const n = path.length;
    const base = this.vertexCount;
    const across = opts.across ?? 2;
    const lift = opts.lift ?? 0.2;
    const round = opts.round ?? 0.3;
    const [u0, u1] = opts.flip ? [rect[1], rect[0]] : [rect[0], rect[1]];
    const v1 = lerp(rect[2], rect[3], opts.v1 ?? 1);
    const f = opts.rnd ?? 0;
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1);
      tan.subVectors(path[Math.min(n - 1, i + 1)], path[Math.max(0, i - 1)]).normalize();
      const nm = normal[i];
      side.crossVectors(tan, nm).normalize();
      const w = width(t) * 0.5;
      col.copy(color).multiplyScalar(opts.shade ? opts.shade(t) : 0.8 + 0.25 * t);
      const wts = opts.weights ? opts.weights(t) : opts.w;
      for (let m = 0; m < across; m++) {
        const k = across === 2 ? m * 2 - 1 : m - 1;
        pt.copy(path[i]).addScaledVector(side, k * w).addScaledVector(nm, (1 - k * k) * lift * w);
        // The shading normal leans to the side, so a card reads as a rounded lock.
        nn.copy(nm).addScaledVector(side, k * round).normalize();
        this.vertex({ p: pt, n: nn, u: lerp(u0, u1, (k + 1) / 2), v: lerp(rect[2], v1, t), c: col, t: tan, w: wts, f });
      }
    }
    for (let i = 0; i < n - 1; i++)
      for (let k = 0; k < across - 1; k++) {
        const a = base + i * across + k;
        const d = a + across;
        this.tri(a, a + 1, d + 1);
        this.tri(a, d + 1, d);
      }
  }

  /**
   * A sheet of combed hair: `nu` x `nv` vertices from `at` (position, normal, colour, fade, hair direction),
   * joined into a grid (`closed`: the last column meets the first). Winding does not matter: hair shades by its
   * own normals on both sides.
   */
  sheet(nu: number, nv: number, at: (i: number, j: number) => VertexIn, closed = false) {
    const base = this.vertexCount;
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) this.vertex(at(i, j));
    const cols = closed ? nu : nu - 1;
    for (let j = 0; j < nv - 1; j++)
      for (let i = 0; i < cols; i++) {
        const a = base + j * nu + i;
        const b = base + j * nu + ((i + 1) % nu);
        this.tri(a, b, b + nu);
        this.tri(a, b + nu, a + nu);
      }
  }

  /** A tube along `path`: `segs` vertices around, texture u around the tube, v along it. */
  tube(
    path: readonly THREE.Vector3[],
    radius: (t: number) => number,
    segs: number,
    color: THREE.Color,
    opts: { region?: Region; shade?: (t: number, a: number) => number; weights?: WeightsFn; vRepeat?: number; capEnd?: boolean } = {},
  ) {
    const region = opts.region ?? HAIR_UV.plait;
    const n = path.length;
    const base = this.vertexCount;
    const nrm = new THREE.Vector3();
    const bin = new THREE.Vector3();
    const prev = new THREE.Vector3(0, 0, 1);
    const p = new THREE.Vector3();
    const c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1);
      tan.subVectors(path[Math.min(n - 1, i + 1)], path[Math.max(0, i - 1)]).normalize();
      // Parallel-transported frame.
      nrm.copy(prev).addScaledVector(tan, -prev.dot(tan));
      if (nrm.lengthSq() < 1e-8) nrm.set(1, 0, 0).addScaledVector(tan, -tan.x);
      nrm.normalize();
      prev.copy(nrm);
      bin.crossVectors(tan, nrm);
      const r = radius(t);
      const wts = opts.weights ? opts.weights(t) : undefined;
      for (let s = 0; s < segs; s++) {
        const a = (s / segs) * Math.PI * 2;
        const dx = Math.cos(a);
        const dy = Math.sin(a);
        const o = nrm.clone().multiplyScalar(dx).addScaledVector(bin, dy);
        p.copy(path[i]).addScaledVector(o, r);
        const sh = opts.shade ? opts.shade(t, a) : 0.7 + 0.35 * Math.sin(a + t * 3);
        c.copy(color).multiplyScalar(sh);
        // v runs along the tube unwrapped (the texture repeats in v).
        this.vertex({ p, n: o, u: region[0] + (s / segs) * (region[1] - region[0]), v: t * (opts.vRepeat ?? 1), c, t: tan, w: wts });
      }
    }
    for (let i = 0; i < n - 1; i++)
      for (let s = 0; s < segs; s++) {
        const a = base + i * segs + s;
        const b = base + i * segs + ((s + 1) % segs);
        const c2 = base + (i + 1) * segs + ((s + 1) % segs);
        const d = base + (i + 1) * segs + s;
        this.tri(a, d, c2);
        this.tri(a, c2, b);
      }
    if (opts.capEnd) {
      // Close the far end with a fan to the last path point.
      const ci = this.vertex({ p: path[n - 1], n: tan.clone(), u: region[0], v: 0.5, c: color, t: tan, w: opts.weights ? opts.weights(1) : undefined });
      for (let s = 0; s < segs; s++) this.tri(ci, base + (n - 1) * segs + ((s + 1) % segs), base + (n - 1) * segs + s);
    }
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uvs, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('strand', new THREE.Float32BufferAttribute(this.str, 3));
    g.setAttribute('fade', new THREE.Float32BufferAttribute(this.fad, 1));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.si, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.sw, 4));
    const n = this.vertexCount;
    g.setIndex(n > 65535 ? new THREE.Uint32BufferAttribute(this.idx, 1) : new THREE.Uint16BufferAttribute(this.idx, 1));
    return g;
  }
}
