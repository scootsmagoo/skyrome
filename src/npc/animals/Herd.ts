/**
 * Animals that stand about: the cattle market, a yoked pair waiting at a gate, a dog asleep by a door. Near by each one is a
 * living Quadruped; further off they are one instanced draw for each way of standing, the coarsest shape posed once. The
 * change is made when the far ones are drawn, so nobody has to update a herd.
 */
import * as THREE from 'three';
import { lodScale } from '../../gfx/lodScale';
import { animalAsset, type AnimalAsset, type AnimalKind } from './asset';
import { COATS, coatMaterial, type Coat } from './coat';
import { AnimalPose } from './pose';
import { Quadruped } from './Quadruped';
import { TRAITS } from './traits';

export type Stance = 'stand' | 'feed' | 'lie';

export interface HerdAnimal {
  kind: AnimalKind;
  /** In the herd's own frame; `yaw` turns the animal's +z. */
  x: number;
  y: number;
  z: number;
  yaw: number;
  stance?: Stance;
  coat?: number | Coat;
  size?: number;
  harness?: boolean;
  seed?: number;
}

/** Nearer than this (m, × the tier's lodScale) they are alive. */
export const HERD_NEAR = 24;

interface Member {
  a: HerdAnimal;
  seed: number;
  at: THREE.Matrix4;
  color: THREE.Color;
  far: THREE.InstancedMesh;
  world: THREE.Vector3;
  live: Quadruped | null;
}

export class Herd {
  readonly group = new THREE.Group();
  private readonly members: Member[] = [];
  private readonly meshes: THREE.InstancedMesh[] = [];
  private checkAt = 0;
  private placed = false;
  /** Settled when the far ones stand (or could not be had). */
  readonly ready: Promise<void>;

  constructor(name: string, readonly animals: HerdAnimal[]) {
    this.group.name = `herd:${name}`;
    this.group.userData.herd = this;
    const kinds = [...new Set(animals.map((a) => a.kind))];
    this.ready = Promise.all(kinds.map(async (k) => [k, await animalAsset(k)] as const)).then((all) => {
      const assets = new Map(all);
      const sets = new Map<string, HerdAnimal[]>();
      for (const a of animals) {
        if (!assets.get(a.kind)) continue;
        const key = `${a.kind}:${a.stance ?? 'stand'}:${a.harness ? 1 : 0}`;
        sets.set(key, [...(sets.get(key) ?? []), a]);
      }
      const q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
      const box = new THREE.Box3();
      for (const list of sets.values()) {
        const a0 = list[0];
        const mesh = new THREE.InstancedMesh(posed(assets.get(a0.kind)!, a0.stance ?? 'stand', !!a0.harness), coatMaterial(), list.length);
        mesh.name = `animals:far:${a0.kind}`;
        mesh.castShadow = mesh.receiveShadow = true;
        mesh.userData.noBatch = true;
        mesh.raycast = () => {};
        mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(list.length * 3), 3);
        mesh.onBeforeRender = (_r, _s, camera) => this.look(camera);
        for (const a of list) {
          const seed = a.seed ?? Math.abs(Math.round(a.x * 131 + a.z * 57 + a.yaw * 11)) + 1;
          const coat = typeof a.coat === 'object' ? a.coat : COATS[a.kind][(a.coat ?? seed) % COATS[a.kind].length];
          const size = a.size ?? 1;
          this.members.push({
            a: { ...a, coat, size }, seed, far: mesh, live: null, world: new THREE.Vector3(),
            at: new THREE.Matrix4().compose(new THREE.Vector3(a.x, a.y, a.z), q.setFromAxisAngle(up, a.yaw), new THREE.Vector3(size, size, size)),
            color: new THREE.Color(coat.base),
          });
          box.expandByPoint(new THREE.Vector3(a.x, a.y, a.z));
        }
        this.meshes.push(mesh);
        this.group.add(mesh);
      }
      if (!this.meshes.length) return;
      // Whichever is drawn looks after them all, so all are drawn or none.
      const sphere = box.getBoundingSphere(new THREE.Sphere());
      sphere.center.y += 0.8;
      sphere.radius += 2;
      for (const m of this.meshes) m.boundingSphere = sphere;
      this.fill();
      this.group.updateWorldMatrix(true, true);
    });
  }

  /** The living one at a place (the herd's frame), when somebody is near enough for it to live. */
  get alive(): Quadruped[] {
    return this.members.flatMap((m) => (m.live ? [m.live] : []));
  }

  private fill() {
    for (const mesh of this.meshes) {
      let n = 0;
      for (const m of this.members) {
        if (m.far !== mesh || m.live) continue;
        mesh.setMatrixAt(n, m.at);
        mesh.setColorAt(n++, m.color);
      }
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor!.needsUpdate = true;
    }
  }

  private look(camera: THREE.Camera) {
    const now = performance.now();
    if (now < this.checkAt) return;
    this.checkAt = now + 200;
    if (!this.placed) {
      this.placed = true;
      for (const m of this.members) m.world.set(m.a.x, m.a.y + 1, m.a.z).applyMatrix4(this.group.matrixWorld);
    }
    const e = camera.matrixWorld.elements;
    const near = HERD_NEAR * lodScale.value;
    let changed = false;
    for (const m of this.members) {
      const d = Math.hypot(e[12] - m.world.x, e[13] - m.world.y, e[14] - m.world.z);
      if (!m.live && d < near) {
        const { a } = m;
        const live = (m.live = new Quadruped(a.kind, { coat: a.coat, size: a.size, harness: !!a.harness, seed: m.seed, feeding: a.stance === 'feed', lying: a.stance === 'lie' }));
        live.root.position.set(a.x, a.y, a.z);
        live.root.rotation.y = a.yaw;
        this.group.add(live.root);
        live.root.updateWorldMatrix(true, true);
        changed = true;
      } else if (m.live && d > near * 1.2) {
        m.live.dispose();
        m.live = null;
        changed = true;
      }
    }
    // (This frame's far ones are already on their way to the screen: they go with the next.)
    if (changed) queueMicrotask(() => this.fill());
  }
}

const poses = new WeakMap<AnimalAsset, Map<string, THREE.BufferGeometry>>();

/** The coarsest shape of a kind, standing, feeding or lying for good. */
function posed(asset: AnimalAsset, stance: Stance, harness: boolean): THREE.BufferGeometry {
  let of = poses.get(asset);
  if (!of) poses.set(asset, (of = new Map()));
  const key = `${stance}:${harness}`;
  const had = of.get(key);
  if (had) return had;
  const level = asset.levels[asset.levels.length - 1];
  const src = harness ? level.harnessed : level.bare;
  const pose = new AnimalPose(asset.rig, TRAITS[asset.rig.kind as AnimalKind], 5);
  pose.feeding = stance === 'feed';
  pose.lying = stance === 'lie';
  const matrix = new THREE.Matrix4().elements;
  for (let i = 0; i < 24; i++) pose.step(0.1, { matrix });
  const g = src.clone();
  const { position: p, normal: n, skinIndex: b, skinWeight: w } = src.attributes as Record<string, THREE.BufferAttribute>;
  const pos = new Float32Array(p.count * 3), nrm = new Int8Array(p.count * 4);
  const o = pose.out;
  for (let i = 0; i < p.count; i++) {
    for (let r = 0; r < 3; r++) {
      let x = 0, y = 0;
      for (let k = 0; k < 4; k++) {
        const u = w.array[i * 4 + k] / 255, m = b.array[i * 4 + k] * 16 + r;
        if (!u) continue;
        x += u * (o[m] * p.array[i * 3] + o[m + 4] * p.array[i * 3 + 1] + o[m + 8] * p.array[i * 3 + 2] + o[m + 12]);
        y += u * (o[m] * n.array[i * 4] + o[m + 4] * n.array[i * 4 + 1] + o[m + 8] * n.array[i * 4 + 2]);
      }
      pos[i * 3 + r] = x;
      nrm[i * 4 + r] = THREE.MathUtils.clamp(Math.round(y), -127, 127);
    }
  }
  g.deleteAttribute('skinIndex');
  g.deleteAttribute('skinWeight');
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nrm, 4, true));
  g.computeBoundingSphere();
  of.set(key, g);
  return g;
}

