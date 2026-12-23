import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { Rng } from '../../../../core/Rng';
import type { Appearance, BeardStyle, HairStyle } from '../../../appearance';
import { computeRig } from '../../rig';
import { REAL_REFS, refRig } from '../refs';
import { morphBody, type BodyArrays } from '../morph';
import { buildBeard } from './beard';
import { buildGear } from './gear';
import { buildHair } from './hair';
import { GLOSS, LIT } from './hairMaterial';
import { CURLS, hairPixels, HAIR_TEX, HAIR_UV, LOCKS, type Rect } from './hairTexture';
import { headSurface } from './frame';
import { buildHead } from './index';
import { makeSkinPaint } from './paint';
import { PAINT_PARS } from './paintShader';
import { hairlineAt, hairlineOf, Scalp } from './scalp';
import { loadBody } from './testBody';

const STYLES: HairStyle[] = ['bald', 'cropped', 'curly-short', 'receding', 'long-tied', 'bun', 'braided-crown', 'trajanic-tower', 'veiled', 'vestal'];

function appFor(sex: 'male' | 'female', patch: Partial<Appearance> = {}): Appearance {
  return { ...REAL_REFS[sex], skin: '#c89a78', hair: { style: 'cropped', color: '#3a2a1e' }, garments: [], ...patch };
}

/** Checks every vertex of a hair/beard/gear geometry is sane; returns its bounding box. */
function check(geo: THREE.BufferGeometry, rigHeight: number) {
  const pos = geo.getAttribute('position');
  const idx = geo.index!;
  const sw = geo.getAttribute('skinWeight');
  const si = geo.getAttribute('skinIndex');
  for (let i = 0; i < pos.count; i++) {
    expect(Number.isFinite(pos.getX(i) + pos.getY(i) + pos.getZ(i))).toBe(true);
    let w = 0;
    for (let k = 0; k < 4; k++) {
      w += sw.getComponent(i, k);
      expect(si.getComponent(i, k)).toBeGreaterThanOrEqual(0);
    }
    expect(w).toBeCloseTo(1, 3);
  }
  for (let i = 0; i < idx.count; i++) expect(idx.getX(i)).toBeLessThan(pos.count);
  geo.computeBoundingBox();
  const bb = geo.boundingBox!;
  // Everything sits on the head (above the shoulders) and within a metre of the body's axis.
  expect(bb.max.y).toBeLessThan(rigHeight + 0.2);
  expect(bb.min.y).toBeGreaterThan(rigHeight * 0.55);
  expect(Math.max(Math.abs(bb.min.x), Math.abs(bb.max.x))).toBeLessThan(0.3);
  return bb;
}

describe('hair texture', () => {
  const px = hairPixels();
  const { w, h } = HAIR_TEX;
  /** Mean alpha (0 ... 1) of a rectangle given in fractions of a card's rectangle. */
  const cover = ([u0, u1, v0, v1]: Rect, a0: number, a1: number, b0: number, b1: number) => {
    let n = 0;
    let c = 0;
    for (let y = Math.ceil((v0 + (v1 - v0) * b0) * h); y < (v0 + (v1 - v0) * b1) * h; y++)
      for (let x = Math.ceil((u0 + (u1 - u0) * a0) * w); x < (u0 + (u1 - u0) * a1) * w; x++) {
        n++;
        c += px[(y * w + x) * 4 + 3] / 255;
      }
    return c / n;
  };
  it('locks are dense in the middle, thin out to points and leave no line at the root', () => {
    for (const k of [0, 1]) {
      const mid = cover(LOCKS[k], 0.2, 0.8, 0.3, 0.6);
      expect(mid, `lock ${k}`).toBeGreaterThan(0.6);
      expect(cover(LOCKS[k], 0, 1, 0, 0.01), `root of lock ${k}`).toBeLessThan(0.5);
      expect(cover(LOCKS[k], 0, 1, 0.94, 1), `tip of lock ${k}`).toBeLessThan(mid * 0.5);
    }
    expect(cover(LOCKS[2], 0, 1, 0.3, 0.6)).toBeLessThan(cover(LOCKS[0], 0, 1, 0.3, 0.6));
    // Nothing at a card's long sides: a cut hair would draw the card's edge.
    for (const r of LOCKS) expect(cover(r, 0, 0.015, 0, 1) + cover(r, 0.985, 1, 0, 1)).toBeLessThan(0.1);
  });
  it('curls are dense in the middle and gone at the rim, the plait is closed', () => {
    for (const k of [0, 1, 2]) {
      const mid = cover(CURLS[k], 0.35, 0.65, 0.35, 0.65);
      // Clump 2 is the loose one: hair with holes in it.
      if (k === 2) expect(cover(CURLS[k], 0.2, 0.8, 0.2, 0.8)).toBeLessThan(cover(CURLS[0], 0.2, 0.8, 0.2, 0.8) - 0.1);
      expect(mid, `clump ${k}`).toBeGreaterThan(k === 2 ? 0.5 : 0.75);
      expect(cover(CURLS[k], 0, 1, 0, 0.02) + cover(CURLS[k], 0, 1, 0.98, 1) + cover(CURLS[k], 0, 0.02, 0, 1) + cover(CURLS[k], 0.98, 1, 0, 1), `rim of clump ${k}`).toBeLessThan(0.05);
    }
    expect(cover([...HAIR_UV.plait, 0, 1], 0.3, 0.7, 0, 1)).toBeGreaterThan(0.98);
  });
  it('curls hold the direction of their hairs, in every direction', () => {
    const [u0, u1, v0, v1] = CURLS[0];
    const hist = new Array(6).fill(0);
    let n = 0;
    for (let y = Math.ceil(v0 * h); y < v1 * h; y++)
      for (let x = Math.ceil(u0 * w); x < u1 * w; x++) {
        const o = (y * w + x) * 4;
        if (px[o + 3] < 200) continue;
        n++;
        hist[Math.min(5, Math.floor((px[o + 2] / 256) * 6))]++;
      }
    for (let k = 0; k < 6; k++) expect(hist[k] / n, `direction ${k}`).toBeGreaterThan(0.08);
    // The ringlet winds round its eye: on the right of it hair runs up and down, above and below it across.
    const [a0, a1, b0, b1] = CURLS[3];
    let sum = 0;
    let m = 0;
    for (let k = 0; k < 720; k++) {
      const a = (k / 720) * Math.PI * 2;
      const x = Math.round(((a0 + a1) / 2 + Math.cos(a) * 0.3 * (a1 - a0)) * w);
      const y = Math.round(((b0 + b1) / 2 + Math.sin(a) * 0.3 * (b1 - b0)) * h);
      const o = (y * w + x) * 4;
      if (px[o + 3] < 200) continue;
      sum += Math.abs(Math.cos((px[o + 2] / 255) * Math.PI - a - Math.PI / 2));
      m++;
    }
    expect(m).toBeGreaterThan(200);
    expect(sum / m).toBeGreaterThan(0.75);
  });
  it('the sheet holds the full range of ranks: it thins out hair by hair', () => {
    const [u0, u1] = HAIR_UV.fade;
    const hist = new Array(5).fill(0);
    let n = 0;
    for (let y = 0; y < h; y += 7)
      for (let x = Math.ceil(u0 * w); x < u1 * w; x++, n++) hist[Math.min(4, Math.floor((px[(y * w + x) * 4 + 3] / 256) * 5))]++;
    for (let k = 0; k < 5; k++) expect(hist[k] / n, `ranks ${k}`).toBeGreaterThan(0.06);
  });
  it('is deterministic', () => {
    expect(Buffer.from(hairPixels(3)).equals(Buffer.from(hairPixels(3)))).toBe(true);
  });
});

/** Most hair triangles per head (LOD 0 / 1 / 2), a little over what they measure (docs/modules/avatar-real-head.md): a crowd pays for every one. */
const BUDGET: Record<Exclude<HairStyle, 'bald'>, [number, number, number]> = {
  cropped: [3100, 950, 300],
  'curly-short': [2550, 1000, 350],
  receding: [2304, 760, 260],
  'long-tied': [1850, 640, 250],
  bun: [2546, 630, 260],
  'braided-crown': [2800, 700, 310],
  'trajanic-tower': [2450, 790, 310],
  veiled: [1584, 600, 210],
  vestal: [1584, 600, 210],
};
const BEARD_BUDGET: Record<'short' | 'full', [number, number, number]> = { short: [1500, 490, 210], full: [2100, 570, 230] };

describe('hair and beards on the real heads', () => {
  for (const sex of ['male', 'female'] as const) {
    for (const style of STYLES) {
      it(`${sex} ${style}: sane geometry at every LOD, fewer cards further away`, () => {
        const app = appFor(sex, { hair: { style, color: '#6a4a2a' } });
        const rig = computeRig(app);
        const H = headSurface(loadBody(sex), rig, sex);
        const tris: number[] = [];
        for (const lod of [0, 1, 2] as const) {
          const h = buildHair({ H, style, color: new THREE.Color(0.1, 0.05, 0.02), rng: new Rng(5), lod, helmet: false, age: 'adult' });
          if (style === 'bald') {
            expect(h).toBeNull();
            continue;
          }
          expect(h).not.toBeNull();
          check(h!.geometry, rig.height);
          tris.push(h!.triangles);
        }
        if (style !== 'bald') {
          expect(tris[0]).toBeGreaterThan(tris[1]);
          expect(tris[1]).toBeGreaterThanOrEqual(tris[2]);
          for (let k = 0; k < 3; k++) expect(tris[k], `${sex} ${style} lod ${k}: ${tris.join('/')}`).toBeLessThanOrEqual(BUDGET[style][k]);
        }
      });
    }
  }

  for (const beard of ['stubble', 'short', 'full'] as BeardStyle[]) {
    it(`beard ${beard}`, () => {
      const app = appFor('male');
      const rig = computeRig(app);
      const H = headSurface(loadBody('male'), rig, 'male');
      for (const lod of [0, 1, 2] as const) {
        const b = buildBeard(H, beard, new THREE.Color(0.1, 0.05, 0.02), new Rng(2), lod);
        if (beard === 'stubble') expect(b).toBeNull();
        else {
          expect(b).not.toBeNull();
          const bb = check(b!.geometry, rig.height);
          // A beard hangs from the jaw: it reaches below the chin only when full.
          if (beard === 'full') expect(bb.min.y).toBeLessThan(H.chin);
          expect(bb.max.y).toBeLessThan(H.crown - 0.05);
          expect(b!.triangles, `${beard} lod ${lod}`).toBeLessThanOrEqual(BEARD_BUDGET[beard as 'short' | 'full'][lod]);
        }
      }
    });
  }

  it('the same seed gives the same hair', () => {
    const app = appFor('male', { hair: { style: 'curly-short', color: '#222' } });
    const H = headSurface(loadBody('male'), computeRig(app), 'male');
    const run = () => buildHair({ H, style: 'curly-short', color: new THREE.Color(0.1, 0.1, 0.1), rng: new Rng(9), lod: 0, helmet: false, age: 'adult' })!.geometry.getAttribute('position').array;
    expect(Array.from(run())).toEqual(Array.from(run()));
  });
});

describe('the hairline and the scalp', () => {
  const app = appFor('male');
  const body = loadBody('male');
  const rig = computeRig(app);
  const H = headSurface(body, rig, 'male');
  const earTop = 0.56;
  const build = (patch: Partial<Parameters<typeof buildHair>[0]> = {}) =>
    buildHair({ H, style: 'cropped', color: new THREE.Color(0.1, 0.05, 0.02), rng: new Rng(5), lod: 0, helmet: false, age: 'adult', body: () => body, ...patch })!;
  /** Highest point of hair in front, as a fraction of the head, and vertices above it. */
  const above = (geo: THREE.BufferGeometry, yf: number) => {
    const p = geo.getAttribute('position');
    let n = 0;
    for (let i = 0; i < p.count; i++) if ((p.getY(i) - H.chin) / H.H > yf) n++;
    return n;
  };

  it('comes down before and over the ear (it was cut off at 0.69 of the head: everyone was shaved at the sides)', () => {
    const m = hairlineOf('cropped', false, earTop);
    const f = hairlineOf('bun', true, earTop);
    for (const l of [m, f]) {
      expect(hairlineAt(l, 0)).toBeGreaterThan(0.77);
      expect(hairlineAt(l, 100)).toBeCloseTo(earTop + 0.02, 5);
      expect(hairlineAt(l, 180)).toBeLessThan(0.3);
      for (let d = 1; d <= 180; d++) expect(Math.abs(hairlineAt(l, d) - hairlineAt(l, d - 1)), `step at ${d}`).toBeLessThan(0.035);
    }
    expect(hairlineAt(m, 76)).toBeLessThan(earTop);
    // Hair does grow there: below the old line, at the side of the head.
    const p = build().geometry.getAttribute('position');
    let side = 0;
    for (let i = 0; i < p.count; i++) if (Math.abs(p.getX(i)) > 0.055 && (p.getY(i) - H.chin) / H.H < 0.67) side++;
    expect(side).toBeGreaterThan(100);
  });

  it('is drawn by the painted scalp with the same knots', () => {
    const glsl = PAINT_PARS.slice(PAINT_PARS.indexOf('float pt_hairline'), PAINT_PARS.indexOf('float pt_beardTop'));
    for (const knots of ['8.0, 30.0', '48.0, 72.0', '80.0, 88.0', '112.0, 136.0']) expect(glsl).toContain(knots);
  });

  it('lies on the skin (the head table stands up to a centimetre off it on the forehead)', () => {
    const S = new Scalp(H, hairlineOf('cropped', false, earTop), () => body);
    const v = new THREE.Vector3();
    let n = 0;
    let far = 0;
    for (let i = 0; i < body.position.length / 3; i++) {
      v.fromArray(body.position, i * 3);
      const yf = (v.y - H.chin) / H.H;
      if (yf < 0.8 || Math.abs(v.x) > 0.09) continue;
      const d = v.clone().sub(S.c);
      const r = d.length();
      n++;
      if (Math.abs(S.at(d.normalize(), 0).sub(S.c).length() - r) > 0.0025) far++;
    }
    expect(n).toBeGreaterThan(100);
    expect(far / n).toBeLessThan(0.05);
  });

  it("a court lady's diadem of curls is a crescent: high over the brow, nothing at the ears", () => {
    const fb = loadBody('female');
    const F = headSurface(fb, computeRig(appFor('female')), 'female');
    for (const lod of [0, 1] as const) {
      const g = buildHair({ H: F, style: 'trajanic-tower', color: new THREE.Color(0.1, 0.05, 0.02), rng: new Rng(5), lod, helmet: false, age: 'adult', body: () => fb })!.geometry;
      const S = new Scalp(F, hairlineOf('trajanic-tower', true, earTop), () => fb);
      const p = g.getAttribute('position');
      const top = [0, 0, 0];
      for (let i = 0; i < p.count; i++) {
        const v = new THREE.Vector3().fromBufferAttribute(p, i);
        const deg = (Math.abs(Math.atan2(v.x, v.z - S.c.z)) * 180) / Math.PI;
        if (deg > 90) continue;
        const d = v.clone().sub(S.c).normalize();
        const k = deg < 25 ? 0 : deg < 76 ? 1 : 2;
        top[k] = Math.max(top[k], v.distanceTo(S.at(d, 0)) / F.hs);
      }
      expect(top[0], `lod ${lod}: ${top}`).toBeGreaterThan(0.035);
      expect(top[2]).toBeLessThan(top[0] * 0.6);
    }
  });

  it('a man under a drawn-up toga keeps his short hair, only where it shows', () => {
    const veiled = build({ style: 'veiled' });
    const cropped = build();
    expect(veiled.triangles).toBeLessThan(cropped.triangles * 0.7);
    // Sideburns, which a woman's parted hair (what he used to get) has not.
    const burns = (geo: THREE.BufferGeometry) => {
      const S = new Scalp(H, hairlineOf('cropped', false, earTop), () => body);
      const p = geo.getAttribute('position');
      let n = 0;
      for (let i = 0; i < p.count; i++) {
        const { yf, deg } = S.place(new THREE.Vector3().fromBufferAttribute(p, i).sub(S.c).normalize());
        if (yf < 0.54 && deg > 60 && deg < 82) n++;
      }
      return n;
    };
    expect(burns(veiled.geometry)).toBeGreaterThan(5);
    veiled.geometry.computeBoundingBox();
    cropped.geometry.computeBoundingBox();
    expect(veiled.geometry.boundingBox!.max.y).toBeLessThan(cropped.geometry.boundingBox!.max.y + 0.001);
  });

  it('lies flat under a felt cap and its locks stay below the rim', () => {
    for (const style of ['cropped', 'curly-short', 'receding'] as HairStyle[]) {
      const free = build({ style });
      const hat = build({ style, hat: true });
      expect(hat.triangles, style).toBeLessThan(free.triangles);
      // A balding man has next to nothing up there anyway.
      if (style !== 'receding') expect(above(hat.geometry, 0.85), style).toBeLessThan(above(free.geometry, 0.85) * 0.6);
    }
  });
});

describe('hair material', () => {
  it('finds the lines it replaces in the lighting of this three.js', () => {
    expect(THREE.ShaderChunk.lights_physical_pars_fragment).toContain(LIT);
    expect(THREE.ShaderChunk.lights_physical_pars_fragment).toContain(GLOSS);
    expect(THREE.ShaderChunk.normal_fragment_begin).toContain('normal *= faceDirection;');
  });
});

describe('helmets and veils on the real head', () => {
  it('fits a helmet through the measured surface', () => {
    const app = appFor('male', { armor: { helmet: { kind: 'imperial-gallic', metal: 'iron' } } });
    const rig = computeRig(app);
    const H = headSurface(loadBody('male'), rig, 'male');
    const g = buildGear(app, rig, H, 0);
    expect(g).not.toBeNull();
    const bb = check(g!.geometry, rig.height);
    // The bowl covers the crown and stays within a few centimetres of the skull.
    expect(bb.max.y).toBeGreaterThan(H.crown);
    expect(bb.max.y).toBeLessThan(H.crown + 0.1);
    expect(bb.max.x).toBeLessThan(H.radii.x + 0.12);
  });
  it('fits a veil, and the Vestal gets the infula too', () => {
    for (const style of ['veiled', 'vestal'] as const) {
      const app = appFor('female', { hair: { style, color: '#2a1c14' }, garments: [{ kind: 'palla', color: '#8a3a52' }] });
      const rig = computeRig(app);
      const H = headSurface(loadBody('female'), rig, 'female');
      const g = buildGear(app, rig, H, 0)!;
      expect(g).not.toBeNull();
      check(g.geometry, rig.height);
      g.geometry.computeBoundingBox();
      // The veil drapes onto the shoulders.
      expect(g.geometry.boundingBox!.min.y).toBeLessThan(H.chin);
    }
  });
  it('builds nothing for a bare head', () => {
    const app = appFor('male');
    const rig = computeRig(app);
    expect(buildGear(app, rig, headSurface(loadBody('male'), rig, 'male'), 0)).toBeNull();
  });
});

describe('buildHead', () => {
  it('returns skinned objects, a measured frame and a skin paint, per the wave-2 interface', () => {
    const app = appFor('female', { hair: { style: 'bun', color: '#2a1c14' }, age: 'old' });
    const rig = computeRig(app);
    const head = buildHead({ app, rig, sex: 'female', lod: 0, body: loadBody('female') });
    expect(head.objects.length).toBeGreaterThan(0);
    for (const o of head.objects) expect((o as THREE.SkinnedMesh).isSkinnedMesh).toBe(true);
    expect(head.frame.crown).toBeCloseTo(rig.height, 1);
    expect(head.frame.chin).toBeLessThan(head.frame.brow);
    expect(head.frame.brow).toBeLessThan(head.frame.crown);
    expect(head.frame.ears).toBeGreaterThan(head.frame.chin);
    expect(head.frame.centre.y).toBeGreaterThan(head.frame.chin);
    expect(head.skinPaint.misc.z).toBe(1);
    head.setLod(2);
    head.setLod(0);
    head.dispose();
  });
  it('skin paint places the eyes above the mouth in the reference frame, for both sexes', () => {
    for (const sex of ['male', 'female'] as const) {
      const app = appFor(sex, { beard: sex === 'male' ? 'full' : undefined });
      const rig = computeRig(app);
      const H = headSurface(loadBody(sex), rig, sex);
      const p = makeSkinPaint(app, H, rig, false);
      expect(p.eye.y).toBeGreaterThan(p.face.x);
      expect(p.face.y).toBeLessThan(p.eye.y);
      expect(p.face.y).toBeGreaterThan(p.face.x);
      expect(p.head.w).toBeGreaterThan(p.eye.y);
      expect(p.misc.x).toBe(sex === 'male' ? 3 : 0);
    }
  });
  it('paints the face at the same place on a body morphed to a shorter or taller rig (reference-head frame)', () => {
    for (const sex of ['male', 'female'] as const) {
      const base = loadBody(sex);
      const refApp = appFor(sex);
      const refPaint = makeSkinPaint(refApp, headSurface(base, refRig(sex), sex), refRig(sex), false);
      for (const height of [1.45, 1.92]) {
        const app = appFor(sex, { height });
        const rig = computeRig(app);
        const out = { position: new Float32Array(base.position.length), normal: new Float32Array(base.normal.length) };
        morphBody(base, refRig(sex), rig, out);
        const body: BodyArrays = { ...base, position: out.position, normal: out.normal };
        // RealBody measures the morphed body (inRig): the paint must not depend on that.
        const p = makeSkinPaint(app, headSurface(body, rig, sex, true), rig, false);
        expect(p.headK).toBeCloseTo(rig.headH / refRig(sex).headH, 4);
        expect(p.headJ.y).toBeCloseTo(rig.joints[4 * 3 + 1], 5);
        for (const [a, b] of [[p.eye, refPaint.eye], [p.face, refPaint.face], [p.head, refPaint.head]] as const)
          for (const c of ['x', 'y', 'z'] as const) expect(Math.abs(a[c] - b[c]), `${sex} ${height} ${c}`).toBeLessThan(0.004);
        expect(Math.abs(p.head.w - refPaint.head.w)).toBeLessThan(0.004);
      }
    }
  });
  it('different people get different paint keys, the same person the same', () => {
    const a = appFor('male', { skin: '#a07050' });
    const b = appFor('male', { skin: '#e0b090' });
    const key = (x: Appearance) => {
      const rig = computeRig(x);
      return makeSkinPaint(x, headSurface(loadBody('male'), rig, 'male'), rig, false).key;
    };
    expect(key(a)).toBe(key({ ...a }));
    expect(key(a)).not.toBe(key(b));
  });
});
