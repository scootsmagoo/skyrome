/**
 * Cloth drawn over the head (a priest's toga, a palla, the Vestal's veil) against the hair and scalp under it, on the
 * whole body as the game builds it (RealBody, every LOD): nothing comes through from behind, the sides or above.
 */
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { Rng } from '../../../../core/Rng';
import type { Appearance } from '../../../appearance';
import { B, type Rig } from '../../rig';
import { randomAppearance } from '../../variants';
import { floatsOf } from '../pack';
import { loadRealBodies, RealBody } from '../RealBody';

const root = new URL('../../../../../', import.meta.url).pathname;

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

/** Bones with the head turned (degrees, shared with the neck). */
function posed(rig: Rig, yaw: number, pitch: number): THREE.Matrix4[] {
  const about = (b: number, k: number) => {
    const j = new THREE.Vector3().fromArray(rig.joints, b * 3);
    const r = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler((pitch * k * Math.PI) / 180, (yaw * k * Math.PI) / 180, 0, 'YXZ'));
    return new THREE.Matrix4().makeTranslation(j).multiply(r).multiply(new THREE.Matrix4().makeTranslation(j.negate()));
  };
  const M = Array.from({ length: 25 }, () => new THREE.Matrix4());
  M[B.neck] = about(B.neck, 0.4);
  M[B.head] = M[B.neck].clone().multiply(about(B.head, 0.6));
  return M;
}

const N = 220;
const PX = 0.002;

/** Depth toward a viewer at `az` degrees from the front and `el` above, 2 mm pixels round the head. `side`: 1 outsides only. */
function depth(geos: THREE.BufferGeometry[], M: THREE.Matrix4[], mid: THREE.Vector3, az: number, el: number, side = 0, headOnly = false) {
  const [a, e] = [(az * Math.PI) / 180, (el * Math.PI) / 180];
  const F = new THREE.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e));
  const R = new THREE.Vector3(Math.cos(a), 0, -Math.sin(a));
  const U = F.clone().cross(R);
  const out = new Float32Array(N * N).fill(-Infinity);
  const [p, n, m] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Matrix4()];
  for (const g of geos) {
    const at = (k: string) => floatsOf(g.getAttribute(k) as THREE.BufferAttribute);
    const [pos, nor, si, sw] = [at('position'), at('normal'), at('skinIndex'), at('skinWeight')];
    const count = pos.length / 3;
    const s = new Float32Array(count * 4);
    const on = new Uint8Array(count);
    for (let v = 0; v < count; v++) {
      m.elements.fill(0);
      let head = 0;
      for (let q = 0; q < 4; q++) {
        const w = sw[v * 4 + q];
        if (!w) continue;
        if (si[v * 4 + q] === B.head || si[v * 4 + q] === B.neck) head += w;
        for (let k = 0; k < 16; k++) m.elements[k] += M[si[v * 4 + q]].elements[k] * w;
      }
      on[v] = !headOnly || head > 0.5 ? 1 : 0;
      p.fromArray(pos, v * 3).applyMatrix4(m).sub(mid);
      n.fromArray(nor, v * 3).transformDirection(m);
      s.set([N / 2 + p.dot(R) / PX, N / 2 - p.dot(U) / PX, p.dot(F), n.dot(F)], v * 4);
    }
    const ix = g.index!.array;
    for (let t = 0; t < ix.length; t += 3) {
      const [A, C, D] = [ix[t] * 4, ix[t + 1] * 4, ix[t + 2] * 4];
      if (!on[ix[t]] || !on[ix[t + 1]] || !on[ix[t + 2]]) continue;
      if (side && s[A + 3] + s[C + 3] + s[D + 3] <= 0) continue;
      const area = (s[C] - s[A]) * (s[D + 1] - s[A + 1]) - (s[D] - s[A]) * (s[C + 1] - s[A + 1]);
      if (Math.abs(area) < 1e-6) continue;
      for (let y = Math.max(0, Math.ceil(Math.min(s[A + 1], s[C + 1], s[D + 1]))); y <= Math.min(N - 1, Math.max(s[A + 1], s[C + 1], s[D + 1])); y++)
        for (let x = Math.max(0, Math.ceil(Math.min(s[A], s[C], s[D]))); x <= Math.min(N - 1, Math.max(s[A], s[C], s[D])); x++) {
          const u = ((x - s[A]) * (s[D + 1] - s[A + 1]) - (s[D] - s[A]) * (y - s[A + 1])) / area;
          const w = ((s[C] - s[A]) * (y - s[A + 1]) - (x - s[A]) * (s[C + 1] - s[A + 1])) / area;
          if (u < 0 || w < 0 || u + w > 1) continue;
          const z = s[A + 2] * (1 - u - w) + s[C + 2] * u + s[D + 2] * w;
          if (z > out[y * N + x]) out[y * N + x] = z;
        }
    }
  }
  return out;
}

type Inner = { app: Appearance; headObjects: THREE.SkinnedMesh[]; entry: { lods: { shells: THREE.BufferGeometry | null }[] } };

/** Most cm2 of hair and of skin in front of the outside of the cloth over the head, over the views and head turns. */
function through(app: Appearance, lod: number): { hair: number; over: number; skin: number; hairTris: number } {
  const real = new RealBody(app, lod);
  const it = real as unknown as Inner;
  const visible = it.headObjects.filter((o) => o.visible);
  const hair = visible.filter((o) => o.name === 'real:hair').map((o) => o.geometry);
  const cloth = [...visible.filter((o) => o.name === 'real:headgear').map((o) => o.geometry), ...(it.entry.lods[lod].shells ? [it.entry.lods[lod].shells!] : [])];
  const rig = real.rig;
  const mid = new THREE.Vector3(0, rig.height - 0.5 * rig.headH, rig.joints[B.head * 3 + 2]);
  const worst = { hair: 0, over: 0, skin: 0, hairTris: hair.reduce((t, g) => t + g.index!.count / 3, 0) };
  for (const [yaw, pitch] of [[0, 0], [40, 0], [0, 18], [-30, -12]]) {
    const M = posed(rig, yaw, pitch);
    for (const [az, el] of [[180, 0], [180, 45], [135, 10], [-135, 10], [90, 0], [-90, 0], [90, 45], [-90, 45], [180, 88], [180, 30], [180, 55]]) {
      // Not where one looks in at the open front.
      if (el < 60 && Math.abs(((az - yaw + 540) % 360) - 180) < 85) continue;
      const c = depth(cloth, M, mid, az, el, 1);
      for (const k of ['hair', 'skin'] as const) {
        const d = depth(k === 'hair' ? hair : [real.geometry], M, mid, az, el, 0, k === 'skin');
        let bad = 0;
        // From behind any of it is too much, also through a hole with no cloth near it.
        const behind = el < 60 && Math.abs(((az - yaw + 540) % 360) - 180) > 150;
        for (let i = 0; i < d.length; i++) if (d[i] > c[i] + 0.0005 && (behind || d[i] < c[i] + 0.05)) bad++;
        // Looking down over the crown from behind, the hair of the brow stands a little above the cloth's front edge.
        const to = k === 'hair' && az === 180 && el >= 30 && el <= 55 ? 'over' : k;
        worst[to] = Math.max(worst[to], bad * PX * PX * 1e4);
      }
    }
  }
  real.dispose();
  return worst;
}

const people: [string, Appearance][] = [
  ...[1, 2, 3, 4, 5, 6].map((s) => [`priest ${s}`, randomAppearance(new Rng(s), 'priest')] as [string, Appearance]),
  ...[1, 2, 3, 4].map((s) => [`vestal ${s}`, randomAppearance(new Rng(s), 'vestal')] as [string, Appearance]),
  ...[1, 2, 3, 4].map((s) => {
    const a = randomAppearance(new Rng(s), 'plebeian-woman');
    return [`palla ${s}`, { ...a, hair: { ...a.hair, style: 'veiled' }, garments: [...a.garments.filter((g) => g.kind !== 'palla'), { kind: 'palla', color: '#8a3a52' }] }] as [string, Appearance];
  }),
  ...(['slight', 'heavy', 'muscular'] as const).map((build, i) => [`${build} priest`, { ...randomAppearance(new Rng(9), 'priest'), build, height: 1.58 + 0.15 * i }] as [string, Appearance]),
  ['man under a palla', { ...randomAppearance(new Rng(7), 'plebeian-man'), hair: { style: 'veiled', color: '#2a1c14' }, garments: [{ kind: 'tunica', color: '#ddd' }, { kind: 'palla', color: '#765' }] }],
];

describe('cloth over the head', () => {
  it('no hair and no scalp comes through it from behind, the sides or above, at any LOD, the head turned', () => {
    for (const [name, app] of people)
      for (const lod of [0, 1, 2]) {
        const t = through(app, lod);
        // It was 65 to 72 cm2 of hair at LOD 0, 133 to 166 at LOD 1 and 226 to 257 at LOD 2 on a priest.
        expect(t.hair, `${name} lod${lod}: cm2 of hair`).toBeLessThan(2.5);
        expect(t.over, `${name} lod${lod}: cm2 of hair over the front edge`).toBeLessThan([4, 5, 12][lod]);
        expect(t.skin, `${name} lod${lod}: cm2 of scalp`).toBeLessThan(lod === 2 ? 3 : 1.5);
        // Still some at the front.
        expect(t.hairTris, `${name} lod${lod}: hair triangles`).toBeGreaterThan(10);
      }
  }, 120000);
});
