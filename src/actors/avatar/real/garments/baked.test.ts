/**
 * The baked garment assets (public/models/garments/<sex>.glb) against the body assets: every garment binds to its
 * reference body, keeps to its triangle budget, gets normalised weights on the bones it may follow, hides skin, and
 * fits a heavy, a tall and a child's body without tearing or sinking into it.
 */
import { readFileSync } from 'node:fs';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { Appearance, Sex } from '../../../appearance';
import { B, computeRig } from '../../rig';
import { SURF } from '../../SkinBuilder';
import { levels } from '../../build/body';
import { HumanoidAvatar } from '../../HumanoidAvatar';
import { morphBody, type BodyArrays } from '../morph';
import { refRig } from '../refs';
import { TriGrid, fitGarment } from './bind';
import { boundGarment, coveredVertices, hasBaked, loadBakedGarments, tuckUnder, type BakedId } from './baked';
import { apronOver, bakedPlan, fitBaked, rulesFor } from './fit';
import { pushLimb } from './limbs';
import { paintBody } from './paint';
import { buildShells } from './shells';
import { buildShoes, fitShoes } from './shoes';

const root = new URL('../../../../../', import.meta.url).pathname;

function parse(path: string): Promise<THREE.Object3D> {
  const buf = readFileSync(path);
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  return new Promise((res, rej) => new GLTFLoader().parse(ab as ArrayBuffer, '', (g) => res(g.scene), rej));
}

const bodies = new Map<Sex, { lods: BodyArrays[]; index: ArrayLike<number>[] }>();

beforeAll(async () => {
  for (const sex of ['male', 'female'] as const) {
    const scene = await parse(`${root}public/models/people/${sex}.glb`);
    const lods: BodyArrays[] = [];
    const index: ArrayLike<number>[] = [];
    for (let k = 0; k < 3; k++) {
      let mesh: THREE.SkinnedMesh | null = null;
      scene.traverse((o) => {
        if ((o as THREE.SkinnedMesh).isSkinnedMesh && o.name.endsWith(`lod${k}`)) mesh = o as THREE.SkinnedMesh;
      });
      const m = mesh! as THREE.SkinnedMesh;
      const g = m.geometry;
      const names = m.skeleton.bones.map((b) => b.name);
      const si = g.getAttribute('skinIndex');
      const sw = g.getAttribute('skinWeight');
      const idx = new Uint8Array(si.count * 4);
      const wt = new Float32Array(si.count * 4);
      for (let i = 0; i < si.count; i++)
        for (let q = 0; q < 4; q++) {
          idx[i * 4 + q] = (B as Record<string, number>)[names[si.getComponent(i, q)]] ?? 0;
          wt[i * 4 + q] = sw.getComponent(i, q);
        }
      lods.push({
        position: Float32Array.from(g.getAttribute('position').array as ArrayLike<number>),
        normal: Float32Array.from(g.getAttribute('normal').array as ArrayLike<number>),
        tangent: g.getAttribute('tangent') ? Float32Array.from(g.getAttribute('tangent').array as ArrayLike<number>) : undefined,
        skinIndex: idx,
        skinWeight: wt,
      });
      index.push(g.index!.array as ArrayLike<number>);
    }
    bodies.set(sex, { lods, index });
  }
  const loader = { loadAsync: async (url: string) => ({ scene: await parse(`${root}public/${url.replace(/^\//, '')}`) }) } as unknown as GLTFLoader;
  await loadBakedGarments(loader, '/', (sex, lod) => (lod < 3 ? { body: bodies.get(sex)!.lods[lod], index: bodies.get(sex)!.index[lod] } : null));
}, 60000);

const GARMENTS: Record<Sex, BakedId[]> = {
  male: ['top', 'toga', 'toga_velata', 'tunic_short', 'tunic_knee', 'tunic_long', 'paenula', 'sagum', 'lacerna', 'palla'],
  female: ['top', 'slip', 'tunic_long', 'stola', 'palla'],
};
const BUDGET = [4500, 2400, 520];
const FREE = new Set(['shoulderL', 'upperArmL', 'forearmL', 'handL', 'shoulderR', 'upperArmR', 'forearmR', 'handR', 'head'].map((b) => B[b as keyof typeof B]));

describe('baked garments (public/models/garments)', () => {
  for (const sex of ['male', 'female'] as const)
    for (const id of GARMENTS[sex])
      it(`${sex} ${id}: binds, keeps its budget, weights and hides skin`, () => {
        for (let lod = 0; lod < 3; lod++) {
          expect(hasBaked(sex, id, lod), `lod ${lod}`).toBe(true);
          const bg = boundGarment(sex, id, lod, rulesFor(id, sex))!;
          expect(bg.triangles).toBeLessThan(BUDGET[lod]);
          expect(bg.triangles).toBeGreaterThan(BUDGET[lod] / 6);
          const n = bg.mesh.position.length / 3;
          for (let v = 0; v < n; v++) {
            let t = 0;
            for (let k = 0; k < 4; k++) t += bg.skinWeight[v * 4 + k];
            expect(Math.abs(t - 1)).toBeLessThan(1e-4);
          }
          // Draped garments that lie on the torso hide some of it; cloaks hide nothing (limbs swing out from under them).
          const hidden = bg.hide.reduce((a, x) => a + x, 0);
          if (/tunic|toga|stola/.test(id)) expect(hidden, `lod ${lod}`).toBeGreaterThan(20);
        }
      });
});

describe('fitting baked garments to people', () => {
  const people: (Partial<Appearance> & { label: string })[] = [
    { label: 'heavy man', sex: 'male', build: 'heavy', height: 1.7 },
    { label: 'tall thin man', sex: 'male', build: 'slight', height: 1.93 },
    { label: 'boy', sex: 'male', age: 'child', build: 'slight', height: 1.3 },
    { label: 'woman', sex: 'female', build: 'heavy', height: 1.55 },
  ];
  for (const p of people)
    it(`${p.label}: the cloth follows, never inside the body`, () => {
      const sex = p.sex as Sex;
      const app = {
        sex,
        age: p.age ?? 'adult',
        build: p.build,
        height: p.height,
        skin: '#c08060',
        hair: { style: 'cropped', color: '#222' },
        garments:
          sex === 'male'
            ? [{ kind: 'tunica', color: '#eee' }, { kind: 'toga', color: '#e8e1cf', trim: '#5b1f3b' }]
            : [{ kind: 'tunica-long', color: '#eee' }, { kind: 'stola', color: '#c33' }, { kind: 'palla', color: '#336' }],
      } as Appearance;
      const rig = computeRig(app);
      const tpl = bodies.get(sex)!;
      const src = tpl.lods[0];
      const out = { position: new Float32Array(src.position.length), normal: new Float32Array(src.normal.length) };
      morphBody(src, refRig(sex), rig, out);
      const body: BodyArrays = { ...src, position: out.position, normal: out.normal };
      const rc = { app, rig, sex, lod: 0 as const, body };
      const plan = bakedPlan(rc);
      expect(plan.ids.length).toBe(sex === 'male' ? 2 : 3);
      const { garments, hide } = fitBaked(rc, plan);
      expect(hide.reduce((a, x) => a + x, 0)).toBeGreaterThan(50);
      // Distance of each garment vertex to the morphed body: outside it (the binding keeps the offset along the
      // normal), within the person's height, no NaN.
      const grid = new TriGrid(body.position, tpl.index[0], 0.04);
      const hit = { tri: 0, u: 0, v: 0, d2: 0 };
      for (const g of garments) {
        let inside = 0;
        const part = g.id === 'top' || g.id === 'slip' ? boundGarment(sex, g.id, 0, rulesFor(g.id, sex))!.mesh.part : null;
        for (let i = 0; i < g.count; i++) {
          const x = g.position[i * 3], y = g.position[i * 3 + 1], z = g.position[i * 3 + 2];
          expect(Number.isFinite(x + y + z)).toBe(true);
          expect(y).toBeGreaterThan(-0.05);
          expect(y).toBeLessThan(rig.height + 0.05);
          grid.nearest(x, y, z, 0.5, hit);
          const t = hit.tri;
          const a = tpl.index[0][t * 3], b = tpl.index[0][t * 3 + 1], c = tpl.index[0][t * 3 + 2];
          const w = 1 - hit.u - hit.v;
          const px = body.position[a * 3] * w + body.position[b * 3] * hit.u + body.position[c * 3] * hit.v;
          const py = body.position[a * 3 + 1] * w + body.position[b * 3 + 1] * hit.u + body.position[c * 3 + 1] * hit.v;
          const pz = body.position[a * 3 + 2] * w + body.position[b * 3 + 2] * hit.u + body.position[c * 3 + 2] * hit.v;
          const nx = body.normal[a * 3] * w + body.normal[b * 3] * hit.u + body.normal[c * 3] * hit.v;
          const ny = body.normal[a * 3 + 1] * w + body.normal[b * 3 + 1] * hit.u + body.normal[c * 3 + 1] * hit.v;
          const nz = body.normal[a * 3 + 2] * w + body.normal[b * 3 + 2] * hit.u + body.normal[c * 3 + 2] * hit.v;
          // Cloth under an arm lies inside it in the bind pose (the arms rest against the ribs; the simulation swung
          // them out of the way): only the torso and legs count.
          if (FREE.has(body.skinIndex[a * 4])) continue;
          // Nor a sleeve's inside, pressed between the arm and the ribs.
          if (part?.[i] === 4) continue;
          if ((x - px) * nx + (y - py) * ny + (z - pz) * nz < -0.004) inside++;
        }
        // The skin under hems and in the armpits is a few millimetres from the cloth; allow a sliver.
        expect(inside / g.count, `${g.id} vertices inside the body`).toBeLessThan(0.03);
      }
    });

  it('inner layers lose only what lies close under an outer one', () => {
    for (const [sex, id, outer, parts] of [
      ['male', 'toga', [], 1],
      ['male', 'tunic_knee', ['paenula'], undefined],
      ['female', 'stola', ['palla'], undefined],
    ] as const) {
      const c = coveredVertices(sex, id, 0, [...outer], parts)!;
      const n = c.reduce((a, x) => a + (x ? 1 : 0), 0);
      expect(n, `${sex} ${id}`).toBeGreaterThan(0);
      // Never the outer parts themselves nor most of the garment (a cloak as long as the tunic does cover most of it),
      // and never the tunic's hem, which shows when the cloth over it swings.
      expect(n, `${sex} ${id}`).toBeLessThan(c.length * (outer[0] === 'paenula' ? 0.8 : 0.6));
      const m = boundGarment(sex, id, 0, rulesFor(id, sex))!.mesh;
      let hem = Infinity;
      for (let v = 0; v < c.length; v++) hem = Math.min(hem, m.position[v * 3 + 1]);
      for (let v = 0; v < c.length; v++) if (m.position[v * 3 + 1] < hem + 0.02) expect(c[v], `${sex} ${id} hem`).toBe(0);
    }
  });

  it('the back of a skirt under a cloak stays whole for whoever sits down, marked to lie behind the cloak until then', () => {
    const rc = dressed({ garments: [{ kind: 'tunica', color: '#eee' }, { kind: 'paenula', color: '#543' }] });
    const g = fitBaked(rc, bakedPlan(rc)).garments.find((x) => x.id === 'tunic_knee')!;
    const m = boundGarment('male', 'tunic_knee', 0, rulesFor('tunic_knee', 'male'))!.mesh;
    const seat = (i: number) => m.position[i * 3 + 1] < 0.8 && m.position[i * 3 + 2] < 0;
    const count = (index: ArrayLike<number>) => {
      let n = 0;
      for (let t = 0; t < index.length; t += 3) if (seat(index[t]) && seat(index[t + 1]) && seat(index[t + 2])) n++;
      return n;
    };
    expect(count(g.index)).toBe(count(m.index));
    const covered = coveredVertices('male', 'tunic_knee', 0, ['paenula'])!;
    let marked = 0;
    for (let i = 0; i < g.count; i++) {
      const mark = g.legs[i * 4 + 3] % 1;
      const held = mark > 0.02 && mark < 0.05;
      // All covered cloth below the ribs (without it a striding tunic showed through a toga); not the breast, seen in the
      // neckline, nor what is not covered.
      expect(held).toBe(!!covered[i] && m.position[i * 3 + 1] < 1.1);
      if (mark > 0) marked++;
    }
    expect(marked).toBeGreaterThan(50);
  });

  it('under a long skirt the belly, thighs and knees are hidden: seated, they come out through it', () => {
    for (const garments of [[{ kind: 'tunica-long', color: '#eee' }], [{ kind: 'tunica-long', color: '#eee' }, { kind: 'stola', color: '#c33' }]] as Appearance['garments'][]) {
      const rc = dressed({ sex: 'female', height: 1.62, garments });
      const { hide } = fitBaked(rc, bakedPlan(rc));
      const [knee, spine] = [rc.rig.joints[B.shinL * 3 + 1], rc.rig.joints[B.chest * 3 + 1]];
      let [shown, all] = [0, 0];
      for (let v = 0; v < hide.length; v++) {
        const [x, y, z] = [rc.body.position[v * 3], rc.body.position[v * 3 + 1], rc.body.position[v * 3 + 2]];
        if (y < knee || y > spine || z < 0.03 || Math.abs(x) > 0.16) continue;
        if ([0, 1, 2, 3].some((q) => rc.body.skinWeight[v * 4 + q] > 0 && [B.upperArmL, B.forearmL, B.handL, B.upperArmR, B.forearmR, B.handR].includes(rc.body.skinIndex[v * 4 + q]))) continue;
        all++;
        if (!hide[v]) shown++;
      }
      expect(all).toBeGreaterThan(200);
      expect(shown / all, garments[garments.length - 1].kind).toBeLessThan(0.1);
    }
  });

  it('an inner layer is kept behind the cloth over it, and only there', () => {
    const tuck = tuckUnder('male', 'top', 0, ['lacerna'])!;
    const m = boundGarment('male', 'top', 0, rulesFor('top', 'male'))!.mesh;
    const o = boundGarment('male', 'lacerna', 0, rulesFor('lacerna', 'male'))!.mesh;
    const grid = new TriGrid(o.position, o.index, 0.04);
    const hit = { tri: 0, u: 0, v: 0, d2: 0 };
    let [moved, near, before] = [0, 0, 0];
    for (let v = 0; v < tuck.length / 3; v++) {
      const [x, y, z] = [m.position[v * 3], m.position[v * 3 + 1], m.position[v * 3 + 2]];
      const step = Math.hypot(tuck[v * 3], tuck[v * 3 + 1], tuck[v * 3 + 2]);
      expect(step).toBeLessThan(0.06);
      // The chest under the cloak, clear of its edges.
      if (z < 0.05 || y > 1.3 || Math.abs(x) > 0.1) continue;
      if (grid.nearest(x, y, z, 0.012, hit)) before++;
      if (step > 0) moved++;
      if (grid.nearest(x + tuck[v * 3], y + tuck[v * 3 + 1], z + tuck[v * 3 + 2], 0.012, hit)) near++;
    }
    expect(before).toBeGreaterThan(5);
    expect(moved).toBeGreaterThanOrEqual(before - 1);
    expect(near).toBeLessThan(before * 0.2);
    // Nothing worn over it: nothing to keep behind.
    expect(tuckUnder('male', 'top', 0, [])).toBeNull();
  });

  const dressed = (over: Partial<Appearance>) => {
    const sex = (over.sex ?? 'male') as Sex;
    const app = { sex, age: 'adult', build: 'average', height: 1.75, skin: '#c08060', hair: { style: 'cropped', color: '#222' }, garments: [{ kind: 'tunica', color: '#eee' }], ...over } as Appearance;
    const rig = computeRig(app);
    const tpl = bodies.get(sex)!;
    const src = tpl.lods[0];
    const out = { position: new Float32Array(src.position.length), normal: new Float32Array(src.normal.length) };
    morphBody(src, refRig(sex), rig, out);
    return { app, rig, sex, lod: 0 as const, body: { ...src, position: out.position, normal: out.normal } as BodyArrays, index: tpl.index[0] };
  };

  afterEach(() => {
    vi.restoreAllMocks();
  });

  /** A mesh posed by the skeleton's matrices, cloth pushed by the limbs. */
  const posed = (g: { count?: number; position: ArrayLike<number>; skinIndex: ArrayLike<number>; skinWeight: ArrayLike<number>; legs?: Float32Array; cloth?: Float32Array }, bones: THREE.Matrix4[]) => {
    const n = g.position.length / 3;
    const pos = new Float32Array(n * 3);
    const [m, p, r] = [new THREE.Matrix4(), new THREE.Vector3(), new THREE.Vector3()];
    for (let i = 0; i < n; i++) {
      m.elements.fill(0);
      for (let q = 0; q < 4; q++) if (g.skinWeight[i * 4 + q]) for (let e = 0; e < 16; e++) m.elements[e] += bones[g.skinIndex[i * 4 + q]].elements[e] * g.skinWeight[i * 4 + q];
      p.copy(r.set(g.position[i * 3], g.position[i * 3 + 1], g.position[i * 3 + 2])).applyMatrix4(m);
      if (g.legs) pushLimb(p, r, g.legs.subarray(i * 4, i * 4 + 4), g.cloth![i * 4 + 1], bones, m);
      p.toArray(pos, i * 3);
    }
    return pos;
  };
  const bonesOf = (av: HumanoidAvatar) => {
    av.root.updateMatrixWorld(true);
    av.skeleton.update();
    return Array.from({ length: 25 }, (_, b) => new THREE.Matrix4().fromArray(av.skeleton.boneMatrices!, b * 16));
  };
  /** Depth toward a camera at angle `deg` from the front, 5 mm pixels, 2 m by 2 m; `back` moves a vertex away. */
  const seen = (p: Float32Array, index: ArrayLike<number>, deg: number, back?: (i: number) => number) => {
    const N = 400;
    const depth = new Float32Array(N * N).fill(-Infinity);
    const [c, k] = [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];
    const X = (i: number) => N / 2 + (p[i * 3] * c - p[i * 3 + 2] * k) / 0.005, Y = (i: number) => N - p[i * 3 + 1] / 0.005, Z = (i: number) => p[i * 3] * k + p[i * 3 + 2] * c - (back?.(i) ?? 0);
    for (let t = 0; t < index.length; t += 3) {
      const [a, b, e] = [index[t], index[t + 1], index[t + 2]];
      const [ax, ay, bx, by, cx, cy] = [X(a), Y(a), X(b), Y(b), X(e), Y(e)];
      const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
      if (Math.abs(area) < 1e-6) continue;
      const [za, zb, zc] = [Z(a), Z(b), Z(e)];
      for (let y = Math.max(0, Math.ceil(Math.min(ay, by, cy))); y <= Math.min(N - 1, Math.max(ay, by, cy)); y++)
        for (let x = Math.max(0, Math.ceil(Math.min(ax, bx, cx))); x <= Math.min(N - 1, Math.max(ax, bx, cx)); x++) {
          const u = ((x - ax) * (cy - ay) - (cx - ax) * (y - ay)) / area, v = ((bx - ax) * (y - ay) - (x - ax) * (by - ay)) / area;
          if (u >= 0 && v >= 0 && u + v <= 1) depth[y * N + x] = Math.max(depth[y * N + x], za * (1 - u - v) + zb * u + zc * v);
        }
    }
    return depth;
  };
  const wool = (...kinds: string[]) => kinds.map((kind) => ({ kind, color: '#ccc' })) as Appearance['garments'];

  it('no skin through the cloth at the neckline, whatever is worn over it, on every build, the head turned', () => {
    const outfits: [Sex, Appearance['garments'], Appearance['build']][] = [];
    for (const build of ['slight', 'average', 'stocky', 'muscular', 'heavy'] as const) {
      outfits.push(['male', wool('tunica', 'lacerna'), build], ['female', wool('tunica-long', 'stola', 'palla'), build]);
      if (build === 'average' || build === 'heavy') for (const over of [[], ['toga'], ['palla'], ['sagum'], ['paenula']]) outfits.push(['male', wool('tunica', ...over), build], ['female', wool('tunica-long', ...over.filter((k) => k !== 'toga')), build]);
    }
    for (const [sex, garments, build] of outfits) {
      const rc = dressed({ sex, garments, build, height: sex === 'male' ? 1.75 : 1.62 });
      const { garments: fitted, hide } = fitBaked(rc, bakedPlan(rc));
      const av = new HumanoidAvatar(rc.app, { body: 'classic', lod: 'low' });
      av.lookAt(new THREE.Vector3(3, 1.6, 1));
      const state = { speed: 0, forwardSpeed: 0, strafeSpeed: 0, verticalSpeed: 0, grounded: true, sprinting: false, sneaking: false, turnRate: 0 };
      for (let k = 0; k < 60; k++) av.update(1 / 60, state);
      const bones = bonesOf(av);
      const [lo, hi] = [rc.rig.joints[B.chest * 3 + 1], rc.rig.joints[B.neck * 3 + 1] + 0.04];
      const skin: number[] = [];
      const arm = (v: number) => [0, 1, 2, 3].some((q) => rc.body.skinWeight[v * 4 + q] > 0.3 && [B.upperArmL, B.forearmL, B.handL, B.upperArmR, B.forearmR, B.handR, B.head].includes(rc.body.skinIndex[v * 4 + q]));
      for (let t = 0; t < rc.index.length; t += 3) {
        const tri = [rc.index[t], rc.index[t + 1], rc.index[t + 2]];
        if (tri.every((v) => !hide[v] && !arm(v) && rc.body.position[v * 3 + 1] > lo && rc.body.position[v * 3 + 1] < hi)) skin.push(...tri);
      }
      const bodyAt = posed(rc.body, bones);
      const cloth = fitted.map((g) => ({ g, at: posed(g, bones), whole: boundGarment(sex, g.id as BakedId, 0, rulesFor(g.id as BakedId, sex))!.mesh.index }));
      for (const deg of [-35, 0, 35]) {
        const body = seen(bodyAt, skin, deg);
        const drawn = cloth.map(({ g, at }) => seen(at, g.index, deg, (i) => { const m = g.legs[i * 4 + 3] % 1; return m > 0.02 && m < 0.05 ? 0.12 : 0; }));
        const whole = cloth.map(({ at, whole }) => seen(at, whole, deg));
        // Skin where cloth lies in front of it (sent behind it in depth, or its triangles dropped), or through the
        // breast of the cloth by up to 2 cm; higher up the shoulder is bare in the open neckline.
        let bad = 0;
        for (let i = 0; i < body.length; i++) {
          if (body[i] <= Math.max(...drawn.map((d) => d[i]))) continue;
          const over = body[i] - Math.max(...whole.map((d) => d[i]));
          if (over < 0 || (over < 0.02 && 2 - Math.floor(i / 400) * 0.005 < hi - 0.13)) bad++;
        }
        expect(bad * 0.25, `${sex} ${build} ${garments.map((g) => g.kind)} from ${deg}: cm2 of skin`).toBeLessThan(1.5);
      }
    }
  });

  it('a mantle does not press the tunic onto the skin round the neck', () => {
    for (const sex of ['male', 'female'] as const)
      for (const over of ['toga', 'palla', 'lacerna', 'sagum', 'paenula']) {
        const rc = dressed({ sex, garments: wool('tunica', over) });
        const g = fitBaked(rc, bakedPlan(rc)).garments[0];
        if (!g || !(g.id === 'top' || g.id === 'slip' || g.id.startsWith('tunic'))) continue;
        const m = boundGarment(sex, g.id, 0, rulesFor(g.id, sex))!.mesh;
        const grid = new TriGrid(rc.body.position, rc.index as never, 0.03);
        const hit = { tri: 0, u: 0, v: 0, d2: 0 };
        const neck = rc.rig.joints[B.neck * 3 + 1];
        let least = 1;
        for (let v = 0; v < g.count; v++) {
          if (m.rim[v] || g.position[v * 3 + 1] < neck - 0.09 || Math.abs(g.position[v * 3]) > 0.13) continue;
          if (grid.nearest(g.position[v * 3], g.position[v * 3 + 1], g.position[v * 3 + 2], 0.1, hit)) least = Math.min(least, Math.sqrt(hit.d2));
        }
        expect(least, `${sex} ${over}: m off the skin`).toBeGreaterThan(0.003);
      }
  });

  it('the arm under a mantle stays under it, standing, talking and walking', () => {
    // Most cm2 of the arm in front of the cloth, mean of five frames, a little over the worst idle phase.
    for (const [name, garments, sides, limits] of [
      ['toga', wool('tunica', 'toga'), 'L', { stand: 1, talk: 1, walk: 1 }],
      ['pallium', wool('tunica', 'palla'), 'L', { stand: 2, talk: 2, walk: 12 }],
      ['lacerna', wool('tunica', 'lacerna'), 'L', { stand: 1, talk: 1, walk: 4 }],
      // Both arms are under a paenula. Not in `talk`: the gesturing arm does go through its front (about 47 cm2).
      ['paenula', wool('tunica', 'paenula'), 'LR', { stand: 7.5, walk: 22 }],
    ] as const) {
      const rc = dressed({ garments });
      const outer = fitBaked(rc, bakedPlan(rc)).garments.at(-1)!;
      const limb = [...sides].flatMap((s) => (s === 'L' ? [B.forearmL, B.handL, B.fingersL, B.indexL] : [B.forearmR, B.handR, B.fingersR, B.indexR])) as number[];
      const on = (v: number) => [0, 1, 2, 3].reduce((t, q) => t + (limb.includes(rc.body.skinIndex[v * 4 + q]) ? rc.body.skinWeight[v * 4 + q] : 0), 0) > 0.5;
      const arm: number[] = [];
      for (let t = 0; t < rc.index.length; t += 3) if (on(rc.index[t]) && on(rc.index[t + 1]) && on(rc.index[t + 2])) arm.push(rc.index[t], rc.index[t + 1], rc.index[t + 2]);
      for (const [loop, limit] of Object.entries(limits)) for (const phase of [0, 0.25, 0.6]) {
        // The idle starts at a random phase: fixed here.
        vi.spyOn(Math, 'random').mockReturnValue(phase);
        const av = new HumanoidAvatar(rc.app, { body: 'classic', lod: 'low' });
        if (loop !== 'walk') av.setIdleLoop(loop as 'stand' | 'talk');
        const speed = loop === 'walk' ? 1.4 : 0;
        const state = { speed, forwardSpeed: speed, strafeSpeed: 0, verticalSpeed: 0, grounded: true, sprinting: false, sneaking: false, turnRate: 0 };
        for (let k = 0; k < 90; k++) av.update(1 / 60, state);
        let bad = 0;
        for (let f = 0; f < 5; f++) {
          for (let k = 0; k < 13; k++) av.update(1 / 60, state);
          const bones = bonesOf(av);
          const [a, c] = [seen(posed(rc.body, bones), arm, 0), seen(posed(outer, bones), outer.index, 0)];
          // The outer layer is drawn 3 cm nearer (LAYER_DEPTH).
          for (let i = 0; i < a.length; i++) if (a[i] > c[i] + 0.03 && a[i] < c[i] + 0.15) bad++;
        }
        expect((bad * 0.25) / 5, `${name} ${loop} ${phase}: cm2 of arm`).toBeLessThan(limit);
      }
    }
  });

  it('through a stride no cloth comes out through the layer over it', () => {
    // Person drawn flat from behind, 1 cm pixels: how much of the inner cloth lies in front of the outer cloth's outside,
    // by up to 15 cm (cm2, the mean over the cycle).
    const PX = 0.01;
    const N = 200;
    const flat = (p: Float32Array, index: ArrayLike<number>) => {
      const depth = new Float32Array(N * N).fill(-Infinity);
      const out = new Uint8Array(N * N);
      const X = (i: number) => N / 2 - p[i * 3] / PX, Y = (i: number) => N - p[i * 3 + 1] / PX;
      for (let t = 0; t < index.length; t += 3) {
        const [a, b, c] = [index[t], index[t + 1], index[t + 2]];
        const [ax, ay, bx, by, cx, cy] = [X(a), Y(a), X(b), Y(b), X(c), Y(c)];
        const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
        if (Math.abs(area) < 1e-6) continue;
        for (let y = Math.max(0, Math.ceil(Math.min(ay, by, cy))); y <= Math.min(N - 1, Math.max(ay, by, cy)); y++)
          for (let x = Math.max(0, Math.ceil(Math.min(ax, bx, cx))); x <= Math.min(N - 1, Math.max(ax, bx, cx)); x++) {
            const u = ((x - ax) * (cy - ay) - (cx - ax) * (y - ay)) / area, v = ((bx - ax) * (y - ay) - (x - ax) * (by - ay)) / area;
            if (u < 0 || v < 0 || u + v > 1) continue;
            const z = -(p[a * 3 + 2] * (1 - u - v) + p[b * 3 + 2] * u + p[c * 3 + 2] * v);
            if (z <= depth[y * N + x]) continue;
            depth[y * N + x] = z;
            out[y * N + x] = area < 0 ? 1 : 0;
          }
      }
      return { depth, out };
    };
    const through = (over: Partial<Appearance>, outerId: string, speed: number) => {
      const rc = dressed(over);
      const all = fitBaked(rc, bakedPlan(rc)).garments;
      const av = new HumanoidAvatar(rc.app, { body: 'classic', lod: 'low' });
      const state = { speed, forwardSpeed: speed, strafeSpeed: 0, verticalSpeed: 0, grounded: true, sprinting: speed > 5.5, sneaking: false, turnRate: 0 };
      for (let k = 0; k < 90; k++) av.update(1 / 60, state);
      const [m, p, r] = [new THREE.Matrix4(), new THREE.Vector3(), new THREE.Vector3()];
      let sum = 0;
      for (let f = 0; f < 10; f++) {
        for (let k = 0; k < 5; k++) av.update(1 / 60, state);
        av.root.updateMatrixWorld(true);
        av.skeleton.update();
        const bones = Array.from({ length: 25 }, (_, b) => new THREE.Matrix4().fromArray(av.skeleton.boneMatrices!, b * 16));
        // Covered cloth kept for the seat lies 12 cm back in depth unless both thighs are up (LAYER_DEPTH).
        const back = 0.12 * THREE.MathUtils.smoothstep(Math.max(bones[B.thighL].elements[5], bones[B.thighR].elements[5]), 0.35, 0.6);
        const drawn = all.map((g) => {
          const pos = new Float32Array(g.count * 3);
          for (let i = 0; i < g.count; i++) {
            m.elements.fill(0);
            for (let q = 0; q < 4; q++) for (let e = 0; e < 16; e++) m.elements[e] += bones[g.skinIndex[i * 4 + q]].elements[e] * g.skinWeight[i * 4 + q];
            r.fromArray(g.position, i * 3);
            pushLimb(p.copy(r).applyMatrix4(m), r, g.legs.subarray(i * 4, i * 4 + 4), g.cloth[i * 4 + 1], bones, m).toArray(pos, i * 3);
            const mark = g.legs[i * 4 + 3] % 1;
            if (mark > 0.02 && mark < 0.05) pos[i * 3 + 2] += back;
          }
          return { id: g.id as string, ...flat(pos, g.index) };
        });
        const o = drawn.find((d) => d.id === outerId)!;
        for (const d of drawn) if (d !== o) for (let i = 0; i < N * N; i++) if (o.out[i] && d.depth[i] > o.depth[i] && d.depth[i] < o.depth[i] + 0.15) sum++;
      }
      return (sum * PX * PX * 1e4) / 10;
    };
    const over = (kind: 'paenula' | 'sagum' | 'palla') => ({ garments: [{ kind: 'tunica', color: '#eee' }, { kind, color: '#543' }] }) as Partial<Appearance>;
    const matron = { sex: 'female', height: 1.62, garments: [{ kind: 'tunica-long', color: '#eee' }, { kind: 'stola', color: '#c33' }, { kind: 'palla', color: '#336' }] } as Partial<Appearance>;
    for (const speed of [1.4, 4.5, 6.8]) {
      expect(through(over('paenula'), 'paenula', speed), `paenula ${speed}`).toBeLessThan(3);
      expect(through(over('sagum'), 'sagum', speed), `sagum ${speed}`).toBeLessThan(5);
      expect(through(over('palla'), 'palla', speed), `pallium ${speed}`).toBeLessThan(5);
      expect(through(matron, 'palla', speed), `palla ${speed}`).toBeLessThan(3);
    }
  });

  it('an outer layer is marked to be drawn a little nearer, but for the neck; what lies under it is not', () => {
    const rc = dressed({ garments: [{ kind: 'tunica', color: '#eee' }, { kind: 'paenula', color: '#543' }] });
    const shoulder = rc.rig.joints[B.upperArmL * 3 + 1];
    for (const g of fitBaked(rc, bakedPlan(rc)).garments)
      for (let i = 0; i < g.count; i++) expect(g.legs[i * 4 + 3] % 1 > 0.2).toBe(g.id === 'paenula' && g.position[i * 3 + 1] < shoulder - 0.06 * rc.rig.s);
  });

  it('hems keep their level: a child in a long tunic does not drag it along the ground', () => {
    const rc = dressed({ age: 'child', build: 'slight', height: 1.3, garments: [{ kind: 'tunica-long', color: '#eee' }] });
    const plan = bakedPlan(rc);
    const skirt = fitBaked(rc, plan).garments.find((g) => g.id === 'tunic_long')!;
    let low = Infinity;
    for (let i = 0; i < skirt.count; i++) low = Math.min(low, skirt.position[i * 3 + 1]);
    expect(low).toBeGreaterThan(0.02);
  });

  it('under a paenula the tunic keeps its skirt and has no upper part of cloth', () => {
    const cloak = (kind: 'paenula' | 'lacerna') => bakedPlan(dressed({ garments: [{ kind: 'tunica', color: '#eee' }, { kind, color: '#654' }] }));
    expect(cloak('paenula').top).toBe(false);
    expect(cloak('paenula').tunic).toBe(true);
    expect(cloak('lacerna').top).toBe(true);
  });

  it('at rest a limb moves no cloth; a leg swung forward lifts the skirt before it, forward and never down', () => {
    const rc = dressed({});
    const g = fitBaked(rc, bakedPlan(rc)).garments.find((q) => q.id === 'tunic_knee')!;
    const rest = Array.from({ length: 25 }, () => new THREE.Matrix4());
    const J = rc.rig.joints;
    const hip = new THREE.Vector3(J[B.thighL * 3], J[B.thighL * 3 + 1], J[B.thighL * 3 + 2]);
    const swing = new THREE.Matrix4().makeTranslation(hip).multiply(new THREE.Matrix4().makeRotationX(-0.9)).multiply(new THREE.Matrix4().makeTranslation(hip.clone().negate()));
    const strode = rest.map((m, b) => (b === B.thighL || b === B.shinL || b === B.footL || b === B.toeL ? swing : m));
    let lifted = 0;
    for (let i = 0; i < g.count; i++) {
      const r = new THREE.Vector3().fromArray(g.position, i * 3);
      const legs = g.legs.subarray(i * 4, i * 4 + 4);
      const joint = g.cloth[i * 4 + 1];
      const still = pushLimb(r.clone(), r, legs, joint, rest, rest[0]);
      expect(still.distanceTo(r)).toBeLessThan(1e-3);
      const p = pushLimb(r.clone(), r, legs, joint, strode, rest[0]);
      expect(p.y).toBeGreaterThan(r.y - 1e-6);
      if (r.z > 0.1 && Math.abs(r.x - hip.x) < 0.04 && r.y < 0.62 && p.z > r.z + 0.05) lifted++;
      // Not the other leg's side.
      if (r.x < -0.3) expect(p.distanceTo(r)).toBeLessThan(0.02);
    }
    expect(lifted).toBeGreaterThan(3);
  });

  it('a forearm held out level goes through the cloth, it does not carry it to its far end', () => {
    // A paenula's side, close in front of the left forearm's axis; the forearm bone turned forward about the elbow.
    const J = dressed({}).rig.joints;
    const elbow = new THREE.Vector3().fromArray(J, B.forearmL * 3);
    const move = (turn: number) => {
      const bones = Array.from({ length: 25 }, () => new THREE.Matrix4());
      bones[B.forearmL].makeTranslation(elbow.x, elbow.y, elbow.z).multiply(new THREE.Matrix4().makeRotationX(turn)).multiply(new THREE.Matrix4().makeTranslation(-elbow.x, -elbow.y, -elbow.z));
      const r = new THREE.Vector3(elbow.x, elbow.y - 0.06, elbow.z + 0.05);
      return pushLimb(r.clone(), r, [elbow.x, elbow.z, 0.049, 3.25], elbow.y, bones, bones[0]).distanceTo(r);
    };
    expect(move(-0.6)).toBeGreaterThan(0.03);
    expect(move(-Math.PI / 2)).toBe(0);
  });

  it('a paenula hides the painted tunic on the shoulders under it, not the arm below them', () => {
    const rc = dressed({ garments: [{ kind: 'tunica', color: '#eee' }, { kind: 'paenula', color: '#543' }] });
    const { hide } = buildShells(rc)!;
    const p = rc.body.position;
    const y = rc.rig.joints[B.upperArmL * 3 + 1];
    let [front, bare, arm, gone] = [0, 0, 0, 0];
    for (let v = 0; v < hide.length; v++) {
      const [vx, vy, vz] = [Math.abs(p[v * 3]), p[v * 3 + 1], p[v * 3 + 2]];
      if (vx > 0.1 && vx < 0.17 && vy > y - 0.09 && vy < y - 0.02 && vz > 0.03) {
        front++;
        if (!hide[v]) bare++;
      }
      if (vx > 0.15 && vy < y - 0.16) {
        arm++;
        if (hide[v]) gone++;
      }
    }
    expect(front).toBeGreaterThan(20);
    expect(bare).toBe(0);
    expect(arm).toBeGreaterThan(100);
    expect(gone).toBeLessThan(arm * 0.1);
  });

  it('under armour the tunic is the same hung cloth, and a mail shirt has its skirt from it', () => {
    const worn = (kind: 'lorica-hamata' | 'lorica-segmentata' | 'leather') => dressed({ footwear: 'caligae', armor: { body: { kind, metal: 'iron' } } } as Partial<Appearance>);
    expect(bakedPlan(worn('lorica-segmentata')).ids).toEqual(['tunic_knee']);
    expect(bakedPlan(worn('leather')).tunic).toBe(false);
    const rc = worn('lorica-hamata');
    const skirt = fitBaked(rc, bakedPlan(rc)).garments[0];
    const g = buildShells(rc)!.geometry;
    const p = g.getAttribute('position');
    const surf = g.getAttribute('surf').array as Uint8Array;
    let [mail, low] = [0, Infinity];
    for (let i = 0; i < p.count; i++) {
      if (surf[i * 4 + 2] !== SURF.mail.pattern) continue;
      mail++;
      low = Math.min(low, p.getY(i));
    }
    const L = levels(rc.rig);
    let hem = Infinity;
    for (let i = 0; i < skirt.count; i++) hem = Math.min(hem, skirt.position[i * 3 + 1]);
    expect(mail).toBeGreaterThan(200);
    expect(low).toBeGreaterThan(L.crotch - 0.04);
    expect(hem).toBeLessThan(low - 0.1);
  });

  it('the clavi run one each side of the middle, front and back', () => {
    const rc = dressed({ garments: [{ kind: 'tunica', color: '#eee', clavi: 'wide' }] });
    for (const g of fitBaked(rc, bakedPlan(rc)).garments) {
      let [left, right] = [0, 0];
      for (let i = 0; i < g.count; i++) {
        if (g.clavus[i * 4 + 3] < 1.5) continue;
        const [u, c, h] = [g.clavus[i * 4], g.clavus[i * 4 + 1], g.clavus[i * 4 + 2]];
        expect(c).toBeGreaterThan(h);
        // Signed: a triangle from one side of a stripe to the other interpolates through it.
        if (Math.abs(u - c) < h) left++;
        if (Math.abs(u + c) < h) right++;
      }
      expect(left, g.id).toBeGreaterThan(3);
      expect(right, g.id).toBeGreaterThan(3);
    }
  });

  it('the belt lies on the cloth: outside the skirt under it, and close', () => {
    const rc = dressed({});
    const sh = buildShells(rc)!;
    const p = sh.geometry.getAttribute('position');
    const surf = sh.geometry.getAttribute('surf').array as Uint8Array;
    const skirt = fitBaked(rc, bakedPlan(rc)).garments.find((q) => q.id === 'tunic_knee')!;
    const L = levels(rc.rig);
    const r = (x: number, z: number) => Math.hypot(x, z);
    let belt = 0;
    for (let i = 0; i < p.count; i++) {
      if (surf[i * 4 + 2] !== SURF.leather.pattern || Math.abs(p.getY(i) - L.belt) > 0.02) continue;
      belt++;
      const th = Math.atan2(p.getZ(i), p.getX(i));
      let under = 0;
      for (let v = 0; v < skirt.count; v++) {
        const [x, y, z] = [skirt.position[v * 3], skirt.position[v * 3 + 1], skirt.position[v * 3 + 2]];
        if (Math.abs(y - L.belt) < 0.012 && Math.abs(Math.atan2(Math.sin(Math.atan2(z, x) - th), Math.cos(Math.atan2(z, x) - th))) < 0.08) under = Math.max(under, r(x, z));
      }
      if (!under) continue;
      expect(r(p.getX(i), p.getZ(i))).toBeGreaterThan(under - 0.004);
      expect(r(p.getX(i), p.getZ(i))).toBeLessThan(under + 0.045);
    }
    expect(belt).toBeGreaterThan(40);
  });

  it('a soldier in a plain tunic keeps the brass plates of the belt and its studded straps, clear of the skirt', () => {
    const rc = dressed({ footwear: 'caligae' });
    const L = levels(rc.rig);
    const geometry = buildShells(rc)!.geometry;
    const p = geometry.getAttribute('position');
    const surf = geometry.getAttribute('surf').array as Uint8Array;
    const skirt = fitBaked(rc, bakedPlan(rc)).garments.find((q) => q.id === 'tunic_knee')!;
    let plates = 0, studs = 0;
    for (let i = 0; i < p.count; i++) {
      if (surf[i * 4 + 2] !== SURF.bronze.pattern) continue;
      const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
      if (Math.abs(y - L.belt) < 0.03) { plates++; continue; }
      studs++;
      for (let v = 0; v < skirt.count; v++) {
        if (Math.abs(skirt.position[v * 3] - x) < 0.015 && Math.abs(skirt.position[v * 3 + 1] - y) < 0.015) expect(z).toBeGreaterThan(skirt.position[v * 3 + 2]);
      }
    }
    expect(plates).toBeGreaterThan(20);
    expect(studs).toBe(20);
  });

  it("a gladiator's broad belt covers the painted edge of the loincloth, clear of the body", () => {
    const rc = dressed({ footwear: 'barefoot', garments: [{ kind: 'subligaculum', color: '#eee' }, { kind: 'balteus', color: '#432' }] });
    const L = levels(rc.rig);
    const g = buildShells(rc)!.geometry;
    const p = g.getAttribute('position');
    let [low, high] = [Infinity, -Infinity];
    for (let i = 0; i < p.count; i++) {
      low = Math.min(low, p.getY(i));
      high = Math.max(high, p.getY(i));
    }
    const edge = L.iliac + 0.015 * L.s;
    expect(low).toBeLessThan(edge - 0.03);
    expect(high).toBeGreaterThan(edge + 0.02);
  });

  it('an apron is cut straight from the skirt and stands off it', () => {
    const rc = dressed({});
    const skirt = fitBaked(rc, bakedPlan(rc)).garments.find((q) => q.id === 'tunic_knee')!;
    const hem = 0.7;
    const a = apronOver(skirt, (_x, y, z) => Math.min(y - hem, z), 0.007, { r: 1, g: 1, b: 1 });
    expect(a.index.length / 3).toBeGreaterThan(100);
    const pts = new THREE.Vector3();
    let onHem = 0;
    for (let i = 0; i < a.count; i++) {
      pts.fromArray(a.position, i * 3);
      expect(pts.y).toBeGreaterThan(hem - 0.0075);
      expect(pts.z).toBeGreaterThan(-0.0075);
      if (Math.abs(pts.y - hem) < 0.0075) onHem++;
      expect(a.skinWeight[i * 4] + a.skinWeight[i * 4 + 1] + a.skinWeight[i * 4 + 2] + a.skinWeight[i * 4 + 3]).toBeCloseTo(1, 4);
    }
    expect(onHem).toBeGreaterThan(20);
  });

  for (const kind of ['calcei', 'caligae', 'soleae'] as const)
    it(`${kind} fit the foot: a sole under all of it, ${kind === 'calcei' ? 'the toes hidden' : 'the foot left bare between the straps'}`, () => {
      const rc = dressed({ footwear: kind });
      for (const lod of [0, 1]) {
        const tpl = bodies.get('male')!;
        const { piece, hide } = buildShoes(kind, tpl.lods[lod], tpl.index[lod], refRig('male'), lod, false);
        const pos = tpl.lods[lod].position;
        const box = new THREE.Box3().setFromArray(piece.position);
        let [n, hidden] = [0, 0];
        for (let v = 0; v < pos.length / 3; v++) {
          if (pos[v * 3 + 1] > 0.04) continue;
          n++;
          hidden += hide[v];
          expect(pos[v * 3 + 2]).toBeLessThan(box.max.z + 0.003);
          expect(pos[v * 3 + 2]).toBeGreaterThan(box.min.z - 0.003);
        }
        expect(hidden).toBe(kind === 'calcei' ? n : 0);
        expect(piece.index.length / 3).toBeLessThan(lod === 0 ? 2300 : 900);
        for (let i = 0; i < piece.count; i++) expect(piece.position[i * 3 + 1]).toBeLessThan(0.22);
      }
      // Near by the shoe is a piece of its own and the skin under it is painted bare; farther off it is paint.
      const leather = (lod: 0 | 2) => {
        const tpl = bodies.get('male')!;
        const paint = paintBody({ app: rc.app, rig: refRig('male'), body: tpl.lods[lod], index: tpl.index[lod], lod });
        let k = 0;
        for (let v = 0; v < paint.surf.length / 4; v++) if (tpl.lods[lod].position[v * 3 + 1] < 0.1 && paint.surf[v * 4 + 2] === SURF.leather.pattern) k++;
        return k;
      };
      expect(leather(0)).toBe(0);
      expect(leather(2)).toBeGreaterThan(5);
    });

  it('a calceus closes round the leg at its collar, near and far, and stands off trousers by as much as asked', () => {
    const tpl = bodies.get('male')!;
    const rig = refRig('male');
    for (const lod of [0, 1])
      for (const tucked of [0, 0.012]) {
        const { piece } = buildShoes('calcei', tpl.lods[lod], tpl.index[lod], rig, lod, false, tucked);
        const shoe = new TriGrid(piece.position, piece.index, 0.02);
        const leg = new TriGrid(tpl.lods[lod].position, tpl.index[lod], 0.02);
        const y = 0.16 * rig.s;
        for (let i = 0; i < 24; i++) {
          const [c, d] = [Math.cos((i / 24) * Math.PI * 2), Math.sin((i / 24) * Math.PI * 2)];
          const from = [rig.joints[B.footL * 3] + c * 0.09, y, rig.joints[B.footL * 3 + 2] + d * 0.09] as const;
          const a = shoe.raycast(...from, -c, 0, -d, 0.09);
          const b = leg.raycast(...from, -c, 0, -d, 0.09);
          expect(a).toBeGreaterThanOrEqual(0);
          if (b >= 0) expect(b - a).toBeGreaterThan(tucked * 0.8);
        }
      }
  });

  it("a person's shoes are the ones measured on their own feet, to a few millimetres, on a flat sole", () => {
    const tpl = bodies.get('male')!;
    for (const [height, build] of [[1.6, 'slight'], [1.85, 'heavy']] as const) {
      const rc = dressed({ height, build });
      for (const kind of ['calcei', 'caligae', 'soleae'] as const) {
        const own = buildShoes(kind, rc.body, tpl.index[0], rc.rig, 0, false).piece;
        const fit = fitShoes(kind, 'male', rc.body, rc.rig, 0, false, false)!.piece;
        const g = new TriGrid(own.position, own.index, 0.02);
        const low = Math.min(...own.position.filter((_, i) => i % 3 === 1));
        const hit = { tri: 0, u: 0, v: 0, d2: 0 };
        let flat = 0;
        for (let i = 0; i < fit.count; i++) {
          g.nearest(fit.position[i * 3], fit.position[i * 3 + 1], fit.position[i * 3 + 2], 0.1, hit);
          expect(Math.sqrt(hit.d2)).toBeLessThan(0.008);
          expect(fit.position[i * 3 + 1]).toBeGreaterThan(low - 0.001);
          if (fit.position[i * 3 + 1] < low + 0.001) flat++;
        }
        expect(flat).toBeGreaterThan(60);
      }
    }
  });

  it('a binding fitted back onto its own reference body returns the baked cloth', () => {
    const tpl = bodies.get('male')!;
    const bg = boundGarment('male', 'toga', 1, rulesFor('toga', 'male'))!;
    const out = { position: new Float32Array(bg.mesh.position.length), normal: new Float32Array(bg.mesh.normal.length) };
    fitGarment(bg.binding, tpl.lods[1], tpl.index[1], out);
    let worst = 0;
    for (let i = 0; i < out.position.length; i++) worst = Math.max(worst, Math.abs(out.position[i] - bg.mesh.position[i]));
    expect(worst).toBeLessThan(1e-4);
  });
});
