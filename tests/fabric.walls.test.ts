import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { Draw } from '../src/arch/fabric/draw';
import { insula } from '../src/arch/fabric/insula';
import { COURSE, RIDGE_SPACING, roof } from '../src/arch/fabric/roof';
import { CELLS, weatherWall, type WeatherSpec } from '../src/arch/fabric/stains';
import { MeshBuilder } from '../src/gfx/MeshBuilder';
import { MATERIAL_RECIPES, UV_METERS } from '../src/gfx/textures/catalog';
import { getMaterial } from '../src/gfx/materials';
import { roofProjectUVs, boxProjectUVs } from '../src/gfx/uv';
import { coat } from '../src/world/city/massing';
import { BatchPool } from '../src/world/city/batches';

const meshOf = (g: THREE.Object3D, mat: string) => {
  let r: THREE.Mesh | undefined;
  g.traverse((o) => { if ((o as THREE.Mesh).isMesh && (o as THREE.Mesh).name.endsWith(`:${mat}`)) r = o as THREE.Mesh; });
  return r;
};
/** The triangles of a mesh: three positions and three uvs each. */
function tris(m: THREE.Mesh) {
  const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry;
  const p = g.getAttribute('position'), t = g.getAttribute('uv');
  return Array.from({ length: p.count / 3 }, (_, i) => [0, 1, 2].map((k) => ({ p: new THREE.Vector3().fromBufferAttribute(p, i * 3 + k), uv: [t.getX(i * 3 + k), t.getY(i * 3 + k)] })));
}

describe('wall weathering (stains.ts)', () => {
  const openings = [{ x0: -3, x1: -2, y0: 1.2, y1: 2.6 }, { x0: 1, x1: 3, y0: 0, y1: 2.8 }, { x0: -0.5, x1: 0.5, y0: 5, y1: 6.4 }];
  const spec = (seed: number): WeatherSpec => ({ x0: -6, x1: 6, top: 8, openings, sills: [openings[0], openings[2]], courses: [4.2, 7.4], ground: () => 0, plaster: true, corners: [seed, seed + 1], seed, wealth: 0 });
  const build = (seed: number) => { const b = new MeshBuilder(); weatherWall(new Draw(b), spec(seed)); return b.build('w'); };

  it('plaster is lost only on the wall itself, never over an opening; nothing stains one', () => {
    let patches = 0;
    for (let seed = 1; seed < 40; seed++) {
      const g = build(seed);
      for (const mat of ['wall_damage', 'wall_stain']) {
        const m = meshOf(g, mat);
        if (!m) continue;
        for (const t of tris(m)) {
          patches++;
          const xs = t.map((v) => v.p.x), ys = t.map((v) => v.p.y);
          const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
          expect(x0).toBeGreaterThanOrEqual(-6.001);
          expect(x1).toBeLessThanOrEqual(6.001);
          for (const o of openings) expect(x0 < o.x1 - 0.001 && x1 > o.x0 + 0.001 && y0 < o.y1 - 0.001 && y1 > o.y0 + 0.001, `${mat} over an opening, seed ${seed}`).toBe(false);
          for (const v of t) expect(v.p.z).toBeLessThan(0); // in front of the face
        }
      }
    }
    expect(patches).toBeGreaterThan(200);
  });

  it('is the same wall every time it is built', () => {
    const at = (g: THREE.Object3D) => Array.from(meshOf(g, 'wall_damage')!.geometry.getAttribute('position').array);
    expect(at(build(7))).toEqual(at(build(7)));
  });

  it('atlas cells lie inside the sheet and apart', () => {
    const r = Object.values(CELLS);
    for (const [x, y, w, h] of r) expect(x >= 0 && y >= 0 && x + w <= 1024 && y + h <= 1024).toBe(true);
    for (const a of r) for (const b of r) if (a !== b) expect(a[0] < b[0] + b[2] && a[0] + a[2] > b[0] && a[1] < b[1] + b[3] && a[1] + a[3] > b[1]).toBe(false);
  });

  it('an insula weathers alike near and mid, and not at all in the far level', () => {
    const count = (detail: 'full' | 'mid' | 'low') => { const m = meshOf(insula({ width: 14, depth: 12, storeys: 4, seed: 5, detail }).builder.build('i'), 'wall_stain'); return m ? m.geometry.getAttribute('position').count : 0; };
    expect(count('full')).toBeGreaterThan(0);
    expect(count('mid')).toBe(count('full'));
    expect(count('low')).toBe(0);
  });

  it('a stain leaves the alpha of the target alone (alpha 0 marks characters for the AO pass)', () => {
    const m = getMaterial('wall_stain');
    expect(m.blending).toBe(THREE.CustomBlending);
    expect(m.blendSrcAlpha).toBe(THREE.ZeroFactor);
    expect(m.blendDstAlpha).toBe(THREE.OneFactor);
  });
});

describe('roof tiles', () => {
  it('the texture is a whole number of the modelled tiles and courses', () => {
    const tile = MATERIAL_RECIPES.roof_tile.tile as number;
    expect(tile / RIDGE_SPACING).toBeCloseTo(7, 6);
    expect(tile / COURSE).toBeCloseTo(6, 6);
  });

  it('every modelled rib stands on a drawn cover tile', () => {
    const b = new MeshBuilder();
    roof(new Draw(b), { kind: 'hip', w: 11.3, d: 8.7, y: 5, rafters: false });
    let crests = 0;
    for (const t of tris(meshOf(b.build('r'), 'roof_tile')!)) {
      const e = [1, 2].map((k) => t[k].p.clone().sub(t[0].p));
      const us = t.map((v) => v.uv[0] * UV_METERS / RIDGE_SPACING);
      // A rib's flank: 8.5 cm of eave wide, long up the slope.
      if (Math.abs(Math.max(...us) - Math.min(...us) - 0.085 / RIDGE_SPACING) > 1e-3 || Math.max(e[0].length(), e[1].length()) < 0.5) continue;
      crests++;
      const near = Math.min(...us.map((u) => Math.abs(u - Math.floor(u) - 0.5)));
      expect(near).toBeLessThan(1e-3);
    }
    expect(crests).toBeGreaterThan(50);
  });

  it('box-mapped slopes get their tile rows down the slope, whichever way they fall', () => {
    for (const yaw of [0, Math.PI / 2, 0.8]) {
      const g = boxProjectUVs(new THREE.PlaneGeometry(4, 4).toNonIndexed().applyMatrix4(new THREE.Matrix4().makeRotationY(yaw).multiply(new THREE.Matrix4().makeRotationX(-Math.PI / 2 + 0.35))));
      roofProjectUVs(g);
      const p = g.getAttribute('position'), uv = g.getAttribute('uv');
      for (let i = 0; i < p.count; i++) for (let k = 0; k < p.count; k++) {
        const dy = p.getY(k) - p.getY(i), dv = (uv.getY(k) - uv.getY(i)) * 2;
        expect(dv * Math.sin(0.35)).toBeCloseTo(dy, 4); // V climbs with the slope and nothing else
      }
    }
  });
});

describe('timber and coats', () => {
  it('planks run along the longest side of a board', () => {
    for (const [w, h, d, axis] of [[0.4, 1.4, 0.04, 'y'], [3, 0.1, 0.1, 'x'], [0.1, 0.1, 2, 'z']] as const) {
      const b = new MeshBuilder();
      new Draw(b).box('wood', 0, 0, 0, w, h, d);
      for (const t of tris(meshOf(b.build('t'), 'wood')!)) {
        const n = t[1].p.clone().sub(t[0].p).cross(t[2].p.clone().sub(t[0].p)).normalize();
        if (Math.abs(n[axis]) > 0.5) continue; // the end grain
        for (const k of [1, 2]) expect(Math.abs(t[k].uv[0] - t[0].uv[0]) * UV_METERS).toBeCloseTo(Math.abs(t[k].p[axis] - t[0].p[axis]), 4);
      }
    }
  });

  it('a building has its own coat, near white, the same every time', () => {
    const seen = new Set<string>();
    for (let seed = 1; seed < 60; seed++) for (const mat of ['brick', 'plaster_white', 'roof_tile']) {
      const c = coat(seed, mat);
      expect(coat(seed, mat).equals(c)).toBe(true);
      for (const v of c.toArray()) { expect(v).toBeGreaterThan(0.65); expect(v).toBeLessThan(1.35); }
      seen.add(`${mat}${c.toArray().map((v) => v.toFixed(3))}`);
    }
    expect(seen.size).toBeGreaterThan(150);
  });

  it('a batch gives a reused instance its own tint, not the last one', () => {
    const scene = new THREE.Scene();
    const pool = new BatchPool(scene, { verts: 1024, tinted: new Set(['brick']) });
    const add = (tint?: THREE.Color) => { const b = new MeshBuilder(); b.box('brick', 1, 1, 1); return pool.addGroup(b.build('x'), { tint: () => tint }); };
    const col = (h: { refs: { inst: number; batch: { mesh: THREE.BatchedMesh } }[] }) => { const c = new THREE.Color(); h.refs[0].batch.mesh.getColorAt(h.refs[0].inst, c); return c.toArray(); };
    const a = add(new THREE.Color(0.8, 0.9, 1));
    expect(col(a)[0]).toBeCloseTo(0.8, 5);
    const id = a.refs[0].inst;
    a.dispose();
    const b = add();
    expect(b.refs[0].inst).toBe(id);
    expect(col(b)).toEqual([1, 1, 1]);
  });
});

describe('roof terraces (tops.ts)', () => {
  it('the dark behind the windows ends under the deck, never level with it', () => {
    for (let seed = 1; seed < 12; seed++) for (const detail of ['full', 'mid', 'low'] as const) {
      const out = insula({ width: 12, depth: 12, seed, detail, top: 'terrace' });
      const m = meshOf(out.builder.build('i'), 'interior');
      expect(m, `seed ${seed} ${detail}`).toBeDefined();
      for (const t of tris(m!)) for (const v of t) expect(v.p.y, `seed ${seed} ${detail}`).toBeLessThan(out.height - 0.1);
    }
  });
});
