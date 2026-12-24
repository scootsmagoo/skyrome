/**
 * The animals' shapes: `public/models/animals/<kind>.bin`, sculpted and written by `tools/animals/build.mjs` (its header has the
 * format). One file per kind, fetched when the first animal of that kind is made, shared by all of them.
 */
import * as THREE from 'three';
import { freeArray } from '../../gfx/release';

export type AnimalKind = 'ox' | 'mule' | 'dog';

export interface AnimalRig {
  kind: string;
  bones: { name: string; parent: number; at: [number, number, number] }[];
  /** Where a fore and a hind hoof stand (the left ones). */
  feet: { f: number[]; h: number[] };
  mouth: number[];
  collar: number[];
  box: [number[], number[]];
}

export interface AnimalLevel {
  /** The animal alone, and in its harness: the same buffers, more or fewer of the triangles. */
  bare: THREE.BufferGeometry;
  harnessed: THREE.BufferGeometry;
  triangles: number;
}

export interface AnimalAsset {
  rig: AnimalRig;
  levels: AnimalLevel[];
}

interface Header extends AnimalRig {
  lods: { v: number; i: number; bare: number }[];
}

const baseUrl = (import.meta as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/';
const cache = new Map<AnimalKind, Promise<AnimalAsset | null>>();

/** The shapes of a kind; null where they can't be had (a test without a server, no network): the animal stays unseen. */
export function animalAsset(kind: AnimalKind): Promise<AnimalAsset | null> {
  let p = cache.get(kind);
  if (!p) {
    p = load(`${baseUrl}models/animals/${kind}.bin`).catch((err) => {
      if (typeof document !== 'undefined') console.warn(`[animals] ${kind} could not be loaded`, err);
      return null;
    });
    cache.set(kind, p);
  }
  return p;
}

async function load(url: string): Promise<AnimalAsset | null> {
  if (typeof document === 'undefined') return null;
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return decodeAnimal(await gunzip(new Uint8Array(await r.arrayBuffer())));
}

async function gunzip(b: Uint8Array): Promise<Uint8Array> {
  if (b[0] !== 0x1f || b[1] !== 0x8b) return b; // a server that unpacks .gz on the way
  if (typeof DecompressionStream === 'undefined') return (await import('three/examples/jsm/libs/fflate.module.js')).gunzipSync(b);
  return new Uint8Array(await new Response(new Blob([b as BlobPart]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
}

/** Bytes (unzipped) → geometry. */
export function decodeAnimal(b: Uint8Array): AnimalAsset {
  const n = new DataView(b.buffer, b.byteOffset).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(b.subarray(4, 4 + n))) as Header;
  let at = 4 + n;
  const bytes = (count: number, out: Uint8Array | Int8Array, stride: number, o: number) => {
    let p = 0;
    for (let i = 0; i < count; i++) out[i * stride + o] = p = (p + b[at + i]) & 255;
    at += count;
  };
  const words = (count: number, put: (i: number, v: number) => void) => {
    let p = 0;
    for (let i = 0; i < count; i++) {
      const z = b[at + i] | (b[at + count + i] << 8);
      p = (p + ((z >>> 1) ^ (z & 1 ? 0xffff : 0))) & 0xffff;
      put(i, p);
    }
    at += count * 2;
  };
  const [lo, hi] = head.box;
  const centre = new THREE.Vector3((lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2);
  const levels = head.lods.map((l, level): AnimalLevel => {
    const pos = new Float32Array(l.v * 3);
    const nrm = new Int8Array(l.v * 4);
    const uv = new Int16Array(l.v * 2);
    const mask = new Uint8Array(l.v * 4);
    const kindOf = new Uint8Array(l.v * 4);
    const bone = new Uint8Array(l.v * 4);
    const weight = new Uint8Array(l.v * 4);
    for (let j = 0; j < 3; j++) words(l.v, (i, v) => (pos[i * 3 + j] = lo[j] + ((hi[j] - lo[j]) * v) / 65535));
    for (let j = 0; j < 3; j++) bytes(l.v, nrm, 4, j);
    for (let j = 0; j < 2; j++) words(l.v, (i, v) => (uv[i * 2 + j] = v));
    for (let j = 0; j < 4; j++) bytes(l.v, mask, 4, j);
    for (let j = 0; j < 3; j++) bytes(l.v, kindOf, 4, j);
    for (let j = 0; j < 4; j++) bytes(l.v, bone, 4, j);
    for (let j = 0; j < 3; j++) bytes(l.v, weight, 4, j);
    for (let i = 0; i < l.v; i++) weight[i * 4 + 3] = 255 - weight[i * 4] - weight[i * 4 + 1] - weight[i * 4 + 2];
    const idx = new Uint16Array(l.i);
    words(l.i, (i, v) => (idx[i] = v));
    const attrs: Record<string, THREE.BufferAttribute> = {
      position: new THREE.BufferAttribute(pos, 3),
      normal: new THREE.BufferAttribute(nrm, 4, true),
      uv: new THREE.BufferAttribute(uv, 2, true),
      coatMask: new THREE.BufferAttribute(mask, 4, true),
      coatKind: new THREE.BufferAttribute(kindOf, 4, false),
      skinIndex: new THREE.BufferAttribute(bone, 4, false),
      skinWeight: new THREE.BufferAttribute(weight, 4, true),
    };
    const index = new THREE.BufferAttribute(idx, 1);
    // The coarsest shape stays readable: herds pose it once and draw it many times (Herd.ts).
    if (level < head.lods.length - 1) for (const a of [...Object.values(attrs), index]) a.onUpload(freeArray);
    const geo = (count: number) => {
      const g = new THREE.BufferGeometry();
      for (const [k, a] of Object.entries(attrs)) g.setAttribute(k, a);
      g.setIndex(index);
      g.setDrawRange(0, count);
      // Room for a lowered head, a stride and a swishing tail.
      g.boundingSphere = new THREE.Sphere(centre, Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2 + 0.35);
      return g;
    };
    return { bare: geo(l.bare), harnessed: geo(l.i), triangles: l.bare / 3 };
  });
  return { rig: head, levels };
}
