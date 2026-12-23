/**
 * three.js's `mergeVertices` with the same result to the bit, but a table of numbers in place of a string a
 * vertex: the landmarks' shapes are welded while the loading screen waits.
 */
import * as THREE from 'three';
import { mergeVertices as threeMergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

type Floats = THREE.BufferAttribute & { array: Float32Array };
const plain = (a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute): a is Floats =>
  !(a as unknown as { isInterleavedBufferAttribute?: boolean }).isInterleavedBufferAttribute && a.array instanceof Float32Array && !a.normalized && a.array.length >= a.count * a.itemSize;

export function mergeVertices(geometry: THREE.BufferGeometry, tolerance = 1e-4): THREE.BufferGeometry {
  const names = Object.keys(geometry.attributes);
  const attrs = names.map((n) => geometry.attributes[n]);
  if (geometry.constructor !== THREE.BufferGeometry || Object.keys(geometry.morphAttributes).length || !geometry.getAttribute('position') || !attrs.every(plain)) return threeMergeVertices(geometry, tolerance);
  const from = attrs as Floats[];
  const width = from.reduce((n, a) => n + a.itemSize, 0);
  const ix = geometry.index?.array as ArrayLike<number> | undefined;
  const count = ix ? geometry.index!.count : geometry.getAttribute('position').count;

  tolerance = Math.max(tolerance, Number.EPSILON);
  const mult = Math.pow(10, Math.log10(1 / tolerance));
  const add = tolerance * 0.5 * mult;
  let size = 16;
  while (size < count * 2) size *= 2;
  /** Open addressing: new vertex + 1. */
  const table = new Uint32Array(size);
  /** The rounded values of each new vertex, and which old one it is. */
  const keys = new Float64Array(count * width);
  const first = new Uint32Array(count);
  const index = new Uint32Array(count);
  let n = 0;
  for (let i = 0; i < count; i++) {
    const v = ix ? ix[i] : i;
    // Written where the next new vertex would go; it stays there only if it is one.
    const o = n * width;
    let k = o;
    let h = 0;
    for (const a of from) {
      const { array, itemSize } = a;
      for (let j = v * itemSize, e = j + itemSize; j < e; j++) {
        const q = Math.trunc(array[j] * mult + add);
        if (q !== q) return threeMergeVertices(geometry, tolerance);
        keys[k++] = q;
        h = Math.imul(h ^ q, 0x5bd1e995);
        h ^= h >>> 15;
      }
    }
    let s = h & (size - 1);
    for (;;) {
      const t = table[s];
      if (t === 0) {
        table[s] = n + 1;
        first[n] = v;
        index[i] = n++;
        break;
      }
      const p = (t - 1) * width;
      let j = 0;
      while (j < width && keys[p + j] === keys[o + j]) j++;
      if (j === width) {
        index[i] = t - 1;
        break;
      }
      s = (s + 1) & (size - 1);
    }
  }

  // As geometry.clone() does, less the copies of the arrays that are replaced here.
  const out = new THREE.BufferGeometry();
  out.name = geometry.name;
  from.forEach((a, m) => {
    const { array, itemSize } = a;
    const to = new Float32Array(n * itemSize);
    for (let i = 0; i < n; i++) for (let j = 0, v = first[i] * itemSize, w = i * itemSize; j < itemSize; j++) to[w + j] = array[v + j];
    out.setAttribute(names[m], new THREE.BufferAttribute(to, itemSize, a.normalized));
  });
  out.setIndex(new THREE.BufferAttribute(n > 65535 ? index : Uint16Array.from(index), 1));
  for (const g of geometry.groups) out.addGroup(g.start, g.count, g.materialIndex);
  if (geometry.boundingBox) out.boundingBox = geometry.boundingBox.clone();
  if (geometry.boundingSphere) out.boundingSphere = geometry.boundingSphere.clone();
  out.drawRange.start = geometry.drawRange.start;
  out.drawRange.count = geometry.drawRange.count;
  out.userData = geometry.userData;
  return out;
}
