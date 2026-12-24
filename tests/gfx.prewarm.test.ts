/** The first arrival's prewarm (gfx/prewarm.ts): it once compiled every program for the canvas and without the sky's light, so none was used. */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import type { Game } from '../src/core/Game';
import { compileScene, lookRound, prewarmArrival } from '../src/gfx/prewarm';

function fake() {
  const scene = new THREE.Scene();
  const target = { hdr: true } as unknown as THREE.WebGLRenderTarget;
  const log: string[] = [];
  let bound: unknown = null;
  const camera = new THREE.PerspectiveCamera();
  const yaws: number[] = [];
  const renderer = {
    info: { programs: [] },
    properties: { get: () => ({}) },
    initTexture() {},
    getRenderTarget: () => bound,
    setRenderTarget: (t: unknown) => void (bound = t),
    compile: () => void log.push(`compile ${bound === target ? 'picture' : 'canvas'} ${scene.environment ? 'lit' : 'dark'}`),
  };
  const game = {
    scene, camera, renderer,
    post: { sceneTarget: target },
    stepFrames: (n: number, dt = 1 / 60) => {
      for (let i = 0; i < n; i++) log.push(dt > 0 ? 'step' : 'still');
      scene.environment = new THREE.Texture();
    },
    renderFrame: () => void yaws.push(Math.round((new THREE.Euler().setFromQuaternion(camera.quaternion, 'YXZ').y * 180) / Math.PI)),
  } as unknown as Game;
  return { game, log, yaws, camera, bound: () => bound };
}

describe('prewarm', () => {
  it('compiles for the target the scene is drawn into, once the first frames have lit it', async () => {
    const f = fake();
    await prewarmArrival(f.game, { maxMs: 50 });
    // The still frame first: systems set up lazily (the arena's no-go) before a fixed step places the crowd.
    expect(f.log).toEqual(['still', 'step', 'step', 'compile picture lit']);
    expect(f.bound()).toBeNull();
    expect(f.yaws.length).toBe(3);
  });

  it('compiles for the canvas when post-processing is off', () => {
    const f = fake();
    (f.game as unknown as { post: unknown }).post = { sceneTarget: null };
    compileScene(f.game);
    expect(f.log).toEqual(['compile canvas dark']);
  });

  it('looks the other three ways and leaves the camera as it was', async () => {
    const f = fake();
    f.camera.rotation.set(0, 0.3, 0);
    const was = f.camera.quaternion.clone();
    await lookRound(f.game);
    expect(f.yaws.map((y) => (y + 360) % 360).sort((a, b) => a - b)).toEqual([107, 197, 287]);
    expect(f.camera.quaternion.equals(was)).toBe(true);
  });
});
