import * as THREE from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import { archUVs, bandUVs, COURSE, voussoirV } from '../src/arch/common/voussoir';
import { MeshBuilder } from '../src/gfx/MeshBuilder';
import { MATERIAL_RECIPES, UV_METERS } from '../src/gfx/textures/catalog';
import { bakeCourses, type ProcImage } from '../src/gfx/textures/procedural';
import { applyShaderPatch, setNearMaterialDetail } from '../src/gfx/textures/shaderPatch';

/** The mesh names in a builder that holds one marble box. */
const materialOf = (w: number, h: number, d: number, m?: THREE.Matrix4) => {
  const b = new MeshBuilder();
  b.box('marble', w, h, d, m);
  return (b.build('t').children[0] as THREE.Mesh).name;
};

describe('cut stone', () => {
  afterEach(() => setNearMaterialDetail(true));

  it('builds wall-sized marble boxes of blocks and keeps slabs and mouldings whole', () => {
    expect(materialOf(1, 5, 1)).toMatch(/marble_ashlar$/);
    expect(materialOf(8, 1.4, 0.5)).toMatch(/marble_ashlar$/);
    expect(materialOf(1, 1, 1, new THREE.Matrix4().makeScale(6, 4, 0.5))).toMatch(/marble_ashlar$/);
    expect(materialOf(8, 0.3, 1)).toMatch(/marble$/);
    expect(materialOf(0.4, 3, 0.4)).toMatch(/marble$/);
  });

  it('has whole courses in the stone maps, so blocks and bedding agree', () => {
    for (const id of ['marble_ashlar', 'travertine', 'tufa', 'peperino'] as const) expect(MATERIAL_RECIPES[id].ashlar!.block[1], id).toBe(COURSE);
  });

  it('cuts the joints in the shader, but not on Low', () => {
    const opts = { ashlar: { block: [1.5, 0.6] as [number, number], joint: 0.01, tone: 0.1 }, tile: [2, 2] as const };
    const m = new THREE.MeshStandardMaterial();
    applyShaderPatch(m, opts);
    expect(m.defines).toHaveProperty('SK_ASHLAR');
    setNearMaterialDetail(false);
    const low = new THREE.MeshStandardMaterial();
    applyShaderPatch(low, opts);
    expect(low.defines).not.toHaveProperty('SK_ASHLAR');
  });

  it('bakes two courses into the sheet for Low', () => {
    const S = 64;
    const img = { size: S, color: new Uint8ClampedArray(S * S * 4).fill(200) } as ProcImage;
    bakeCourses(img);
    const at = (x: number, y: number) => img.color[(y * S + x) * 4];
    expect(at(5, 0)).toBeLessThan(160);
    expect(at(5, 32)).toBeLessThan(160);
    expect(at(Math.round(0.31 * S), 10)).toBeLessThan(160);
    expect(at(5, 10)).toBe(200);
    expect(img.color[3]).toBe(200);
  });

  it('puts a keystone at the crown and level joints at both springings', () => {
    for (const r of [0.8, 1.7, 3.1, 6]) {
      expect(voussoirV(0, r)).toBe(0);
      const crown = voussoirV(Math.PI / 2, r) / COURSE;
      expect(crown % 1).toBeCloseTo(0.5);
      expect((voussoirV(Math.PI, r) / COURSE) % 2).toBeCloseTo(1);
      // wedge blocks of about half a metre
      const size = ((Math.PI / 2) * r) / crown;
      expect(size).toBeGreaterThan(0.3);
      expect(size).toBeLessThan(0.8);
    }
  });

  it('runs the courses along the soffit and round the band', () => {
    const r = 2;
    // a half tube along z: the soffit alone
    const tube = new THREE.CylinderGeometry(r, r, 1, 16, 1, true, 0, Math.PI).rotateX(Math.PI / 2).rotateZ(Math.PI);
    const p0 = tube.getAttribute('position');
    let minY = Infinity;
    for (let i = 0; i < p0.count; i++) minY = Math.min(minY, p0.getY(i));
    if (minY < -0.1) tube.rotateZ(minY < -1.9 ? Math.PI : Math.PI / 2);
    const g = archUVs(tube, 0, 0, r);
    const pos = g.getAttribute('position');
    const uv = g.getAttribute('uv');
    let checked = 0;
    for (let i = 0; i < pos.count; i++) {
      const a = Math.atan2(pos.getY(i), pos.getX(i));
      if (a < 0.01 || a > Math.PI - 0.01) continue;
      expect(uv.getY(i) * UV_METERS).toBeCloseTo(voussoirV(a, r), 3);
      expect(uv.getX(i) * UV_METERS).toBeCloseTo(pos.getZ(i), 3);
      checked++;
    }
    expect(checked).toBeGreaterThan(20);
    const ring = bandUVs(new THREE.RingGeometry(r, r + 0.6, 16, 1, 0, Math.PI), 0, 0, r);
    const rp = ring.getAttribute('position');
    const ru = ring.getAttribute('uv');
    // no triangle is stretched over more than a course or so
    for (let i = 0; i < rp.count; i += 3) {
      const v = [0, 1, 2].map((k) => ru.getY(i + k));
      expect(Math.max(...v) - Math.min(...v)).toBeLessThan(1);
    }
  });
});
