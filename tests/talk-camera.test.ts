/** The camera of a conversation: the speaker is seen past the player's shoulder, never through a wall or a head. */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { TalkCamera, talkSpot } from '../src/player/TalkCamera';

const feet = { x: 0, y: 0, z: 0 };
const face = { x: 0, y: 1.6, z: -2 };

describe('talkSpot', () => {
  it('stands behind the right shoulder of somebody looking at the speaker', () => {
    const s = talkSpot(feet, face, 1, () => true)!;
    expect(s.z).toBeGreaterThan(0.5); // behind (they look to -z)
    expect(s.x).toBeGreaterThan(0.5); // right of somebody looking to -z is +x
  });
  it('sees the face past the player: 15 degrees and more between the two', () => {
    for (const d of [1.2, 2, 3]) {
      const s = talkSpot(feet, { ...face, z: -d }, 1, () => true)!;
      const toFace = Math.atan2(0 - s.x, -d - s.z);
      const toHead = Math.atan2(0 - s.x, 0 - s.z);
      const off = Math.abs(Math.atan2(Math.sin(toHead - toFace), Math.cos(toHead - toFace)));
      expect(THREE.MathUtils.radToDeg(off), `${d} m`).toBeGreaterThan(15);
    }
  });
  it('takes the other shoulder when a wall is on the right, comes closer when one is behind, gives up in a cupboard', () => {
    const wallRight = (_a: { x: number }, b: { x: number }) => b.x < 0.3;
    expect(talkSpot(feet, face, 1, wallRight)!.x).toBeLessThan(0);
    const wallBehind = (_a: { z: number }, b: { z: number }) => b.z < 0.8;
    expect(talkSpot(feet, face, 1, wallBehind)!.z).toBeLessThan(0.8);
    expect(talkSpot(feet, face, 1, () => false)).toBeNull();
  });
  it('goes to the other shoulder when somebody stands in the picture, and makes do when they are everywhere', () => {
    const onTheRight = (a: { x: number }) => a.x > 0;
    expect(talkSpot(feet, face, 1, () => true, onTheRight)!.x).toBeLessThan(0);
    expect(talkSpot(feet, face, 1, () => true, () => true)).toEqual(talkSpot(feet, face, 1, () => true));
  });
});

describe('TalkCamera', () => {
  function world(viewMode: 'first' | 'third' = 'third') {
    const camera = new THREE.PerspectiveCamera(60, 16 / 9);
    const game = {
      camera,
      dialogue: { view: null as { npcId: string; speaker: string } | null },
      actors: { get: (id: string) => ({ npc: { position: new THREE.Vector3(0, 0, -2), avatar: null }, far: { position: new THREE.Vector3(0, 0, -30), avatar: null } })[id] },
      physics: { raycast: () => null },
      getSystem: () => undefined,
    };
    const player = { position: new THREE.Vector3(), root: new THREE.Object3D(), viewMode, eyeHeight: 1.6, avatar: null, heading: 0, turnToward(h: number, rate: number, dt: number) { this.heading += Math.sign(h - this.heading) * Math.min(Math.abs(h - this.heading), rate * dt); } };
    const talk = new TalkCamera(game as never, player as never);
    const frames = (n: number) => {
      for (let i = 0; i < n; i++) {
        // What CameraRig does first, every frame: behind the player, looking north.
        camera.position.set(0.42, 1.55, 3.5);
        camera.rotation.set(0, 0, 0);
        talk.lateUpdate(1 / 60);
      }
      camera.updateMatrixWorld();
    };
    const seen = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).project(camera);
    return { camera, game, player, frames, seen };
  }
  it('puts the face in the upper half, near the middle, and gives the view back afterwards', () => {
    const w = world();
    w.game.dialogue.view = { npcId: 'npc', speaker: 'npc' };
    w.frames(90);
    const f = w.seen(0, 1.6, -2);
    expect(Math.abs(f.x)).toBeLessThan(0.1);
    expect(f.y).toBeGreaterThan(0.1);
    expect(f.y).toBeLessThan(0.6);
    w.game.dialogue.view = null;
    w.frames(60);
    expect(w.camera.position.z).toBeCloseTo(3.5);
    expect(w.camera.rotation.y).toBeCloseTo(0);
  });
  it('keeps a bystander out of the picture, turns the player round, and lights the speaker only while they talk', () => {
    const w = world();
    const by = { id: 'by', position: new THREE.Vector3(0.7, 0, 0.5) };
    const lit: boolean[] = [];
    Object.assign(w.game.actors, { all: () => [{ id: 'npc', position: new THREE.Vector3(0, 0, -2) }, by] });
    Object.assign(w.game, { lights: { request: () => ({ setPosition() {}, setEnabled: (on: boolean) => lit.push(on) }) } });
    w.game.dialogue.view = { npcId: 'npc', speaker: 'npc' };
    w.frames(90);
    expect(w.camera.position.x).toBeLessThan(-0.2);
    expect(Math.abs(w.player.root.rotation.y)).toBeCloseTo(Math.PI);
    expect(lit.at(-1)).toBe(true);
    w.game.dialogue.view = null;
    w.frames(2);
    expect(lit.at(-1)).toBe(false);
  });
  it('leaves the eye where it is in first person, and leaves a far voice alone', () => {
    const w = world('first');
    w.game.dialogue.view = { npcId: 'npc', speaker: 'npc' };
    w.frames(90);
    expect(w.camera.position.z).toBeCloseTo(3.5);
    const v = world();
    v.game.dialogue.view = { npcId: 'far', speaker: 'npc' };
    v.frames(90);
    expect(v.camera.position.z).toBeCloseTo(3.5);
  });
});
