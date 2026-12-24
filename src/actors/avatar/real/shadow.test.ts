/**
 * The clothes cast shadows whenever the body does: the skin under them is cut away, so without them
 * someone in a cloak threw the shadow of a ring.
 */
import { readFileSync } from 'node:fs';
import { beforeAll, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { Rng } from '../../../core/Rng';
import { HumanoidAvatar } from '../HumanoidAvatar';
import { avatarLod } from '../lod';
import { randomAppearance } from '../variants';
import { loadRealBodies } from './RealBody';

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

it('stops and starts with the body as someone comes near and goes', () => {
  const av = new HumanoidAvatar(randomAppearance(new Rng(3), 'plebeian-man'), { lod: 'auto' });
  const shells = () => av.root.getObjectByName('humanoid:shells') as THREE.Mesh;
  let d = 0;
  const dist = vi.spyOn(avatarLod, 'distance').mockImplementation(() => d);
  const step = (av as unknown as { updateLod(): void }).updateLod.bind(av);
  for (const [at, casts] of [[45, false], [5, true], [45, false], [5, true]] as const) {
    d = at;
    step();
    expect(av.mesh.castShadow, `body at ${at} m`).toBe(casts);
    expect(shells().castShadow, `clothes at ${at} m`).toBe(casts);
  }
  dist.mockRestore();
});
