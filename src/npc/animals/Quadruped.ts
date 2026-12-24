/**
 * An animal in the street: ox, mule (the mill's donkey is a small one) or dog. Put `root` where it stands or move it along,
 * and it walks at whatever speed it is moved, with its feet on the ground; left alone it breathes, chews, flicks its ears.
 *
 * It looks after itself: its pose is worked out when three.js is about to draw it (`Skeleton.update`), so an animal out of
 * sight costs nothing and nobody has to keep a list of them. Shapes are shared (asset.ts), so is the one material (coat.ts).
 */
import * as THREE from 'three';
import { lodScale } from '../../gfx/lodScale';
import { trackShadowProxy, untrackShadowProxy } from '../../gfx/shadowLod';
import { animalAsset, type AnimalAsset, type AnimalKind } from './asset';
import { COATS, coatMaterial, writeCoat, type Coat } from './coat';
import { AnimalPose, COAT_ROWS } from './pose';
import { TRAITS } from './traits';

export interface AnimalOptions {
  /** A place in COATS, or a coat of its own; left out, by turns. */
  coat?: number | Coat;
  /** 1 = the size in tools/animals (ox and mule 1.42 m at the withers). */
  size?: number;
  /** Wears its harness (a mule does unless told not to). */
  harness?: boolean;
  seed?: number;
  /** Ground height under a hoof (world); asked once for each footfall. Left out: level with `root`. */
  ground?: (x: number, z: number) => number | null;
  /** Head down, feeding. */
  feeding?: boolean;
  /** Lying on its belly (a dog: asleep). */
  lying?: boolean;
}

/** Distances (m, × the tier's lodScale) at which the coarser shapes take over, and how often each level moves (s). */
const LOD = [7, 20];
const EVERY = [0, 0.03, 0.1];

/** The clock the animals live by. `still`: the world is paused, and only an animal somebody is directing goes on. */
export const animalClock = {
  still: (): boolean => false,
  now: (): number => (typeof performance !== 'undefined' ? performance.now() / 1000 : 0),
};

let made = 0;

/** The animals drawn (or casting a shadow) of late: nobody has to tell us when one is taken out of the world. */
const seen = new Set<Quadruped>();
let sweepAt = 0;
function sweep(now: number) {
  if (now < sweepAt) return;
  sweepAt = now + 2;
  for (const q of seen) if (now - q.seenAt > 30) q.release();
}

/** The nearest animal of a kind to a place in the world, among those in sight (or just out of it). */
export function animalNear(kind: AnimalKind, at: THREE.Vector3Like, reach = 3): Quadruped | null {
  let best: Quadruped | null = null;
  for (const q of seen) {
    if (q.kind !== kind) continue;
    const e = q.root.matrixWorld.elements;
    const d = Math.hypot(e[12] - at.x, e[14] - at.z);
    if (d < reach) ((reach = d), (best = q));
  }
  return best;
}
const bonesOf = new Map<number, { bones: THREE.Bone[]; inverses: THREE.Matrix4[] }>();

/** three.js wants a Skeleton; its bones never move (the pose writes the matrices), so all animals of a kind share them. */
class PoseSkeleton extends THREE.Skeleton {
  tick: (() => boolean) | null = null;
  constructor(n: number) {
    let b = bonesOf.get(n);
    if (!b) bonesOf.set(n, (b = { bones: Array.from({ length: n }, () => new THREE.Bone()), inverses: Array.from({ length: n }, () => new THREE.Matrix4()) }));
    super(b.bones, b.inverses);
    this.computeBoneTexture();
  }
  override update() {
    if (this.tick?.() && this.boneTexture) this.boneTexture.needsUpdate = true;
  }
}

export class Quadruped {
  readonly root = new THREE.Group();
  /** Something held in the mouth hangs here (its z runs out along the nose). */
  readonly mouth = new THREE.Object3D();
  /** Something round the neck. */
  readonly neck = new THREE.Object3D();
  readonly size: number;
  readonly coat: Coat;
  /** Goes on moving while the world is paused (a scene played in a conversation). */
  directed = false;
  pose: AnimalPose | null = null;

  private readonly mesh: THREE.SkinnedMesh;
  private readonly harness: boolean;
  private readonly seed: number;
  private readonly ground: AnimalOptions['ground'];
  private asset: AnimalAsset | null = null;
  private level = -1;
  private distance = 0;
  private last = -1;
  /** When it was last about to be drawn. */
  seenAt = 0;
  private wants: ((p: AnimalPose) => void)[] = [];
  private gone = false;

  constructor(
    readonly kind: AnimalKind,
    o: AnimalOptions = {},
  ) {
    const seed = (this.seed = o.seed ?? ++made);
    const coats = COATS[kind];
    this.coat = typeof o.coat === 'object' ? o.coat : coats[(o.coat ?? seed) % coats.length];
    this.size = o.size ?? 1 + (((seed * 37) % 11) - 5) * 0.012;
    this.harness = o.harness ?? kind === 'mule';
    this.ground = o.ground;
    if (o.feeding) this.feed(true);
    if (o.lying) this.withPose((p) => (p.lying = true));
    this.root.name = `animal:${kind}`;
    const mesh = (this.mesh = new THREE.SkinnedMesh(new THREE.BufferGeometry(), coatMaterial()));
    mesh.name = `animal:${kind}`;
    mesh.bindMode = 'detached';
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.visible = false;
    mesh.scale.setScalar(this.size);
    mesh.userData.noBatch = true;
    mesh.userData.shadowFrom = 4;
    mesh.onBeforeRender = (_r, _s, camera) => {
      const a = camera.matrixWorld.elements, b = mesh.matrixWorld.elements;
      this.distance = Math.hypot(a[12] - b[12], a[13] - b[13] - 1, a[14] - b[14]);
    };
    // Nobody finds these by a ray, and the shared bones have no places to answer with.
    mesh.raycast = () => {};
    this.root.add(mesh, this.mouth, this.neck);
    void animalAsset(kind).then((a) => a && !this.gone && this.dress(a));
  }

  private dress(a: AnimalAsset) {
    this.asset = a;
    const { mesh } = this;
    const pose = (this.pose = new AnimalPose(a.rig, TRAITS[this.kind], this.seed));
    const sk = new PoseSkeleton(a.rig.bones.length + COAT_ROWS);
    pose.out = sk.boneMatrices as Float32Array;
    writeCoat(pose.out, this.coat, 0.93 + ((this.seed * 13) % 8) * 0.02);
    sk.tick = () => this.tick();
    mesh.bind(sk, new THREE.Matrix4());
    const far = a.levels[a.levels.length - 1];
    mesh.userData.shadowGeometry = this.harness ? far.harnessed : far.bare;
    mesh.boundingSphere = far.bare.boundingSphere!;
    this.setLevel(a.levels.length - 1);
    mesh.visible = true;
    for (const f of this.wants) f(pose);
    this.wants = [];
    this.tick(true);
  }

  private setLevel(l: number) {
    if (l === this.level || !this.asset) return;
    this.level = l;
    const g = this.asset.levels[l];
    this.mesh.geometry = this.harness ? g.harnessed : g.bare;
  }

  /** three.js is about to draw it. True when the pose changed. */
  private tick(first = false): boolean {
    const pose = this.pose;
    if (!pose) return false;
    const now = animalClock.now();
    if (!first) {
      this.seenAt = now;
      if (!seen.has(this)) {
        seen.add(this);
        trackShadowProxy(this.mesh);
      }
      sweep(now);
    }
    // Nearer than its threshold less a little, or further than it and a little: no flicker between two shapes.
    const d = this.distance / lodScale.value;
    let l = this.level;
    while (l < LOD.length && d > LOD[l] * 1.08) l++;
    while (l > 0 && d < LOD[l - 1]) l--;
    this.setLevel(l);
    const dt = this.last < 0 ? 0 : now - this.last;
    if (!first && dt < EVERY[l]) return false;
    if (!first && !this.directed && animalClock.still()) {
      this.last = now;
      return false;
    }
    this.last = now;
    if (first) this.root.updateWorldMatrix(true, true);
    pose.step(Math.min(dt, 0.1), { matrix: this.mesh.matrixWorld.elements, ground: this.ground }, dt);
    this.hang(this.mouth, 'head', pose.rigMouth);
    this.hang(this.neck, 'neck1', pose.rigCollar);
    return true;
  }

  /** Hold a socket to its bone. */
  private hang(o: THREE.Object3D, bone: string, at: number[]) {
    if (!o.children.length) return;
    this.pose!.bone(bone, R, T);
    const s = this.size;
    o.position.set(
      (R[0] * at[0] + R[1] * at[1] + R[2] * at[2] + T[0]) * s,
      (R[3] * at[0] + R[4] * at[1] + R[5] * at[2] + T[1]) * s,
      (R[6] * at[0] + R[7] * at[1] + R[8] * at[2] + T[2]) * s,
    );
    M.set(R[0], R[1], R[2], 0, R[3], R[4], R[5], 0, R[6], R[7], R[8], 0, 0, 0, 0, 1);
    o.quaternion.setFromRotationMatrix(M);
    o.updateMatrixWorld(true);
  }

  private withPose(f: (p: AnimalPose) => void) {
    if (this.pose) f(this.pose);
    else this.wants.push(f);
  }

  /** Head down to feed from the ground, or up again. */
  feed(on: boolean) {
    this.withPose((p) => (p.feeding = on));
  }

  /** The mouth goes to a place in the world, and stays till told otherwise (null). */
  reach(at: THREE.Vector3Like | null) {
    this.withPose((p) => p.reach(at));
  }

  /** Chews for a while. */
  chew(seconds: number) {
    this.withPose((p) => p.chew(seconds));
  }

  /** Out of sight: nothing of it is kept anywhere. */
  release() {
    seen.delete(this);
    untrackShadowProxy(this.mesh);
    // The texture comes back by itself should the animal be drawn again.
    (this.mesh.skeleton as THREE.Skeleton | undefined)?.boneTexture?.dispose();
  }

  dispose() {
    this.gone = true;
    this.root.removeFromParent();
    this.release();
  }
}

const R = new Float32Array(9);
const T = new Float32Array(3);
const M = new THREE.Matrix4();
