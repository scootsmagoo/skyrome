import { describe, expect, it } from 'vitest';
import { computeRig } from '../../rig';
import { PATTERN, SkinBuilder } from '../../SkinBuilder';
import { refRig } from '../refs';
import { farEyes, farFace, patternAt } from './farFace';
import { FACE_AXES, FACE_MARKS, type Face } from './identity';
import { loadFitted } from './testBody';

describe('the face of LOD 1', () => {
  for (const sex of ['male', 'female'] as const) {
    const f = loadFitted(sex);
    it(`${sex}: the pattern's lips, brows and nostrils fall on the template's`, () => {
      const m = FACE_MARKS[sex];
      expect(patternAt(sex, 0, m.mouth[1], m.mouth[2])[1]).toBeCloseTo(0.245, 3);
      expect(patternAt(sex, m.mouth[0], m.mouth[1], 0.1)[0]).toBeCloseTo(0.34, 1);
      expect(patternAt(sex, -m.eye[0], m.eye[1], m.eye[2])[0]).toBeCloseTo(-0.446, 2);
      expect(patternAt(sex, m.eye[0], m.brow[0], m.brow[1])[1]).toBeCloseTo(0.628, 1);
      // Beside and behind the face: no feature's place.
      expect(patternAt(sex, 0.06, m.brow[0], 0.02)[0]).toBe(1);
      expect(patternAt(sex, 0, m.brow[0], -0.08)[1]).toBe(0);
    });
    it(`${sex}: only the head's skin takes it: cloth and the body keep theirs`, () => {
      const body = f.lods[1];
      const n = body.position.length / 3;
      const surf = new Uint8Array(n * 4);
      for (let v = 0; v < n; v++) surf[v * 4 + 2] = v % 7 === 0 ? PATTERN.wool : PATTERN.skin;
      farFace(sex, body, surf, refRig(sex));
      let face = 0;
      for (let v = 0; v < n; v++) {
        if (v % 7 === 0) expect(surf[v * 4 + 2]).toBe(PATTERN.wool);
        if (surf[v * 4 + 2] !== PATTERN.face) continue;
        face++;
        expect(body.position[v * 3 + 1]).toBeGreaterThan(refRig(sex).height * 0.78);
      }
      expect(face).toBeGreaterThan(150);
    });
    it(`${sex}: two eyes, 36 triangles, facing out of their sockets`, () => {
      const b = new SkinBuilder();
      const face = Object.fromEntries(FACE_AXES.map((k) => [k, 0])) as Face;
      const rig = computeRig({ sex, age: 'adult', build: 'average', height: 1.7 });
      farEyes(b, sex, f.centers.map(([x, y, z]) => ({ x, y, z })), face, refRig(sex), rig);
      expect(b.triangleCount).toBe(36);
      const g = b.build();
      const nz = g.getAttribute('normal');
      for (let i = 0; i < nz.count; i++) expect(nz.getZ(i)).toBeGreaterThan(0.2);
    });
  }
});
