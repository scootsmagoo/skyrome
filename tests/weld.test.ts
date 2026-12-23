/** The faster weld (src/gfx/weld.ts) must give what three.js's gives, to the bit; and the simplifier reads packed attributes as three.js does. */
import * as THREE from 'three';
import { mergeVertices as threes } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { describe, expect, it } from 'vitest';
import { packNormals } from '../src/gfx/release';
import { simplifyByGrid } from '../src/gfx/simplify';
import { mergeVertices } from '../src/gfx/weld';

const plain = (g: THREE.BufferGeometry) => ({
  attributes: Object.entries(g.attributes).map(([k, a]) => [k, a.itemSize, a.normalized, a.array.constructor.name, [...a.array]]),
  index: [g.index!.array.constructor.name, [...g.index!.array]],
  groups: g.groups, name: g.name, user: g.userData, range: g.drawRange, sphere: g.boundingSphere, box: g.boundingBox,
});
const soup = (tris: number, spread: number, seed = 7) => {
  let s = seed;
  const r = () => ((s = Math.imul(s, 48271) % 2147483647) >>> 0) / 4294967296;
  const g = new THREE.BufferGeometry();
  // Few places, a little off each time: some fall within the tolerance, some either side of a step of it, some at -0.
  const p = Float32Array.from({ length: tris * 9 }, () => (Math.floor(r() * 5) - 2) * spread + (r() - 0.5) * 1.5e-4);
  g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(Array.from({ length: tris * 9 }, (_, i) => (i % 3 === 1 ? 1 : -0)), 3));
  g.setAttribute('uv', new THREE.BufferAttribute(Float32Array.from({ length: tris * 6 }, () => Math.floor(r() * 2)), 2));
  return g;
};

describe('welding', () => {
  it('gives three.js\'s geometry to the bit', () => {
    const a = soup(3000, 1.37);
    a.name = 'x';
    a.userData = { weld: 1 };
    a.addGroup(0, 30, 2);
    a.setDrawRange(0, 60);
    a.computeBoundingSphere();
    a.computeBoundingBox();
    const torus = new THREE.TorusKnotGeometry(3, 1, 80, 12);
    const indexed = new THREE.BufferGeometry().copy(torus); // indexed, a plain BufferGeometry
    for (const g of [a, torus, torus.toNonIndexed(), indexed])
      for (const tolerance of [1e-4, 1e-3, 0.05]) {
        const out = mergeVertices(g, tolerance);
        expect(plain(out)).toEqual(plain(threes(g, tolerance)));
        expect(out.getAttribute('position').count).toBeLessThan(g.index ? g.index.count : g.getAttribute('position').count);
      }
  });

  it('takes a big one: 32-bit indices from the 65,536th vertex on', () => {
    for (const n of [65535, 65536, 65539]) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from({ length: n * 3 }, (_, i) => i), 3));
      expect(mergeVertices(g).index!.array.constructor.name).toBe(threes(g).index!.array.constructor.name);
    }
  });

  it('leaves packed or morphed shapes to three.js', () => {
    const g = new THREE.IcosahedronGeometry(2, 3).toNonIndexed();
    packNormals(g);
    expect(plain(mergeVertices(g))).toEqual(plain(threes(g)));
  });
});

it('the simplifier reads packed normals as three.js unpacks them, -128 too', () => {
  const g = new THREE.TorusKnotGeometry(3, 1, 80, 12).toNonIndexed();
  const n = g.getAttribute('normal');
  const packed = new THREE.BufferAttribute(Int8Array.from(n.array, (v, i) => (i % 97 ? Math.round(v * 127) : -128)), 3, true);
  const wide = new THREE.BufferAttribute(Float32Array.from({ length: n.count * 3 }, (_, i) => packed.getComponent(Math.floor(i / 3), i % 3)), 3);
  const [a, b] = [packed, wide].map((nor) => simplifyByGrid(g.clone().setAttribute('normal', nor), [0.6, 0.6, 0.6], { maxRatio: 1 })!);
  expect([...a.getAttribute('position').array]).toEqual([...b.getAttribute('position').array]);
  a.getAttribute('normal').array.forEach((v, i) => expect(v).toBeCloseTo(b.getAttribute('normal').array[i], 5));
});
