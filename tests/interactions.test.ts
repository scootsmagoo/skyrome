import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { Game } from '../src/core/Game';
import { Interactions, type Interactable } from '../src/interaction/Interactions';

/** The player at the origin looks along −z; `press` is the Interact action. */
function setup() {
  const camera = new THREE.PerspectiveCamera();
  camera.position.set(0, 1.6, 0);
  camera.updateMatrixWorld(true);
  const used: string[] = [];
  const game = {
    camera,
    input: { enabled: true, pressed: () => true },
    physics: { raycast: (() => null) as (...a: any[]) => unknown },
    player: { viewMode: 'first', root: { position: new THREE.Vector3() } },
    events: { emit: () => {} },
  };
  const it = new Interactions(game as unknown as Game);
  const put = (id: string, x: number, z: number, common = false) => {
    const p = new THREE.Vector3(x, 1.6, z);
    it.add({ id, common, reach: 3, position: () => p, verb: () => 'Talk', label: () => id, interact: () => used.push(id) } as Interactable);
  };
  return { it, put, used, game };
}

describe('what the prompt picks', () => {
  it('nothing the camera sees over a wall that the player cannot reach through it', () => {
    const w = setup();
    const wall = { z: -1, top: 1.8 };
    // A wall across the way, as high as the player; the camera stands behind and above.
    w.game.physics.raycast = (o: THREE.Vector3, d: THREE.Vector3, max: number) => {
      const t = (wall.z - o.z) / d.z;
      return t > 0 && t < max && o.y + d.y * t < wall.top ? { distance: t } : null;
    };
    w.game.player.viewMode = 'third';
    w.game.camera.position.set(0, 3, 2);
    w.game.camera.lookAt(0, 1.2, -1.8);
    w.game.camera.updateMatrixWorld(true);
    w.put('box', 0, -1.8);
    w.it.lateUpdate();
    expect(w.used).toEqual([]);
    wall.top = 1;
    w.it.lateUpdate();
    expect(w.used).toEqual(['box']);
  });
  it('a named person in a queue, not the stranger under the crosshair', () => {
    const w = setup();
    w.put('stranger', 0, -1.5, true);
    w.put('curator', 0.8, -2.2);
    w.it.lateUpdate();
    expect(w.used).toEqual(['curator']);
  });
  it('among strangers, the one under the crosshair; and one the player has turned away from is out of it', () => {
    const w = setup();
    w.put('left', -0.9, -2, true);
    w.put('ahead', 0, -2, true);
    w.put('curator', 0, 2);
    w.it.lateUpdate();
    expect(w.used).toEqual(['ahead']);
  });
});
