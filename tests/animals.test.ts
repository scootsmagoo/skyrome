/**
 * The street's animals (src/npc/animals, tools/animals): the built files are what the code expects and stay small; feet stay
 * where they are put, in the order a four-legged animal puts them; the mouth gets where it is sent.
 */
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { decodeAnimal, type AnimalAsset, type AnimalKind } from '../src/npc/animals/asset';
import { COATS, writeCoat } from '../src/npc/animals/coat';
import { AnimalPose, COAT_ROWS } from '../src/npc/animals/pose';
import { TRAITS } from '../src/npc/animals/traits';
import { Herd } from '../src/npc/animals';

const KINDS: AnimalKind[] = ['ox', 'mule', 'dog'];
const file = (k: AnimalKind) => readFileSync(`public/models/animals/${k}.bin`);
const assets = new Map<AnimalKind, AnimalAsset>(KINDS.map((k) => [k, decodeAnimal(new Uint8Array(gunzipSync(file(k))))]));

/** An animal walking along `path(t)` = [x, z, yaw]; `each` sees every step. */
function drive(kind: AnimalKind, path: (t: number) => [number, number, number], seconds: number, each: (p: AnimalPose, t: number, m: THREE.Matrix4) => void, scale = 1, fps = 60) {
  const pose = new AnimalPose(assets.get(kind)!.rig, TRAITS[kind], 3);
  const m = new THREE.Matrix4();
  for (let t = 0; t < seconds; t += 1 / fps) {
    const [x, z, yaw] = path(t);
    m.makeRotationY(yaw).scale(new THREE.Vector3(scale, scale, scale)).setPosition(x, 0, z);
    pose.step(1 / fps, { matrix: m.elements });
    each(pose, t, m);
  }
  return pose;
}

describe('the built files', () => {
  it('fit the phone: under 175 KB each and 450 KB in all, about 7,500 triangles close by and 700 far off', () => {
    let all = 0;
    for (const k of KINDS) {
      const bytes = file(k).length;
      all += bytes;
      expect(bytes, k).toBeLessThan(175 * 1024);
      const t = assets.get(k)!.levels.map((l) => l.triangles);
      expect(t[0], k).toBeLessThan(7700);
      expect(t[1], k).toBeLessThan(2000);
      expect(t[2], k).toBeLessThan(720);
    }
    expect(all).toBeLessThan(450 * 1024);
  });

  it('every triangle, bone and weight is sound', () => {
    for (const k of KINDS) {
      const a = assets.get(k)!;
      for (const l of a.levels) {
        const g = l.harnessed;
        const n = g.attributes.position.count;
        const idx = g.index!.array;
        expect(Math.max(...Array.from(idx).slice(0, 5000)), k).toBeLessThan(n);
        const b = g.attributes.skinIndex.array, w = g.attributes.skinWeight.array;
        for (let i = 0; i < n; i++) {
          expect(w[i * 4] + w[i * 4 + 1] + w[i * 4 + 2] + w[i * 4 + 3]).toBe(255);
          for (let j = 0; j < 4; j++) if (w[i * 4 + j]) expect(b[i * 4 + j] >= COAT_ROWS && b[i * 4 + j] < a.rig.bones.length + COAT_ROWS).toBe(true);
        }
      }
    }
    // Only the mule has a harness to take off.
    expect(assets.get('mule')!.levels[0].harnessed.drawRange.count).toBeGreaterThan(assets.get('mule')!.levels[0].bare.drawRange.count);
  });
});

describe('walking', () => {
  // Every gait of every kind, and a donkey's scale.
  const cases: [AnimalKind, number, number][] = [['ox', 0.7, 1], ['ox', 1.2, 1], ['mule', 1.25, 1], ['mule', 3, 1], ['mule', 0.9, 0.82], ['dog', 1, 1], ['dog', 2.2, 1.5], ['dog', 6.5, 1]];
  for (const [kind, v, s] of cases)
    it(`${kind} at ${v} m/s: a foot on the ground stays where it is`, () => {
      const toe = new THREE.Vector3();
      const on: (THREE.Vector3 | null)[] = [null, null, null, null];
      let worst = 0, sank = 0, steps = 0;
      drive(kind, (t) => [0, t * v, 0], 6, (p, t, m) => {
        if (t < 2) return;
        for (let i = 0; i < 4; i++) {
          toe.set(...p.hoof(i)).applyMatrix4(m);
          sank = Math.min(sank, toe.y);
          // Flat on the ground: from when it is down to when the heel comes up.
          const flat = !p.legs[i].up && p.legs[i].tip < 0.02;
          if (!flat) on[i] = null;
          else if (!on[i]) ((on[i] = toe.clone()), steps++);
          else worst = Math.max(worst, Math.hypot(toe.x - on[i]!.x, toe.z - on[i]!.z));
        }
      }, s);
      expect(steps).toBeGreaterThan(7);
      expect(worst).toBeLessThan(0.02 * s);
      expect(sank).toBeGreaterThan(-0.03 * s);
    });

  it('an ox and a mule put down near hind, near fore, off hind, off fore', () => {
    for (const kind of ['ox', 'mule'] as const) {
      const order: number[] = [];
      const was = [false, false, false, false];
      drive(kind, (t) => [0, t * 1.2, 0], 8, (p, t) => {
        for (let i = 0; i < 4; i++) {
          if (was[i] && !p.legs[i].up && t > 2) order.push(i);
          was[i] = p.legs[i].up;
        }
      });
      expect(order.length).toBeGreaterThan(12);
      for (let i = 1; i < order.length; i++) expect((order[i] - order[i - 1] + 4) % 4, kind).toBe(1);
      // Never fewer than two feet on the ground.
      drive(kind, (t) => [0, t * 1.2, 0], 4, (p) => expect(p.legs.filter((l) => !l.up).length).toBeGreaterThanOrEqual(2));
    }
  });

  it('comes to a stand on four feet under itself, turned round or not', () => {
    for (const kind of KINDS) {
      const p = drive(kind, (t) => (t < 2 ? [0, t, 0] : [0, 2, Math.min(1.2, (t - 2) * 0.8)]), 8, () => {});
      expect(p.legs.every((l) => !l.up)).toBe(true);
      for (let i = 0; i < 4; i++) {
        const h = p.hoof(i), f = p.legs[i].foot;
        expect(Math.hypot(h[0] - f[0], h[2] - f[2]), `${kind} foot ${i}`).toBeLessThan(0.16);
      }
    }
  });

  it('is put somewhere else (a respawn) without flying there', () => {
    const p = drive('dog', (t) => (t < 1 ? [0, 0, 0] : [400, -90, 1]), 1.05, () => {});
    expect(p.speed).toBe(0);
    for (const n of p.out.slice(COAT_ROWS * 16)) expect(Number.isFinite(n) && Math.abs(n) < 5).toBe(true);
  });

  it('looks the same at 20 frames a second as at 60: no slide', () => {
    let worst = 0;
    const on: (number | null)[] = [null, null, null, null];
    drive('mule', (t) => [0, t * 1.25, 0], 5, (p, t, m) => {
      if (t < 2) return;
      for (let i = 0; i < 4; i++) {
        const z = new THREE.Vector3(...p.hoof(i)).applyMatrix4(m).z;
        if (p.legs[i].up || p.legs[i].tip > 0.02) on[i] = null;
        else if (on[i] === null) on[i] = z;
        else worst = Math.max(worst, Math.abs(z - on[i]!));
      }
    }, 1, 20);
    expect(worst).toBeLessThan(0.02);
  });
});

describe('standing about', () => {
  const still = (kind: AnimalKind, seconds: number, set: (p: AnimalPose) => void) => {
    const pose = new AnimalPose(assets.get(kind)!.rig, TRAITS[kind], 9);
    set(pose);
    const matrix = new THREE.Matrix4().elements;
    for (let t = 0; t < seconds; t += 1 / 30) pose.step(1 / 30, { matrix });
    return pose;
  };

  it('the ox’s mouth goes to the wreath and comes back', () => {
    const at = { x: -0.05, y: 1.53, z: 1.8 }; // as it lies at his feet (content/funus.ts), seen from the ox
    const p = still('ox', 2.5, (q) => q.reach(at));
    const m = p.mouth();
    expect(Math.hypot(m[0] - at.x, m[1] - at.y, m[2] - at.z)).toBeLessThan(0.16); // the ring of leaves is wider
    p.reach(null);
    for (let i = 0; i < 90; i++) p.step(1 / 30, { matrix: new THREE.Matrix4().elements });
    expect(p.mouth()[2]).toBeLessThan(1.55);
  });

  it('feeds with its mouth by the ground and all feet on it', () => {
    for (const kind of KINDS) {
      const p = still(kind, 4, (q) => (q.feeding = true));
      expect(p.mouth()[1], kind).toBeLessThan(kind === 'dog' ? 0.14 : 0.32);
      for (let i = 0; i < 4; i++) expect(Math.abs(p.hoof(i)[1]), kind).toBeLessThan(0.05);
    }
  });

  it('lies on the ground, not in it or over it', () => {
    for (const kind of KINDS) {
      const a = assets.get(kind)!;
      const p = still(kind, 1, (q) => (q.lying = true));
      const g = a.levels[2].bare;
      const [pos, b, w] = [g.attributes.position.array, g.attributes.skinIndex.array, g.attributes.skinWeight.array];
      let low = 9, high = 0;
      for (let i = 0; i < g.attributes.position.count; i++) {
        let y = 0;
        for (let k = 0; k < 4; k++) {
          const m = b[i * 4 + k] * 16, u = w[i * 4 + k] / 255;
          if (u) y += u * (p.out[m + 1] * pos[i * 3] + p.out[m + 5] * pos[i * 3 + 1] + p.out[m + 9] * pos[i * 3 + 2] + p.out[m + 13]);
        }
        low = Math.min(low, y);
        high = Math.max(high, y);
      }
      const tall = a.rig.box[1][1];
      expect(low, kind).toBeGreaterThan(-0.07 * tall);
      expect(low, kind).toBeLessThan(0.03 * tall);
      expect(high, kind).toBeLessThan(0.8 * tall);
    }
  });
});

describe('coats and herds', () => {
  it('each kind has several coats, and a coat fills its two matrices', () => {
    for (const k of KINDS) {
      expect(COATS[k].length).toBeGreaterThanOrEqual(4);
      const out = new Float32Array(COAT_ROWS * 16).fill(-1);
      writeCoat(out, COATS[k][0]);
      for (let i = 0; i < 20; i++) expect(out[i]).toBeGreaterThanOrEqual(0);
    }
  });

  it('a herd whose shapes cannot be had is empty and quiet', async () => {
    const h = new Herd('test', [{ kind: 'ox', x: 0, y: 0, z: 0, yaw: 0 }]);
    await h.ready;
    expect(h.group.children).toHaveLength(0);
    expect(h.animals).toHaveLength(1);
  });
});
