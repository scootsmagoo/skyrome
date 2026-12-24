/**
 * One vertex where a geometry repeats it. The builders merge their parts without an index, so a flat
 * quad arrives as six vertices and every ring of a column twice over: half of what the static batches
 * held was the same vertex again. `shareVertices` gives such a geometry an index and drops the repeats.
 * Only vertices equal to the last bit in every attribute are shared, so what is drawn does not change by
 * a pixel; the GPU keeps about a third less and transforms half as many vertices.
 */
import * as THREE from 'three';

/** Open addressing, kept between calls: vertex + 1 where one was put. */
let table = new Uint32Array(1 << 12);
let first = new Uint32Array(1 << 11);

/** The attribute's bytes as 32-bit words, `per` to a vertex (narrow types packed), or null where it cannot be read so. */
function words(a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute): { w: Int32Array; per: number } | null {
  const arr = a.array as THREE.TypedArray | null;
  if (!arr || (a as unknown as { isInterleavedBufferAttribute?: boolean }).isInterleavedBufferAttribute || arr.length !== a.count * a.itemSize) return null;
  if (arr.BYTES_PER_ELEMENT === 4) return { w: new Int32Array(arr.buffer, arr.byteOffset, arr.length), per: a.itemSize };
  if (arr.BYTES_PER_ELEMENT !== 1 || a.itemSize > 4) return null;
  const s = a.itemSize;
  const w = new Int32Array(a.count);
  for (let i = 0, o = 0; i < w.length; i++) {
    let v = 0;
    for (let k = 0; k < s; k++) v = (v << 8) | (arr[o++] & 255);
    w[i] = v;
  }
  return { w, per: 1 };
}

/** Index `g` in place (its attributes are replaced). A geometry that has an index already, or an attribute this cannot read, gets a plain one at most. */
export function shareVertices(g: THREE.BufferGeometry): THREE.BufferGeometry {
  if (g.index) return g;
  const names = Object.keys(g.attributes);
  const n = g.getAttribute('position').count;
  const cols = names.map((k) => words(g.attributes[k]));
  const index = new Uint32Array(n);
  let m = n;
  if (cols.some((c) => !c)) for (let i = 0; i < n; i++) index[i] = i;
  else {
    const all = cols as { w: Int32Array; per: number }[];
    let size = 16;
    while (size < n * 2) size *= 2;
    if (table.length < size) table = new Uint32Array(size);
    else table.fill(0, 0, size);
    if (first.length < n) first = new Uint32Array(size >> 1);
    const mask = size - 1;
    m = 0;
    for (let i = 0; i < n; i++) {
      let h = 0;
      for (let c = 0; c < all.length; c++) {
        const { w, per } = all[c];
        for (let j = i * per, e = j + per; j < e; j++) {
          h = Math.imul(h ^ w[j], 0x5bd1e995);
          h ^= h >>> 15;
        }
      }
      let s = h & mask;
      for (;;) {
        const t = table[s];
        if (t === 0) {
          first[m] = i;
          index[i] = m;
          table[s] = ++m;
          break;
        }
        const o = first[t - 1];
        let same = true;
        for (let c = 0; same && c < all.length; c++) {
          const { w, per } = all[c];
          for (let k = 0; k < per; k++) if (w[o * per + k] !== w[i * per + k]) { same = false; break; }
        }
        if (same) {
          index[i] = t - 1;
          break;
        }
        s = (s + 1) & mask;
      }
    }
    if (m < n) {
      for (const k of names) {
        const a = g.attributes[k] as THREE.BufferAttribute;
        const { itemSize } = a;
        const src = a.array;
        const to = new (src.constructor as new (n: number) => THREE.TypedArray)(m * itemSize);
        for (let v = 0, d = 0; v < m; v++) for (let j = first[v] * itemSize, e = j + itemSize; j < e; j++) to[d++] = src[j];
        g.setAttribute(k, new THREE.BufferAttribute(to, itemSize, a.normalized));
      }
    }
  }
  g.setIndex(new THREE.BufferAttribute(index, 1));
  return g;
}
