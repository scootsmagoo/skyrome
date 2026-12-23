import { describe, expect, it } from 'vitest';
import type { Appearance } from '../../../appearance';
import { refRig } from '../refs';
import { applyFace, eyeShift, FACE_AXES, FACE_MARKS, faceKey, faceOf, faceShapes, restingLids, type Face } from './identity';
import { loadFitted } from './testBody';
import { B } from '../../rig';

const person = (o: Partial<Appearance> = {}): Appearance => ({ sex: 'male', age: 'adult', build: 'average', height: 1.7, skin: '#c89a78', hair: { style: 'short', color: '#2a1c12' }, garments: [], ...o }) as Appearance;
const crowd = (o: Partial<Appearance> = {}, n = 200) => Array.from({ length: n }, (_, i) => faceOf(person({ height: 1.5 + i * 0.001, ...o })));
const mean = (fs: Face[], k: keyof Face) => fs.reduce((s, f) => s + f[k], 0) / fs.length;

describe('whose face it is', () => {
  it('one look, one face, whatever they wear and however the hair is cut', () => {
    const a = person();
    const b = person({ garments: [{ kind: 'tunic', color: '#ffffff' }] as never, hair: { ...a.hair, style: 'long' } as never });
    expect(faceKey(b)).toBe(faceKey(a));
    expect(faceOf(b)).toEqual(faceOf(a));
    expect(faceOf(person({ height: 1.71 }))).not.toEqual(faceOf(a));
  });

  it('people differ on every axis, and nobody leaves the natural range', () => {
    const fs = crowd();
    for (const k of FACE_AXES) {
      const m = mean(fs, k);
      const sd = Math.sqrt(fs.reduce((s, f) => s + (f[k] - m) ** 2, 0) / fs.length);
      expect(sd, k).toBeGreaterThan(0.35);
      expect(Math.max(...fs.map((f) => Math.abs(f[k]))), k).toBeLessThanOrEqual(3);
    }
  });

  it('women have finer jaws and brows than men, the old hollower cheeks and longer ears than the young', () => {
    const men = crowd();
    const women = crowd({ sex: 'female' });
    expect(mean(women, 'jawWide')).toBeLessThan(mean(men, 'jawWide') - 0.5);
    expect(mean(women, 'browRidge')).toBeLessThan(mean(men, 'browRidge') - 0.8);
    const old = crowd({ age: 'old' });
    expect(mean(old, 'cheeksFull')).toBeLessThan(mean(men, 'cheeksFull') - 0.7);
    expect(mean(old, 'earsLong')).toBeGreaterThan(mean(men, 'earsLong') + 0.8);
    expect(restingLids(person({ age: 'old' }))).toBeGreaterThan(restingLids(person({ age: 'child' })));
    for (const f of crowd().keys()) expect(restingLids(person({ height: 1.5 + f / 1000, age: 'old' }))).toBeLessThan(0.3);
  });
});

describe('the shapes', () => {
  for (const sex of ['male', 'female'] as const) {
    const { lods } = loadFitted(sex);
    const rig = refRig(sex);
    const shapes = lods.map((l) => faceShapes(l, sex, rig));
    const wear = (lod: number, face: Face) => {
      const p = lods[lod].position.slice();
      const n = lods[lod].normal.slice();
      applyFace(shapes[lod], face, p, n);
      return { p, n };
    };

    it(`${sex}: only the head moves, by millimetres, and the normals stay unit length`, () => {
      const body = lods[0];
      for (const f of crowd({ sex }, 25)) {
        const { p, n } = wear(0, f);
        let most = 0;
        for (let v = 0; v < p.length / 3; v++) {
          const d = Math.hypot(p[v * 3] - body.position[v * 3], p[v * 3 + 1] - body.position[v * 3 + 1], p[v * 3 + 2] - body.position[v * 3 + 2]);
          most = Math.max(most, d);
          if (d === 0) continue;
          let w = 0;
          for (let k = 0; k < 4; k++) if (body.skinIndex[v * 4 + k] === B.head) w += body.skinWeight[v * 4 + k];
          expect(w).toBeGreaterThan(0);
          expect(Math.hypot(n[v * 3], n[v * 3 + 1], n[v * 3 + 2])).toBeCloseTo(1, 4);
        }
        expect(most).toBeGreaterThan(0.002);
        expect(most).toBeLessThan(0.022);
      }
    });

    it(`${sex}: the lids go with the eye, whatever else the face does`, () => {
      const [ex, ey, ez] = FACE_MARKS[sex].eye;
      const J = [0, 1, 2].map((k) => rig.joints[B.head * 3 + k]);
      const face = Object.fromEntries(FACE_AXES.map((k) => [k, 2])) as Face;
      const { p } = wear(0, face);
      const s = eyeShift(face);
      let n = 0;
      for (let v = 0; v < p.length / 3; v++) {
        const q = [0, 1, 2].map((k) => lods[0].position[v * 3 + k]);
        if (q[0] < 0 || Math.hypot(q[0] - J[0] - ex, q[1] - J[1] - ey, q[2] - J[2] - ez) > 0.016) continue;
        n++;
        for (let k = 0; k < 3; k++) expect(p[v * 3 + k] - q[k]).toBeCloseTo(s[k], 5);
      }
      expect(n).toBeGreaterThan(20);
    });

    it(`${sex}: the far LODs wear the same face`, () => {
      const f = crowd({ sex }, 1)[0];
      const wide = (lod: number) => {
        const { p } = wear(lod, f);
        let top = -9;
        for (let v = 0; v < p.length / 3; v++) top = Math.max(top, p[v * 3 + 1]);
        return top;
      };
      expect(Math.abs(wide(1) - wide(0))).toBeLessThan(0.004);
      expect(Math.abs(wide(2) - wide(0))).toBeLessThan(0.008);
    });
  }
});
