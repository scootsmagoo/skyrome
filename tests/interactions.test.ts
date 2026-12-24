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
    physics: { raycast: () => null },
    player: { viewMode: 'first', root: { position: new THREE.Vector3() } },
    events: { emit: () => {} },
  };
  const it = new Interactions(game as unknown as Game);
  const put = (id: string, x: number, z: number, common = false) => {
    const p = new THREE.Vector3(x, 1.6, z);
    it.add({ id, common, reach: 3, position: () => p, verb: () => 'Talk', label: () => id, interact: () => used.push(id) } as Interactable);
  };
  return { it, put, used };
}

describe('what the prompt picks', () => {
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
