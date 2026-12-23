import { beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { Rng } from '../../../core/Rng';
import type { GarmentSpec } from '../../appearance';
import { HumanoidAvatar } from '../HumanoidAvatar';
import { B } from '../rig';
import { randomAppearance } from '../variants';

beforeAll(() => {
  // The classic body paints its eyes on a canvas; nothing here looks at them.
  const ctx: unknown = new Proxy({}, { get: (_, k) => (k === 'getImageData' || k === 'createImageData' ? (x: number, y: number, w?: number, h?: number) => ({ data: new Uint8ClampedArray((w ?? x) * (h ?? y) * 4) }) : () => ({ addColorStop() {} })), set: () => true });
  const g = globalThis as { document?: unknown };
  g.document ??= { createElement: () => ({ getContext: () => ctx, width: 1, height: 1, style: {} }), addEventListener() {} };
});

/** How far each hand comes forward of its shoulder over two strides (m). */
function reach(kind: GarmentSpec['kind'] | null, speed: number, drawn = false) {
  const app = randomAppearance(new Rng(3), 'plebeian-man');
  app.garments = [{ kind: 'tunica', color: '#998877' }, ...(kind ? [{ kind, color: '#665544' }] : [])];
  const av = new HumanoidAvatar(app, { body: 'classic', lod: 'low' });
  if (drawn) av.setDrawn(true);
  const st = { speed, forwardSpeed: speed, strafeSpeed: 0, verticalSpeed: 0, grounded: true, sprinting: false, sneaking: false, turnRate: 0 };
  const [h, s] = [new THREE.Vector3(), new THREE.Vector3()];
  const out = { L: -1, R: -1 };
  for (let t = 0; t < 3.5; t += 1 / 60) {
    av.update(1 / 60, st);
    if (t < 1.5) continue;
    av.root.updateMatrixWorld(true);
    for (const k of ['L', 'R'] as const) {
      const [hand, arm] = k === 'L' ? [B.handL, B.upperArmL] : [B.handR, B.upperArmR];
      out[k] = Math.max(out[k], h.setFromMatrixPosition(av.skeleton.bones[hand].matrixWorld).z - s.setFromMatrixPosition(av.skeleton.bones[arm].matrixWorld).z);
    }
  }
  return out;
}

describe('arms under a cloak', () => {
  it('a mantle over the left arm keeps it from swinging through the cloth; the bare arm swings on', () => {
    const [bare, mantle, cloak] = [reach(null, 1.4), reach('lacerna', 1.4), reach('paenula', 1.4)];
    expect(mantle.L).toBeLessThan(bare.L - 0.08);
    expect(mantle.R).toBeCloseTo(bare.R, 1);
    expect(cloak.L).toBeLessThan(bare.L - 0.08);
    expect(cloak.R).toBeLessThan(bare.R - 0.08);
  });
  it('a drawn weapon frees both arms', () => {
    const [bare, cloak] = [reach(null, 1.4, true), reach('paenula', 1.4, true)];
    expect(cloak.L).toBeCloseTo(bare.L, 3);
    expect(cloak.R).toBeCloseTo(bare.R, 3);
  });
});
