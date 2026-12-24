/** The bounds and clones of src/gfx/fastGeometry.ts are three.js's own. */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';

const slow = { box: THREE.Box3.prototype.setFromBufferAttribute, sphere: THREE.BufferGeometry.prototype.computeBoundingSphere };
const { installFastGeometry } = await import('../src/gfx/fastGeometry');

describe('fast geometry', () => {
  it('gives the same boxes and spheres', () => {
    const shapes = [new THREE.TorusKnotGeometry(3, 0.7, 40, 7).translate(100.3, -7, 33), new THREE.BoxGeometry(1, 0, 3), new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([], 3))];
    const want = shapes.map((g) => {
      const box = slow.box.call(new THREE.Box3(), g.getAttribute('position') as THREE.BufferAttribute);
      slow.sphere.call(g);
      const sphere = g.boundingSphere!.clone();
      g.boundingSphere = null;
      return { box, sphere };
    });
    installFastGeometry();
    expect(THREE.BufferGeometry.prototype.computeBoundingSphere).not.toBe(slow.sphere);
    shapes.forEach((g, i) => {
      g.computeBoundingBox();
      g.computeBoundingSphere();
      expect(g.boundingBox).toEqual(want[i].box);
      expect(g.boundingSphere).toEqual(want[i].sphere);
    });
  });

  it('clones a primitive whole, and apart from the original', () => {
    installFastGeometry();
    const g = new THREE.CylinderGeometry(1, 2, 3, 7);
    g.userData.k = 1;
    const c = g.clone();
    expect(c).toBeInstanceOf(THREE.CylinderGeometry);
    expect(c.type).toBe('CylinderGeometry');
    expect(c.parameters).toEqual(g.parameters);
    expect(c.getAttribute('position').array).toEqual(g.getAttribute('position').array);
    expect(c.index!.array).toEqual(g.index!.array);
    expect(c.groups).toEqual(g.groups);
    c.translate(1, 0, 0);
    expect(c.getAttribute('position').array).not.toEqual(g.getAttribute('position').array);
  });
});
