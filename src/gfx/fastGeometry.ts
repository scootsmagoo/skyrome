/**
 * three.js's bounds and clones without a call per vertex, for the plain float positions nearly all of the city has. Same
 * numbers; installed once, on import (MeshBuilder). Every part, piece and twin the boot and the streaming make has its box
 * and sphere computed, some of them three times, and `new BoxGeometry().clone()` first built the default box it then
 * overwrote.
 */
import * as THREE from 'three';

const plain = (a: unknown): a is THREE.BufferAttribute & { array: Float32Array } => {
  const b = a as THREE.BufferAttribute & { isBufferAttribute?: boolean };
  return b?.isBufferAttribute === true && b.itemSize === 3 && !b.normalized && b.array instanceof Float32Array;
};

let installed = false;

export function installFastGeometry() {
  if (installed) return;
  installed = true;

  const slowBox = THREE.Box3.prototype.setFromBufferAttribute;
  THREE.Box3.prototype.setFromBufferAttribute = function (this: THREE.Box3, attribute: THREE.BufferAttribute) {
    if (!plain(attribute)) return slowBox.call(this, attribute) as THREE.Box3;
    const a = attribute.array, n = attribute.count * 3;
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    for (let i = 0; i < n; i += 3) {
      const x = a[i], y = a[i + 1], z = a[i + 2];
      // (Math.min, not a comparison: a NaN must still show, three.js warns of it.)
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      z0 = Math.min(z0, z);
      x1 = Math.max(x1, x);
      y1 = Math.max(y1, y);
      z1 = Math.max(z1, z);
    }
    this.min.set(x0, y0, z0);
    this.max.set(x1, y1, z1);
    return this;
  } as typeof slowBox;

  const slowSphere = THREE.BufferGeometry.prototype.computeBoundingSphere;
  const box = new THREE.Box3();
  THREE.BufferGeometry.prototype.computeBoundingSphere = function (this: THREE.BufferGeometry) {
    const position = this.attributes.position;
    if (!plain(position) || this.morphAttributes.position) return slowSphere.call(this);
    const sphere = (this.boundingSphere ??= new THREE.Sphere());
    box.setFromBufferAttribute(position).getCenter(sphere.center);
    const { x, y, z } = sphere.center;
    const a = position.array, n = position.count * 3;
    let r = 0;
    for (let i = 0; i < n; i += 3) {
      const dx = x - a[i], dy = y - a[i + 1], dz = z - a[i + 2];
      r = Math.max(r, dx * dx + dy * dy + dz * dz);
    }
    sphere.radius = Math.sqrt(r);
    if (Number.isNaN(sphere.radius)) slowSphere.call(this); // (its warning)
  };

  const slowClone = THREE.BufferGeometry.prototype.clone;
  const copy = THREE.BufferGeometry.prototype.copy;
  THREE.BufferGeometry.prototype.clone = function (this: THREE.BufferGeometry) {
    const parameters = (this as { parameters?: object }).parameters;
    if (!parameters) return slowClone.call(this);
    // A primitive (box, cylinder, lathe…): an object of its own kind, without building the default one first.
    const g = new THREE.BufferGeometry();
    Object.setPrototypeOf(g, Object.getPrototypeOf(this));
    (g as { type: string }).type = this.type;
    copy.call(g, this);
    (g as { parameters?: object }).parameters = { ...parameters };
    return g;
  } as typeof slowClone;
}
