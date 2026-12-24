/** Repeated vertices shared (gfx/shareVertices.ts), and the static batches that hold the result (world/city/batches.ts). */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { shareVertices } from '../src/gfx/shareVertices';
import { packNormals } from '../src/gfx/release';
import { Batch } from '../src/world/city/batches';

/** What is drawn: every attribute, corner by corner. */
const corners = (g: THREE.BufferGeometry, from = 0, count = g.index ? g.index.count : g.getAttribute('position').count) => {
  const out: number[] = [];
  for (let i = from; i < from + count; i++) {
    const v = g.index ? g.index.getX(i) : i;
    for (const k of ['position', 'normal', 'uv']) {
      const a = g.getAttribute(k) as THREE.BufferAttribute;
      for (let c = 0; c < a.itemSize; c++) out.push(a.array[v * a.itemSize + c]);
    }
  }
  return out;
};
const flat = (g: THREE.BufferGeometry) => {
  const f = g.index ? g.toNonIndexed() : g;
  packNormals(f);
  return f;
};

describe('shareVertices', () => {
  it('draws the same corners from fewer vertices', () => {
    for (const make of [() => new THREE.BoxGeometry(1, 2, 3), () => new THREE.CylinderGeometry(1, 0.8, 4, 12, 3), () => new THREE.SphereGeometry(1, 9, 7)]) {
      const g = flat(make());
      const was = corners(g);
      const n = g.getAttribute('position').count;
      shareVertices(g);
      expect(g.getAttribute('position').count).toBeLessThan(n * 0.7);
      expect(g.getAttribute('normal').normalized).toBe(true);
      expect(corners(g)).toEqual(was);
    }
  });

  it('keeps apart what differs in one attribute only, and leaves an indexed geometry alone', () => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, 0, 0, 0, 0, 0], 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array([0, 127, 0, 0, 126, 0, 0, 127, 0]), 3, true));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 0, 0, 0, 1], 2));
    expect(shareVertices(g).getAttribute('position').count).toBe(3);
    const box = new THREE.BoxGeometry();
    const pos = box.getAttribute('position');
    expect(shareVertices(box).getAttribute('position')).toBe(pos);
  });
});

describe('Batch', () => {
  it('holds every geometry whole while others come and go, the arrays grow and shrink', () => {
    const b = new Batch(new THREE.MeshStandardMaterial(), true, 't', 32, 2);
    const drawn = (geom: number) => {
      const r = b.mesh.getGeometryRangeAt(geom)!;
      return corners(b.mesh.geometry, r.start, r.count);
    };
    const live = new Map<number, { ref: ReturnType<Batch['add']>; was: number[] }>();
    let k = 0;
    const put = (g: THREE.BufferGeometry) => {
      const f = flat(g);
      const was = corners(f);
      live.set(k++, { ref: b.add(f), was });
    };
    for (let i = 0; i < 12; i++) put(new THREE.CylinderGeometry(1, 1 + i, 4, 5 + i, 2));
    for (const i of [1, 3, 4, 5, 6, 8, 9]) {
      b.remove(live.get(i)!.ref);
      live.delete(i);
    }
    put(new THREE.BoxGeometry(5, 5, 5));
    for (const { ref, was } of live.values()) expect(drawn(ref.geom)).toEqual(was);
    const cap = b.capacity;
    for (let i = 0; i < 20; i++) put(new THREE.SphereGeometry(1 + i, 12, 8));
    expect(b.capacity).toBeGreaterThan(cap);
    for (const i of [...live.keys()].slice(3)) {
      b.remove(live.get(i)!.ref);
      live.delete(i);
    }
    expect(b.trim()).toBe(true);
    for (const { ref, was } of live.values()) expect(drawn(ref.geom)).toEqual(was);
    b.finish();
    expect(b.capacity).toBe(b.liveVertices);
    expect(b.mesh.geometry.index!.count).toBe([...live.values()].reduce((n, l) => n + l.was.length / 8, 0));
    for (const { ref, was } of live.values()) expect(drawn(ref.geom)).toEqual(was);
    // Uploaded, the arrays go; the draw list still needs the size of an index entry.
    const { attributes, index } = b.mesh.geometry;
    for (const a of [...Object.values(attributes), index!]) (a as unknown as { onUploadCallback(): void }).onUploadCallback();
    expect(attributes.position.array).toBeNull();
    const cam = new THREE.PerspectiveCamera(90, 1, 0.1, 1000);
    cam.position.z = 100;
    cam.updateMatrixWorld();
    b.mesh.onBeforeRender({} as never, new THREE.Object3D() as never, cam, b.mesh.geometry, b.mesh.material as THREE.Material, null as never);
    const m = b.mesh as unknown as { _multiDrawCount: number; _multiDrawStarts: Int32Array; _multiDrawBytesPerElement: number };
    expect(m._multiDrawCount).toBe(live.size);
    expect(m._multiDrawBytesPerElement).toBe(2);
    expect(m._multiDrawStarts[1]).toBe(2 * (b.mesh.getGeometryRangeAt([...live.values()][1].ref.geom)!.start));
  });
});
