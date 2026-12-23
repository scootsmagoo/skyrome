/**
 * Shelter (src/world/landmarks/shelter.ts): how much open air each corner of a public building sees, kept as
 * the length of its normal, and every step between the builder and the shader that has to leave it alone.
 */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { MeshBuilder } from '../src/gfx/MeshBuilder';
import { packNormals } from '../src/gfx/release';
import { simplifyByGrid } from '../src/gfx/simplify';
import { applyShaderPatch } from '../src/gfx/textures/shaderPatch';
import { SHELTER_MIN } from '../src/gfx/textures/shelterPatch';
import { LandmarkBatcher } from '../src/world/landmarks/landmarkBatch';
import { shipRam } from '../src/world/landmarks/builders/forum-kit';
import { bakeShelter, shelterOf } from '../src/world/landmarks/shelter';

const mat = new THREE.MeshStandardMaterial({ name: 'marble' });
const box = (w: number, h: number, d: number, x: number, y: number, z: number, seg = 1) => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d, seg, seg, 1).toNonIndexed(), mat);
  m.position.set(x, y, z);
  return m;
};
/** Mean normal length of the corners of `m` whose normal points along `dir` and which pass `keep` (in the mesh's frame). */
function light(m: THREE.Mesh, dir: [number, number, number], keep: (p: THREE.Vector3) => boolean = () => true): number {
  const pos = m.geometry.getAttribute('position');
  const nor = m.geometry.getAttribute('normal');
  const p = new THREE.Vector3(), n = new THREE.Vector3(), d = new THREE.Vector3(...dir);
  let s = 0, c = 0;
  for (let i = 0; i < pos.count; i++) {
    n.fromBufferAttribute(nor, i);
    if (n.clone().normalize().dot(d) > 0.99 && keep(p.fromBufferAttribute(pos, i))) (s += n.length()), c++;
  }
  expect(c).toBeGreaterThan(0);
  return s / c;
}
function group(...m: THREE.Object3D[]) {
  const g = new THREE.Group();
  g.add(...m);
  return g;
}

describe('shelter bake', () => {
  it('leaves a wall in the open fully lit, and shades the wall and ceiling of a deep portico', () => {
    const open = box(20, 8, 1, 0, 4, 0, 4);
    bakeShelter(group(open));
    expect(light(open, [0, 0, 1])).toBeGreaterThan(0.95);

    const back = box(20, 8, 1, 0, 4, 0, 4);
    const roof = box(20, 1, 9, 0, 8.5, 4, 4);
    const front = box(20, 2, 1, 0, 9, 8.5, 4);
    bakeShelter(group(back, roof, front, box(20, 1, 9, 0, -0.5, 4, 4)));
    expect(light(back, [0, 0, 1], (p) => p.y > 1)).toBeLessThan(0.8);
    expect(light(roof, [0, -1, 0], (p) => p.z < 0)).toBeLessThan(0.85);
    // the front of the same building stays open
    expect(light(front, [0, 0, 1])).toBeGreaterThan(0.95);
  });

  it('does not blacken a wall because a relief or a tablet stands on it', () => {
    const wall = box(3, 3, 1, 0, 6, 0);
    const slab = box(4, 4, 0.5, 0, 6, 0.8);
    const g = group(wall, slab);
    bakeShelter(g);
    expect(light(wall, [0, 0, 1])).toBeGreaterThan(0.75);
  });

  it('a course the length of a wall is as dark as its middle, not as light as its ends', () => {
    // One plain face behind a portico that covers all but its ends.
    const course = box(30, 0.6, 1, 0, 3, 0);
    bakeShelter(group(course, box(24, 1, 9, 0, 6.5, 4, 4), box(24, 1, 9, 0, -0.5, 4, 4), box(1, 6, 9, -12, 3, 4), box(1, 6, 9, 12, 3, 4)));
    expect(light(course, [0, 0, 1])).toBeLessThan(0.8);
  });

  it('the two halves of a long wall agree at the corners they share', () => {
    const wall = box(30, 8, 1, 0, 4, 0);
    bakeShelter(group(wall, box(30, 1, 6, 0, 8.5, 3), box(4, 8, 6, 13, 4, 3)));
    const pos = wall.geometry.getAttribute('position'), n = wall.geometry.getAttribute('normal');
    const at = new Map<string, number[]>();
    for (let i = 0; i < pos.count; i++) if (n.getZ(i) > 0.1) {
      const k = `${pos.getX(i)},${pos.getY(i)}`;
      at.set(k, [...(at.get(k) ?? []), n.getZ(i)]);
    }
    const two = [...at.values()].filter((v) => v.length > 1);
    expect(two.length).toBe(2);
    for (const [a, b] of two) expect(a).toBeCloseTo(b, 4);
  });

  it('works in the landmark\'s own frame: turned, moved and scaled meshes shade alike', () => {
    const make = () => [box(20, 8, 1, 0, 4, 0, 4), box(20, 1, 9, 0, 8.5, 4, 4)] as const;
    const a = make(), b = make();
    const ga = group(...a), gb = group(...b);
    gb.position.set(300, 12, -80);
    gb.rotation.y = 0.7;
    bakeShelter(ga);
    bakeShelter(gb);
    expect(light(b[0], [0, 0, 1])).toBeCloseTo(light(a[0], [0, 0, 1]), 2);
  });

  it('columns shade what is behind them and are left alone themselves', () => {
    const run = (cols: boolean) => {
      const back = box(20, 8, 1, 0, 4, 0, 8);
      const g = group(back);
      if (cols) {
        const shaft = new THREE.CylinderGeometry(0.5, 0.5, 8, 8);
        const im = new THREE.InstancedMesh(shaft, mat, 9);
        for (let i = 0; i < 9; i++) im.setMatrixAt(i, new THREE.Matrix4().makeTranslation(-8 + i * 2, 4, 2.4));
        g.add(im);
        bakeShelter(g);
        const n = shaft.getAttribute('normal');
        for (let i = 0; i < n.count; i++) expect(Math.hypot(n.getX(i), n.getY(i), n.getZ(i))).toBeCloseTo(1, 4);
      } else bakeShelter(g);
      return light(back, [0, 0, 1]);
    };
    expect(run(true)).toBeLessThan(run(false) - 0.05);
  });

  it('a bronze door under a portico is shaded, a bronze figure there is left whole', () => {
    const bronze = new THREE.MeshStandardMaterial({ name: 'bronze', metalness: 1 });
    const door = box(4, 6, 0.3, 0, 3, 0.7);
    const figure = new THREE.Mesh(new THREE.SphereGeometry(0.8, 24, 16).toNonIndexed(), bronze);
    figure.position.set(4, 2, 2);
    door.material = bronze;
    bakeShelter(group(box(20, 8, 1, 0, 4, 0, 4), box(20, 1, 9, 0, 8.5, 4, 4), door, figure));
    expect(light(door, [0, 0, 1])).toBeLessThan(0.9);
    const n = figure.geometry.getAttribute('normal');
    for (let i = 0; i < n.count; i++) expect(Math.hypot(n.getX(i), n.getY(i), n.getZ(i))).toBeCloseTo(1, 4);
  });

  it('never goes under the least the shader can read, and bakes a shared geometry once', () => {
    expect(shelterOf(0)).toBeCloseTo(SHELTER_MIN);
    expect(shelterOf(1)).toBe(1);
    const back = box(20, 8, 1, 0, 4, 0, 4);
    const g = group(back, box(20, 1, 9, 0, 8.5, 4, 4));
    bakeShelter(g);
    const once = light(back, [0, 0, 1]);
    bakeShelter(g);
    expect(light(back, [0, 0, 1])).toBe(once);
  });
});

describe('shelter survives to the shader', () => {
  const short = () => {
    const g = new THREE.PlaneGeometry(2, 2, 6, 6);
    const n = g.getAttribute('normal');
    for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 0, 0.5);
    return g;
  };
  it('packed normals keep a short length, and still normalise a long one', () => {
    const g = short();
    g.getAttribute('normal').setXYZ(0, 0, 0, 3);
    expect(packNormals(g)).toBe(true);
    expect(g.getAttribute('normal').getZ(0)).toBeCloseTo(1, 2);
    expect(g.getAttribute('normal').getZ(1)).toBeCloseTo(0.5, 2);
  });
  it('the shared landmark batches keep it too', () => {
    const prep = (LandmarkBatcher.prototype as unknown as { prep(g: THREE.BufferGeometry): THREE.BufferGeometry }).prep;
    const n = prep.call({ prepared: new Map() }, short()).getAttribute('normal');
    for (let i = 0; i < n.count; i++) expect(n.getZ(i)).toBeCloseTo(0.5, 2);
  });
  it('a coarser twin keeps the average length', () => {
    const s = simplifyByGrid(short(), [0.9, 0.9, 0.9]);
    const n = s!.getAttribute('normal');
    for (let i = 0; i < n.count; i++) expect(Math.hypot(n.getX(i), n.getY(i), n.getZ(i))).toBeCloseTo(0.5, 1);
  });
  it('a builder can shade the hollows of a casting itself', () => {
    const g = new MeshBuilder().add(new THREE.BoxGeometry(1, 1, 1), mat, new THREE.Matrix4().makeRotationY(1), { shelter: (p) => (p.y < 0 ? 0.4 : 1) }).build('t');
    const m = g.children[0] as THREE.Mesh;
    const pos = m.geometry.getAttribute('position'), n = m.geometry.getAttribute('normal');
    for (let i = 0; i < pos.count; i++) expect(Math.hypot(n.getX(i), n.getY(i), n.getZ(i))).toBeCloseTo(pos.getY(i) < 0 ? 0.4 : 1, 1);
  });
  it('a ship\'s ram is dark between its fins, and no heavier than the one it replaced (168 triangles)', () => {
    const b = new MeshBuilder();
    shipRam(b, new THREE.Matrix4(), 1.4);
    const g = (b.build('ram').children[0] as THREE.Mesh).geometry;
    const pos = g.getAttribute('position'), n = g.getAttribute('normal');
    expect(pos.count / 3).toBeLessThanOrEqual(168);
    const len = (keep: (x: number, z: number) => boolean) => {
      const l: number[] = [];
      for (let i = 0; i < pos.count; i++) if (keep(Math.abs(pos.getX(i)), -pos.getZ(i))) l.push(Math.hypot(n.getX(i), n.getY(i), n.getZ(i)));
      expect(l.length).toBeGreaterThan(0);
      return l.reduce((a, c) => a + c, 0) / l.length;
    };
    expect(len((x, z) => z > 1.3 && x < 0.08)).toBeLessThan(0.65); // the core
    expect(len((x, z) => z > 1.3 && x > 0.2)).toBeGreaterThan(0.75); // the fins' edges
  });
  it('the material patch dims the fill light by it, not the sun', () => {
    const m = new THREE.MeshStandardMaterial();
    applyShaderPatch(m, {});
    const shader = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
    m.onBeforeCompile(shader as never, {} as never);
    expect(shader.vertexShader).toMatch(/vSkShelter = .*skNl/);
    const f = shader.fragmentShader;
    expect(f).toContain('iblIrradiance *= skSh');
    expect(f).toContain('radiance *= skSh');
    expect(f.indexOf('irradiance *= skSh')).toBeGreaterThan(f.indexOf('#include <lights_fragment_maps>'));
    expect(f.indexOf('irradiance *= skSh')).toBeLessThan(f.indexOf('#include <lights_fragment_end>'));
    expect(f).not.toContain('directLight.color *= skSh');
  });
});
