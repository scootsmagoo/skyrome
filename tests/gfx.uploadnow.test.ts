/** Phones: what waits for its first draw is sent to the GPU while loading, once, and its arrays are let go (world/city/uploadNow.ts). */
import * as THREE from 'three';
import { expect, it } from 'vitest';
import type { Game } from '../src/core/Game';
import { releaseGeometryAfterUpload } from '../src/gfx/release';
import { uploadWaitingNow, waits } from '../src/world/city/uploadNow';

/** A renderer that does what three.js does with a drawn mesh's arrays, and notes the materials it was given. */
function fakeGame() {
  const drawn: THREE.Material[] = [];
  const renderer = {
    shadowMap: { autoUpdate: true, needsUpdate: true }, xr: { enabled: false }, getRenderTarget: () => null, setRenderTarget: () => {},
    render: (scene: THREE.Scene) => scene.traverseVisible((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      expect(m.geometry.drawRange.count).toBe(3);
      drawn.push(m.material as THREE.Material);
      for (const a of [...Object.values(m.geometry.attributes), m.geometry.index]) if (a) (a as THREE.BufferAttribute).onUploadCallback();
    }),
  };
  return { drawn, game: { renderer, scene: new THREE.Scene() } as unknown as Game };
}

it('sends hidden levels of detail up and frees them, and nothing else', async () => {
  const { game, drawn } = fakeGame();
  const own = new THREE.MeshStandardMaterial();
  const far = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 12), own), hidden = new THREE.Group();
  hidden.visible = false;
  hidden.add(far, new THREE.Mesh(far.geometry, own));
  const live = new THREE.Mesh(new THREE.BoxGeometry(), own); // not marked: it may be edited yet
  game.scene.add(hidden, live);
  releaseGeometryAfterUpload(far.geometry);
  expect(waits(far.geometry)).toBe(true);

  expect(await uploadWaitingNow(game)).toBe(1);
  expect(waits(far.geometry)).toBe(false);
  expect(far.geometry.getAttribute('position').array).toBeNull();
  expect(live.geometry.getAttribute('position').array).toBeTruthy();
  // Drawn once, by a stand-in: the mesh's own material would compile a program for a light it is never seen in.
  expect(drawn).toHaveLength(1);
  expect(drawn[0]).not.toBe(own);
  expect(far.geometry.drawRange.count).toBe(Infinity);
  expect([hidden.visible, far.parent]).toEqual([false, hidden]);
  expect(await uploadWaitingNow(game)).toBe(0);
});
