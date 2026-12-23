/**
 * Shelter (src/world/landmarks/shelter.ts): how much open air each corner of a public building sees, kept as
 * the length of its normal, and every step between the builder and the shader that has to leave it alone.
 */
import * as THREE from 'three';
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MeshBuilder } from '../src/gfx/MeshBuilder';
import { packNormals } from '../src/gfx/release';
import { simplifyByGrid } from '../src/gfx/simplify';
import { applyShaderPatch } from '../src/gfx/textures/shaderPatch';
import { SHELTER_MIN } from '../src/gfx/textures/shelterPatch';
import { LandmarkBatcher } from '../src/world/landmarks/landmarkBatch';
import { shipRam } from '../src/world/landmarks/builders/forum-kit';
import { ShelterBaker, bakeShelter, shelterOf, type ShelterAnswer } from '../src/world/landmarks/shelter';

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

/** The real worker's code behind a stand-in for `Worker`; answers wait in `out` until `deliver`. */
async function standIn() {
  const out: ShelterAnswer[] = [];
  const scope = { postMessage: (m: ShelterAnswer) => void out.push(m), onmessage: null as ((e: unknown) => void) | null };
  vi.stubGlobal('self', scope);
  vi.resetModules();
  await import('../src/world/landmarks/shelter.worker');
  const w = {
    onmessage: null as ((e: unknown) => void) | null,
    onerror: null as (() => void) | null,
    dead: false,
    // As a real worker does: the numbers are copied and the sender's arrays are emptied.
    postMessage: (m: unknown, transfer: ArrayBuffer[]) => scope.onmessage!({ data: structuredClone(m, { transfer }) }),
    terminate: () => void (w.dead = true),
  };
  return { out, w, baker: (most?: number) => new ShelterBaker(most, w as unknown as Worker), deliver: (m: ShelterAnswer) => w.onmessage!({ data: m }) };
}

describe('the shelter baked in a worker while Rome is built', () => {
  afterEach(() => void (vi.unstubAllGlobals(), vi.useRealTimers()));
  const portico = (depth: number) => {
    const wall = box(14, 6, 1, 0, 3, 0, 8);
    const twin = new THREE.Mesh(wall.geometry, mat); // the same geometry twice in one landmark
    twin.position.set(0, 3, 20);
    const shaft = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.4, 0.4, 6), mat, 3);
    for (let i = 0; i < 3; i++) shaft.setMatrixAt(i, new THREE.Matrix4().makeTranslation(i * 2 - 2, 3, 3));
    const roof = new THREE.Mesh(new THREE.BoxGeometry(14, 0.5, depth), mat); // indexed
    roof.position.set(0, 6.25, depth / 2);
    const g = group(wall, twin, shaft, roof);
    g.position.set(40, 5, -9);
    g.rotation.y = 0.6;
    return g;
  };
  const normals = (g: THREE.Object3D) => g.children.map((c) => [...((c as THREE.Mesh).geometry.getAttribute('normal').array as Float32Array)]);
  const whole = portico(6);
  const before = normals(whole);
  bakeShelter(whole);
  const baked = normals(whole);

  it('gives the very numbers of the bake on the spot', async () => {
    expect(baked).not.toEqual(before);
    const { baker, out, deliver, w } = await standIn();
    const g = portico(6);
    let seen: number[][] | null = null;
    const b = baker();
    b.add(g, undefined, () => (seen = normals(g)));
    expect(seen).toBeNull(); // not finished before its normals are in: the batches copy them
    expect(normals(g)).toEqual(before);
    deliver(out[0]);
    expect(seen).toEqual(baked);
    await b.settle(true);
    expect(w.dead).toBe(true);
  });

  it('finishes the landmarks in order whatever order the answers come in, and all of them before the build goes on', async () => {
    const { baker, out, deliver } = await standIn();
    const b = baker();
    const finished: string[] = [];
    b.add(portico(6), undefined, () => finished.push('a'));
    b.add(portico(4), undefined, () => finished.push('b'));
    b.add(new THREE.Group(), undefined, () => finished.push('nothing to shade'));
    let settled = false;
    const all = b.settle(true).then(() => (settled = true));
    deliver(out[1]);
    await Promise.resolve();
    expect(finished).toEqual([]);
    expect(settled).toBe(false);
    deliver(out[0]);
    await all;
    expect(finished).toEqual(['a', 'b', 'nothing to shade']);
  });

  it('holds the build back when too much is waiting', async () => {
    const { baker, out, deliver } = await standIn();
    const b = baker(100);
    b.add(portico(6), undefined, () => {});
    let free = false;
    const room = b.settle().then(() => (free = true));
    await Promise.resolve();
    expect(free).toBe(false);
    deliver(out[0]);
    await room;
  });

  it('bakes on the spot when there is no worker, or when it answers with an error, breaks or goes silent', async () => {
    const run = async (how: (s: Awaited<ReturnType<typeof standIn>>) => void, given = true) => {
      const s = await standIn();
      const b = given ? s.baker() : new ShelterBaker(undefined, null);
      const g = portico(6);
      let n = 0;
      b.add(g, undefined, () => n++);
      const all = b.settle(true);
      how(s);
      await all;
      expect(n).toBe(1);
      expect(normals(g)).toEqual(baked);
    };
    await run(() => {}, false);
    await run((s) => s.deliver({ id: 0, normals: null, error: 'out of memory' }));
    await run((s) => s.w.onerror!());
    vi.useFakeTimers();
    await run(() => vi.advanceTimersByTime(20_000));
  });

  it('the worker carries no three.js (its download stays a few kilobytes)', () => {
    for (const f of ['world/landmarks/shelterGrid.ts', 'world/landmarks/shelter.worker.ts', 'gfx/textures/shelterPatch.ts'])
      for (const line of readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8').split('\n').filter((l) => /^import (?!type)/.test(l)))
        expect(line).toMatch(/shelterGrid|shelterPatch/);
  });
});
