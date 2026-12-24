/**
 * Someone who steps into the street gets a coarse body at once, and their proper one with its head over the next frames
 * (RealBody.updateLod, stepRealBuilds): no one frame pays for a whole person.
 */
import { readFileSync } from 'node:fs';
import { beforeAll, beforeEach, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { Rng } from '../../../core/Rng';
import { HumanoidAvatar } from '../HumanoidAvatar';
import { avatarLod } from '../lod';
import { randomAppearance } from '../variants';
import { type RealBody, loadRealBodies, stagedBuilds, stepRealBuilds } from './RealBody';

const root = new URL('../../../../', import.meta.url).pathname;

beforeAll(async () => {
  vi.spyOn(GLTFLoader.prototype, 'loadAsync').mockImplementation(function (this: GLTFLoader, url: string) {
    const buf = readFileSync(`${root}public/${url.replace(/^\//, '')}`);
    return new Promise((res, rej) => this.parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer, '', res, rej));
  });
  vi.spyOn(KTX2Loader.prototype, 'detectSupport').mockReturnThis();
  vi.spyOn(KTX2Loader.prototype, 'loadAsync').mockImplementation(async () => new THREE.CompressedTexture([], 4, 4) as never);
  await loadRealBodies({ capabilities: { getMaxAnisotropy: () => 1 } } as unknown as THREE.WebGLRenderer);
  vi.restoreAllMocks();
}, 60000);

const make = (seed: number, role: string) => {
  const av = new HumanoidAvatar(randomAppearance(new Rng(seed), role as never), { lod: 'auto', startLod: 3 });
  const real = (av as unknown as { real: RealBody }).real;
  return { av, real, step: (av as unknown as { updateLod(): void }).updateLod.bind(av), hair: () => !!av.root.getObjectByName('real:hair') };
};

/** On a busy machine one build counts as a heavy one, and the next waits its turn (BUILD_INTERVAL_MS): let that pass. */
const turn = () => new Promise((r) => setTimeout(r, 150));
beforeEach(turn);

it('waits in the coarse body, then has body and head together', () => {
  const dist = vi.spyOn(avatarLod, 'distance').mockReturnValue(30);
  const { step, hair, real } = make(11, 'plebeian-woman');
  expect([real.currentLod, hair()]).toEqual([3, false]);
  step();
  expect(real.currentLod).toBe(3);
  let turns = 0;
  while (stagedBuilds() > 0 && turns++ < 100) {
    expect(real.currentLod).toBe(3); // (never half made)
    stepRealBuilds(0); // one stage
    step();
  }
  expect(turns).toBeGreaterThan(5);
  expect([real.currentLod, hair()]).toEqual([2, true]);
  dist.mockRestore();
});

it('is whole at once when the player is near, and stays as cheap as it was when he is far', () => {
  const dist = vi.spyOn(avatarLod, 'distance').mockReturnValue(5);
  const near = make(12, 'merchant');
  near.step();
  expect(near.real.currentLod).toBeLessThan(2);
  dist.mockReturnValue(80);
  const far = make(13, 'plebeian-man');
  far.step();
  while (stagedBuilds() > 0) stepRealBuilds(50);
  far.step();
  expect([far.real.currentLod, far.hair()]).toEqual([3, false]);
  dist.mockRestore();
});

it('builds a soldier once, not again when his helmet is made', async () => {
  const dist = vi.spyOn(avatarLod, 'distance').mockReturnValue(30);
  const a = make(14, 'urban-cohort');
  a.step();
  while (stagedBuilds() > 0) stepRealBuilds(50);
  a.step();
  const g = a.av.mesh.geometry;
  await turn();
  const b = make(14, 'urban-cohort'); // the same body, his own head
  b.step();
  while (stagedBuilds() > 0) stepRealBuilds(50);
  b.step();
  expect(b.av.mesh.geometry).toBe(g);
  dist.mockRestore();
});
