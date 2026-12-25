import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { Drips, wetPatches } from '../src/world/landmarks/builders/palcirc/runtime';

const pose = (im: THREE.InstancedMesh, i: number) => {
  const m = new THREE.Matrix4();
  im.getMatrixAt(i, m);
  // (a drop at rest is drawn with no length: `decompose` calls that a whole one)
  return { p: new THREE.Vector3().setFromMatrixPosition(m), s: { x: m.elements[0], y: m.elements[5] } };
};

describe('the drips of the Capena Gate', () => {
  it('fall as things fall, thin and short, and leave a ring for a moment only', () => {
    const d = new Drips([{ x: 0, y: 6, z: 0, floor: 0 }], 1);
    const box = new THREE.Box3().setFromBufferAttribute(d.drops.geometry.getAttribute('position') as THREE.BufferAttribute);
    expect(box.max.x - box.min.x).toBeLessThan(0.02);
    let fastest = 0, longest = 0, ringed = 0, last: number | null = null;
    const n = 600, dt = 1 / 60;
    for (let k = 0; k < n; k++) {
      d.update(dt);
      const { p, s } = pose(d.drops, 0);
      if (last !== null && p.y < last) fastest = Math.max(fastest, (last - p.y) / dt);
      last = p.y;
      longest = Math.max(longest, s.y);
      if (pose(d.rings, 0).s.x > 0) ringed++;
      expect(p.y).toBeGreaterThan(-1e-6);
      expect(p.y).toBeLessThanOrEqual(6);
    }
    // Six metres down: 10.8 m/s at the bottom.
    expect(fastest).toBeGreaterThan(9);
    expect(longest).toBeLessThan(0.2);
    expect(ringed).toBeGreaterThan(0);
    expect(ringed / n).toBeLessThan(0.35);
  });

  it('leave wet ground that follows the paving and dries out to nothing at its edge', () => {
    const ground = (x: number, z: number) => 0.1 * x - 0.05 * z;
    const g = wetPatches([[2, 1, 1.5, 1]], ground).geometry;
    const p = g.getAttribute('position'), c = g.getAttribute('color');
    let far = 0;
    for (let i = 0; i < p.count; i++) far = Math.max(far, Math.hypot((p.getX(i) - 2) / 1.5, p.getZ(i) - 1));
    for (let i = 0; i < p.count; i++) {
      expect(p.getY(i) - ground(p.getX(i), p.getZ(i))).toBeCloseTo(0.055, 5);
      if (Math.hypot((p.getX(i) - 2) / 1.5, p.getZ(i) - 1) > far * 0.99) expect(c.getW(i)).toBe(0);
    }
  });
});
