/** The MeshBuilder's one-pass parts (src/gfx/meshPart.ts) are the long way's, number for number. */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { transformedPart } from '../src/gfx/meshPart';
import { boxProjectUVs } from '../src/gfx/uv';

const long = (geometry: THREE.BufferGeometry, m: THREE.Matrix4 | undefined, box: number | null) => {
  const g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
  if (m) g.applyMatrix4(m);
  return box === null ? g : boxProjectUVs(g, box);
};

describe('transformedPart', () => {
  const shapes: Record<string, THREE.BufferGeometry> = {
    box: new THREE.BoxGeometry(2, 3, 0.4),
    column: new THREE.CylinderGeometry(0.4, 0.5, 6, 13, 3),
    ball: new THREE.SphereGeometry(1, 9, 7),
    plain: new THREE.TorusGeometry(2, 0.3, 5, 11).toNonIndexed(),
    flat: new THREE.PlaneGeometry(0, 1),
  };
  const matrices = {
    none: undefined,
    turned: new THREE.Matrix4().compose(new THREE.Vector3(103.3, -4.2, 871.7), new THREE.Quaternion().setFromEuler(new THREE.Euler(0.3, 1.1, -0.7)), new THREE.Vector3(1.4, 0.3, 2)),
    mirrored: new THREE.Matrix4().makeScale(-1, 1, 1),
    squashed: new THREE.Matrix4().makeScale(1, 0, 1),
  };

  it('moves, spells out and box-projects like the long way', () => {
    for (const [s, g] of Object.entries(shapes))
      for (const [k, m] of Object.entries(matrices))
        for (const box of [null, 2, 0.7]) {
          const a = transformedPart(g, m, box)!, b = long(g, m, box);
          for (const name of ['position', 'normal', 'uv']) expect(a.getAttribute(name).array, `${s} ${k} ${box} ${name}`).toEqual(b.getAttribute(name).array);
        }
  });

  it('leaves the source alone and hands odd geometry back', () => {
    const g = new THREE.BoxGeometry(1, 1, 1), before = g.getAttribute('position').array.slice();
    transformedPart(g, matrices.turned, 2);
    expect(g.getAttribute('position').array).toEqual(before);
    const bare = new THREE.BoxGeometry(1, 1, 1);
    bare.deleteAttribute('normal');
    expect(transformedPart(bare, undefined, 2)).toBeNull();
    const packed = new THREE.BoxGeometry(1, 1, 1);
    packed.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(72), 3, true));
    expect(transformedPart(packed, undefined, 2)).toBeNull();
  });
});
