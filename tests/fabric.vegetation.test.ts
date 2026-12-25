import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Draw } from '../src/arch/fabric/draw';
import { Rng } from '../src/core/Rng';
import { MeshBuilder } from '../src/gfx/MeshBuilder';
import { Forest } from '../src/arch/vegetation/Forest';
import { GrassField } from '../src/arch/vegetation/Grass';
import { noise3 } from '../src/arch/vegetation/geom';
import { creeper, hedge, ivy, vineCanopy } from '../src/arch/vegetation/decor';
import { foliage, LEAF_CELLS, LeafBuilder, type LeafKind } from '../src/arch/vegetation/leaves';
import { TREE_SPECIES, TREE_VARIANTS, makeTree, type TreeSpecies } from '../src/arch/vegetation/species';

function bounds(g: THREE.BufferGeometry) {
  g.computeBoundingBox();
  return g.boundingBox!;
}

describe('species', () => {
  it('every species and variant builds with colours and UVs', () => {
    for (const sp of TREE_SPECIES) {
      for (let v = 0; v < TREE_VARIANTS; v++) {
        const t = makeTree(sp, v);
        expect(t.near.length).toBeGreaterThan(0);
        for (const p of [...t.near, ...t.far]) {
          for (const a of ['position', 'normal', 'color', 'uv']) expect(p.geometry.getAttribute(a), `${sp} ${a}`).toBeTruthy();
        }
        if (sp !== 'oleander' && sp !== 'reeds') expect(t.far.length).toBe(1);
      }
    }
  });

  it('umbrella pine: tall bare trunk under a broad, flat canopy', () => {
    for (let v = 0; v < TREE_VARIANTS; v++) {
      const t = makeTree('umbrella_pine', v);
      const canopy = bounds(t.near[1].geometry);
      const size = canopy.getSize(new THREE.Vector3());
      expect(Math.min(size.x, size.z)).toBeGreaterThan(2.4 * size.y); // flat umbrella
      expect(canopy.min.y).toBeGreaterThan(0.55 * t.height); // trunk bare below
      expect(t.height).toBeGreaterThan(11);
      expect(t.height).toBeLessThan(19);
      // The far LOD keeps the silhouette.
      const far = bounds(t.far[0].geometry).getSize(new THREE.Vector3());
      expect(far.x).toBeGreaterThan(size.x * 0.75);
    }
  });

  it('far LODs carry baked albedo: trunks read as bark, not black', () => {
    const bark = new THREE.Color(0x5c4a3a); // MATERIAL_BASE.bark, linear
    for (const sp of ['umbrella_pine', 'plane', 'olive', 'laurel', 'fig'] as const) {
      const t = makeTree(sp, 0);
      expect(t.far[0].baked).toBe(true);
      const g = t.far[0].geometry;
      const pos = g.getAttribute('position'), col = g.getAttribute('color');
      let r = 0, n = 0;
      for (let i = 0; i < pos.count; i++) if (pos.getY(i) < 0.8) { r += col.getX(i); n++; }
      expect(n).toBeGreaterThan(0);
      expect(r / n, sp).toBeGreaterThan(bark.r * 0.6);
    }
  });

  it('umbrella pine far LOD: a flat crown, much wider than deep', () => {
    for (let v = 0; v < TREE_VARIANTS; v++) {
      const t = makeTree('umbrella_pine', v);
      const g = t.far[0].geometry;
      const pos = g.getAttribute('position'), uv = g.getAttribute('uv');
      const top = new THREE.Box3();
      // Canopy vertices: those on a leaf cell (the bark sits on the atlas's white patch, its last 40 pixels).
      for (let i = 0; i < pos.count; i++) if (uv.getX(i) < 0.96 || uv.getY(i) > 0.04) top.expandByPoint(new THREE.Vector3().fromBufferAttribute(pos, i));
      const s = top.getSize(new THREE.Vector3());
      const ratio = s.y / Math.min(s.x, s.z);
      expect(ratio).toBeGreaterThan(0.15);
      expect(ratio).toBeLessThan(0.45);
    }
  });

  it('cypress: tall and narrow', () => {
    const t = makeTree('cypress', 1);
    const s = bounds(t.near[0].geometry).getSize(new THREE.Vector3());
    expect(s.x / s.y).toBeLessThan(0.2);
    expect(s.y).toBeGreaterThan(8);
  });

  it('noise is deterministic and bounded', () => {
    for (let i = 0; i < 200; i++) {
      const n = noise3(i * 0.37, i * 0.11, -i * 0.23, 5);
      expect(n).toBeGreaterThanOrEqual(0);
      expect(n).toBeLessThan(1);
      expect(noise3(i * 0.37, i * 0.11, -i * 0.23, 5)).toBe(n);
    }
  });
});

describe('Forest LOD', () => {
  it('sorts instances into near / far / culled by camera distance', () => {
    const f = new Forest({ near: 50, far: 200, seed: 1 });
    for (let i = 0; i < 10; i++) f.add('umbrella_pine', i * 30, 0, 0, { variant: 0 });
    f.add('reeds', 0, 0, 5, { variant: 0 });
    f.build();
    f.update(new THREE.Vector3(0, 2, 0), true);
    // Pines at 0, 30 → near; 60..180 → far; 210+ → culled. Reeds have no far LOD.
    expect(f.nearCount).toBe(3);
    expect(f.farCount).toBe(5);
    const near = f.group.children.filter((c) => c.name === 'forest:umbrella_pine#0') as THREE.InstancedMesh[];
    // Bark and leaves at 2 near instances each, plus the far stand-in at 5.
    expect(near.map((m) => m.count).sort()).toEqual([2, 2, 5]);
    // The leaves cast (cut out by their atlas in the shadow pass too); the far LOD does not.
    expect(near.filter((m) => m.castShadow).map((m) => m.count)).toEqual([2, 2]);
    f.update(new THREE.Vector3(1000, 0, 0), true);
    expect(f.nearCount + f.farCount).toBe(0);
  });

  it('gives trees trunk colliders but not shrubs', () => {
    const f = new Forest({ seed: 2 });
    f.add('plane', 0, 0, 0).add('oleander', 5, 0, 0).add('reeds', 9, 0, 0);
    expect(f.colliders().length).toBe(1);
  });
});

describe('GrassField', () => {
  const H = (x: number, z: number) => 0.1 * x + 0.05 * z;
  const live = (g: GrassField) => (g.group.children as THREE.InstancedMesh[]).filter((m) => m.visible && m.count > 0);

  it('scatters tufts and flowers inside the mask, on the terrain', () => {
    const g = new GrassField({ minX: 0, minZ: 0, maxX: 40, maxZ: 40 }, { heightAt: H, mask: (x) => x > 20, seed: 4 });
    g.build();
    g.update(new THREE.Vector3(20, H(20, 20) + 1.7, 20), Infinity);
    expect(g.instanceCount).toBeGreaterThan(300);
    const m = new THREE.Matrix4(), p = new THREE.Vector3();
    for (const c of live(g)) {
      for (let i = 0; i < c.count; i += 17) {
        c.getMatrixAt(i, m);
        p.setFromMatrixPosition(m);
        expect(p.x).toBeGreaterThan(20);
        expect(p.y).toBeCloseTo(H(p.x, p.z) - 0.02, 4);
        // Upright, uniformly scaled in x/z.
        const s = new THREE.Vector3().setFromMatrixScale(m);
        expect(s.x).toBeCloseTo(s.z, 4);
      }
    }
  });

  it('only generates the ring around the camera, recycles cells and regenerates them identically', () => {
    const g = new GrassField({ minX: -2000, minZ: -2000, maxX: 2000, maxZ: 2000 }, { heightAt: () => 0, seed: 9 });
    g.build();
    const at = (x: number, z: number) => g.update(new THREE.Vector3(x, 1.7, z), Infinity);
    at(0, 0);
    const n0 = g.instanceCount, cells0 = g.cellCount;
    expect(cells0).toBeGreaterThan(4);
    expect(cells0).toBeLessThan(40); // a 4 km field, but only the ring exists
    const snapshot = () => live(g).map((m) => Array.from((m.instanceMatrix.array as Float32Array).slice(0, m.count * 16)).reduce((a, v) => a + v * 0.001, m.count)).sort().join(',');
    const s0 = snapshot();
    for (let i = 1; i <= 20; i++) at(i * 150, i * 90); // walk far away
    expect(g.poolSize).toBeLessThan(cells0 * 2 + 10); // the pool does not grow with distance travelled
    at(0, 0);
    expect(g.instanceCount).toBe(n0);
    expect(snapshot()).toBe(s0);
  });

  it('spreads generation over frames with a per-update budget', () => {
    const g = new GrassField({ minX: -500, minZ: -500, maxX: 500, maxZ: 500 }, { heightAt: () => 0 });
    g.build();
    g.update(new THREE.Vector3(0, 1.7, 0), 3);
    expect(g.cellCount).toBe(3);
    for (let i = 0; i < 20; i++) g.update(new THREE.Vector3(0, 1.7, 0), 3);
    const full = g.cellCount;
    expect(full).toBeGreaterThan(3);
    g.update(new THREE.Vector3(0, 1.7, 0), 3);
    expect(g.cellCount).toBe(full);
  });
});

/** Trunk radii of the city's two variants as of 24 Dec 2026, before the crowns were redrawn. */
const TRUNKS = { pine: [0.391, 0.3246], cypress: [0.2, 0.2], plane: [0.5141, 0.4209], olive: [0.2863, 0.2989], laurel: [0.2009, 0.1854], fig: [0.1883, 0.1913] };

describe('leaves', () => {
  const build = (seed: number) => {
    const b = new LeafBuilder();
    const c = new THREE.Vector3(0, 5, 0), r = new THREE.Vector3(3, 2, 3);
    let x = seed;
    const rnd = () => (x = (x * 16807) % 2147483647) / 2147483647;
    foliage(b, [{ center: c, radius: r }], c, r, { kind: 'plane', length: [0.6, 0.9], out: 0.5, up: 0.1 }, 40, 2, rnd);
    return b;
  };

  it('a spray is a bent strip inside its own cell of the atlas, softly lit and never black', () => {
    const b = build(7);
    expect(b.sprays).toBe(40);
    expect(b.triangles).toBe(160);
    const g = b.build({ wind: true });
    const [x, y, w, h] = LEAF_CELLS.plane;
    const uv = g.getAttribute('uv'), nor = g.getAttribute('normal'), col = g.getAttribute('color'), leaf = g.getAttribute('aLeaf');
    for (let i = 0; i < uv.count; i++) {
      expect(uv.getX(i) * 1024).toBeGreaterThan(x);
      expect(uv.getX(i) * 1024).toBeLessThan(x + w);
      expect((1 - uv.getY(i)) * 1024).toBeGreaterThan(y);
      expect((1 - uv.getY(i)) * 1024).toBeLessThan(y + h);
      expect(Math.hypot(nor.getX(i), nor.getY(i), nor.getZ(i))).toBeCloseTo(1, 3);
      expect(col.getX(i)).toBeGreaterThan(0.1);
      expect(leaf.getY(i)).toBeGreaterThanOrEqual(0);
      expect(leaf.getY(i)).toBeLessThanOrEqual(1);
    }
    expect(build(7).build().getAttribute('position').array).toEqual(build(7).build().getAttribute('position').array);
  });

  it('a crown is leaves of its own kind and nothing solid: the sky shows through it', () => {
    const kinds: Record<string, LeafKind> = { umbrella_pine: 'pine', cypress: 'cypress', plane: 'plane', olive: 'olive', laurel: 'laurel', fig: 'fig', oleander: 'oleander' };
    for (const [sp, kind] of Object.entries(kinds)) for (let v = 0; v < TREE_VARIANTS; v++) {
      const m = makeTree(sp as TreeSpecies, v);
      expect(m.near.find((p) => p.cards)?.cards, sp).toBe(kind);
      expect(m.near.every((p) => p.material === 'bark' || p.material === 'foliage_leaves'), sp).toBe(true);
    }
  });

  it('a tree keeps to its triangles, near and far (the city has eleven thousand)', () => {
    const most: Record<string, [number, number]> = { umbrella_pine: [3500, 430], cypress: [2100, 150], plane: [5800, 480], olive: [2800, 310], laurel: [3000, 280], fig: [2400, 300] };
    for (const [sp, [near, far]] of Object.entries(most)) for (let v = 0; v < TREE_VARIANTS; v++) {
      const m = makeTree(sp as TreeSpecies, v);
      const n = (ps: typeof m.near) => ps.reduce((k, p) => k + (p.geometry.index?.count ?? p.geometry.getAttribute('position').count) / 3, 0);
      expect(n(m.near), `${sp} near`).toBeLessThanOrEqual(near);
      expect(n(m.far), `${sp} far`).toBeLessThanOrEqual(far);
    }
  });

  it('trunks stand and are as thick as they were (colliders, paths and saves depend on them)', () => {
    const r = (sp: TreeSpecies) => [0, 1].map((v) => +makeTree(sp, v).trunkRadius.toFixed(4));
    expect({ pine: r('umbrella_pine'), cypress: r('cypress'), plane: r('plane'), olive: r('olive'), laurel: r('laurel'), fig: r('fig') }).toEqual(TRUNKS);
  });
});

describe('still greenery', () => {
  const made = (draw: (d: Draw) => void) => {
    const b = new MeshBuilder();
    draw(new Draw(b).at(40, 3, -20, 0.7));
    const m = b.build('g').children.filter((o) => (o as THREE.Mesh).isMesh) as THREE.Mesh[];
    return m.find((o) => (o.material as THREE.Material).name === 'foliage_leaves')!.geometry;
  };
  const triangles = (g: THREE.BufferGeometry) => (g.index?.count ?? g.getAttribute('position').count) / 3;

  it('the light on each leaf comes through the MeshBuilder as the length of its normal', () => {
    const nor = made((d) => hedge(d, 0, 0, 6, 0.6, 0.8, 3)).getAttribute('normal');
    const len = Array.from({ length: nor.count }, (_, i) => Math.hypot(nor.getX(i), nor.getY(i), nor.getZ(i)));
    expect(Math.min(...len)).toBeGreaterThan(0.29);
    expect(Math.max(...len)).toBeLessThanOrEqual(1.001);
    // (all the same: the shade was lost on the way)
    expect(Math.max(...len) - Math.min(...len)).toBeGreaterThan(0.3);
  });

  it('a hedge keeps to its clipped shape and its triangles, however long', () => {
    for (const [l, h] of [[0.6, 0.38], [6, 0.8], [40, 1.1]]) {
      const g = made((d) => hedge(d, -l / 2, -0.3, l / 2, 0.3, h, 5));
      expect(triangles(g)).toBeLessThanOrEqual(l > 10 ? 852 : 492);
      const b = bounds(g);
      expect(b.min.y).toBeGreaterThan(3 - 0.3); // (the lowest leaves dip into the ground)
      expect(b.max.y).toBeLessThan(3 + h + 0.35);
    }
  });

  it('a creeper lies on its wall and does not come through it', () => {
    const b = new MeshBuilder();
    creeper(new Draw(b), 2.6, 2.6, 4);
    const m = b.build('g').children.find((o) => ((o as THREE.Mesh).material as THREE.Material)?.name === 'foliage_leaves') as THREE.Mesh;
    const box = bounds(m.geometry);
    expect(box.max.z).toBeLessThan(0.12);
    expect(box.min.z).toBeGreaterThan(-0.4);
    expect(triangles(m.geometry)).toBeLessThan(420);
  });

  it('ivy and vines draw as many numbers from the Rng as ever (what a builder draws after them stays where it was)', () => {
    const d = new Draw(new MeshBuilder()), a = new Rng(5), b = new Rng(5);
    ivy(d, 0, 4, 0, 3, a);
    for (let i = 0; i < Math.round(4 * 3 * 7) * 3; i++) b.next();
    expect(a.next()).toBe(b.next());
    vineCanopy(d, 3, 4, 2.4, a);
    for (let i = 0; i < Math.round(3 * 4 * 1.6) * 5 + Math.round(3 * 4 * 0.25) * 2; i++) b.next();
    expect(a.next()).toBe(b.next());
  });
});
