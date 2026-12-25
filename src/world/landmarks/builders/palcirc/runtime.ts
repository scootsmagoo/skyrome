/**
 * Runtime helpers for the palcirc builders: instancing a MeshBuilder part many times, light
 * requests that wait for the light pool (it is installed with the sky, after the landmarks), and
 * small animated effects (dripping water) driven by one shared System.
 */
import * as THREE from 'three';
import type { Game, System } from '../../../../core/Game';
import type { MeshBuilder } from '../../../../gfx/MeshBuilder';
import type { LightRequest } from '../../../lights/LightPool';
import { AUDIT, auditInstanced } from '../../../../dev/audit/geomAudit';

/**
 * Turns every per-material mesh of `b` into an InstancedMesh with the given instance matrices
 * (in the landmark's local frame). One draw call per material for any number of copies.
 */
export function instanced(b: MeshBuilder, name: string, matrices: THREE.Matrix4[]): THREE.Group {
  const g = new THREE.Group();
  g.name = name;
  if (!matrices.length || b.isEmpty) return g;
  const src = b.build(name);
  for (const child of src.children) {
    const mesh = child as THREE.Mesh;
    const im = new THREE.InstancedMesh(mesh.geometry, mesh.material as THREE.Material, matrices.length);
    matrices.forEach((m, i) => im.setMatrixAt(i, m));
    im.instanceMatrix.needsUpdate = true;
    im.castShadow = mesh.castShadow;
    im.receiveShadow = true;
    im.name = mesh.name;
    im.computeBoundingBox();
    im.computeBoundingSphere();
    g.add(im);
  }
  if (AUDIT) auditInstanced(name, g, matrices);
  return g;
}

/** Instance matrix for a part whose local −z should face (nx, nz), placed at (x, y, z), optional x scale. */
export function facing(x: number, y: number, z: number, nx: number, nz: number, sx = 1): THREE.Matrix4 {
  // Local axes: z = −n (inward), y = up, x = y × z.
  const zAxis = new THREE.Vector3(-nx, 0, -nz).normalize();
  const yAxis = new THREE.Vector3(0, 1, 0);
  const xAxis = new THREE.Vector3().crossVectors(yAxis, zAxis).normalize();
  const m = new THREE.Matrix4().makeBasis(xAxis.multiplyScalar(sx), yAxis, zAxis);
  m.setPosition(x, y, z);
  return m;
}

interface Pending {
  game: Game;
  run: (game: Game) => void;
}

const pending: Pending[] = [];
let waiter: (System & { game: Game }) | null = null;

/**
 * Runs `fn` once the game's light pool exists (next frame after installSky). Landmark builders run
 * before the sky is installed, so lamps are requested from here.
 */
export function whenLights(game: Game, fn: (game: Game) => void) {
  if (game.lights) {
    fn(game);
    return;
  }
  pending.push({ game, run: fn });
  if (waiter && waiter.game === game) return;
  const sys: System & { game: Game; name: string } = {
    name: 'palcirc-lights',
    priority: 200,
    game,
    update() {
      if (!game.lights) return;
      for (let i = pending.length - 1; i >= 0; i--) {
        if (pending[i].game !== game) continue;
        const p = pending.splice(i, 1)[0];
        try {
          p.run(game);
        } catch (err) {
          console.error('[palcirc] light request failed', err);
        }
      }
      game.removeSystem(sys);
      if (waiter === sys) waiter = null;
    },
  };
  waiter = sys;
  game.addSystem(sys);
}

/** Requests lamps (positions in the landmark's local frame) through the light pool. */
export function requestLamps(game: Game, toWorld: THREE.Matrix4, lamps: (LightRequest & { position: THREE.Vector3 })[]) {
  if (!lamps.length || typeof document === 'undefined') return;
  const world = lamps.map((l) => ({ ...l, position: l.position.clone().applyMatrix4(toWorld) }));
  whenLights(game, (g) => {
    for (const l of world) g.lights.request(l);
  });
}

// ---------------------------------------------------------------- dripping water

const G = 9.81;
/** Where a drop has landed: how long the splash takes (s), how high it hops and how wide its ring gets (m). */
const SPLASH = { time: 0.34, hop: 0.13, ring: 0.2 };
/** Nobody sees a drop further off than this (m). */
const DRIP_SIGHT = 45;
const WET_LIGHT = 0xcfe0ea;

/** A drop let go at `t` = 0 from `h` metres up: how far it has fallen and how fast it goes. */
export const fall = (t: number, h: number) => ({ y: Math.min(h, 0.5 * G * t * t), v: G * t });

/**
 * Drops of water falling from emitters (local points) to a floor height, each at its own pace: it falls as things fall,
 * drawn as a thread no longer than an eye smears it, hops up once where it lands and leaves a ring that widens and is
 * gone. Two draw calls (threads and rings), lit by the scene and added to it, so that by night there is only what a
 * torch picks out; nothing past `DRIP_SIGHT`.
 */
export class Drips {
  readonly mesh = new THREE.Group();
  readonly drops: THREE.InstancedMesh;
  readonly rings: THREE.InstancedMesh;
  private readonly t: Float32Array;
  private readonly every: Float32Array;
  private readonly m = new THREE.Matrix4();
  private readonly c = new THREE.Color();

  constructor(
    readonly emitters: { x: number; y: number; z: number; floor: number }[],
    perEmitter = 3,
  ) {
    const n = Math.max(1, emitters.length * perEmitter);
    const mat = () => new THREE.MeshStandardMaterial({ color: WET_LIGHT, roughness: 1, metalness: 0, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    // A thread one metre long, thin at its upper end, hanging from its lower.
    this.drops = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.002, 0.0055, 1, 4, 1, true).translate(0, 0.5, 0), mat(), n);
    this.rings = new THREE.InstancedMesh(new THREE.RingGeometry(0.72, 1, 14).rotateX(-Math.PI / 2), mat(), n);
    this.mesh.name = 'drips';
    this.drops.name = 'drips-drops';
    this.rings.name = 'drips-rings';
    for (const im of [this.drops, this.rings]) {
      im.castShadow = false;
      im.frustumCulled = false;
      this.mesh.add(im);
    }
    this.t = new Float32Array(emitters.length * perEmitter);
    this.every = new Float32Array(this.t.length);
    for (let i = 0; i < this.t.length; i++) {
      const e = emitters[Math.floor(i / perEmitter)];
      // Its fall, its splash, and a while to gather on the stone above.
      this.every[i] = Math.sqrt((2 * (e.y - e.floor)) / G) + SPLASH.time + 0.25 + ((i * 37) % 11) * 0.14;
      this.t[i] = ((i * 0.618) % 1) * this.every[i];
    }
    this.update(0);
  }

  update(dt: number) {
    const per = this.t.length / Math.max(1, this.emitters.length);
    for (let i = 0; i < this.t.length; i++) {
      const e = this.emitters[Math.floor(i / per)];
      this.t[i] = (this.t[i] + dt) % this.every[i];
      const h = e.y - e.floor;
      const lands = Math.sqrt((2 * h) / G);
      const x = e.x + ((i * 13) % 7) * 0.05 - 0.15;
      const z = e.z + ((i * 7) % 5) * 0.05 - 0.1;
      const t = this.t[i];
      const after = (t - lands) / SPLASH.time;
      const f = fall(t, h);
      let y = e.y - f.y;
      // What the eye keeps of it: a sixtieth of a second of its way.
      let long = Math.min(0.17, 0.014 + f.v * 0.015);
      let light = 0.75;
      if (after >= 0) {
        y = e.floor + SPLASH.hop * 4 * after * Math.max(0, 1 - after);
        long = 0.02;
        light = after < 1 ? 0.8 : 0;
      }
      this.m.makeScale(1, light ? long : 0, 1).setPosition(x, y, z);
      this.drops.setMatrixAt(i, this.m);
      this.drops.setColorAt(i, this.c.setScalar(light));
      const ring = after >= 0 && after < 1 ? 0.02 + SPLASH.ring * after : 0;
      this.m.makeScale(ring, 1, ring).setPosition(x, e.floor, z);
      this.rings.setMatrixAt(i, this.m);
      this.rings.setColorAt(i, this.c.setScalar(ring ? 0.26 * (1 - after) : 0));
    }
    for (const im of [this.drops, this.rings]) {
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
    }
  }
}

/**
 * Wet ground where water has been standing: one mesh of flat patches that follow the ground, dark and shining in the
 * middle and drying out to nothing at a ragged edge.
 */
export function wetPatches(patches: readonly (readonly [x: number, z: number, rx: number, rz: number])[], ground: (x: number, z: number) => number): THREE.Mesh {
  const SEG = 28;
  // How wet it is at each ring from the middle outward.
  const RINGS = [[0, 0.85], [0.45, 0.82], [0.62, 0.6], [0.8, 0.38], [1, 0]] as const;
  const pos: number[] = [], col: number[] = [], idx: number[] = [];
  patches.forEach(([x, z, rx, rz], k) => {
    const base = pos.length / 3;
    for (const [r, wet] of RINGS) for (let i = 0; i < SEG; i++) {
      const a = (i / SEG) * Math.PI * 2;
      const ragged = 1 + 0.13 * Math.sin(a * 3 + k * 2.1) + 0.08 * Math.sin(a * 5 + k * 4.7) + 0.05 * Math.sin(a * 9 + k);
      const px = x + Math.cos(a) * rx * r * ragged;
      const pz = z + Math.sin(a) * rz * r * ragged;
      pos.push(px, ground(px, pz) + 0.055, pz);
      col.push(1, 1, 1, wet);
    }
    for (let j = 0; j < RINGS.length - 1; j++) for (let i = 0; i < SEG; i++) {
      const a = base + j * SEG + i, b = base + j * SEG + ((i + 1) % SEG);
      idx.push(a, b, a + SEG, b, b + SEG, a + SEG);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  g.setIndex(idx);
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0x15120e, roughness: 0.16, metalness: 0, transparent: true, vertexColors: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 }));
  m.name = 'wet-patches';
  m.castShadow = false;
  m.receiveShadow = true;
  return m;
}

const dripSets = new WeakMap<Game, Drips[]>();
const dripPos = new THREE.Vector3();

/** Shown with everything it hangs in, and near enough to be seen; further off it is not drawn at all. */
function dripsLive(game: Game, drips: Drips): boolean {
  let o: THREE.Object3D | null = drips.mesh.parent;
  while (o) {
    if (!o.visible) return false;
    o = o.parent;
  }
  if (!drips.mesh.parent) return true;
  return (drips.mesh.visible = game.camera.position.distanceToSquared(dripPos.setFromMatrixPosition(drips.mesh.matrixWorld)) <= DRIP_SIGHT * DRIP_SIGHT);
}

/**
 * Animates sets of drips while they are visible: one System per game, shared by every set
 * registered with it (it is added with the first set and never allocates per frame).
 */
export function animateDrips(game: Game, drips: Drips) {
  const list = dripSets.get(game);
  if (list) {
    list.push(drips);
    return;
  }
  const sets = [drips];
  dripSets.set(game, sets);
  const sys: System & { name: string } = {
    name: 'palcirc-drips',
    priority: 60,
    update(dt: number) {
      const step = Math.min(dt, 0.05);
      for (const d of sets) if (dripsLive(game, d)) d.update(step);
    },
  };
  game.addSystem(sys);
}

// ---------------------------------------------------------------- instance LOD

/**
 * Distance-based selection of instances for the instanced parts of a long landmark (the Circus
 * facade): near sets draw only the instances within `radius` of the camera, far sets only the
 * others. Instances are repacked into the first slots and `count` is set, so the draw calls stay
 * the same and far detail costs nothing. Positions are in the landmark's local frame.
 */
export class InstanceLod {
  private readonly sets: { meshes: THREE.InstancedMesh[]; mats: THREE.Matrix4[]; pos: THREE.Vector3[]; near: boolean }[] = [];
  private readonly last = new THREE.Vector3(Infinity, 0, 0);

  constructor(public radius: number) {}

  /** Registers the InstancedMeshes of `group` (built by `instanced` with these matrices). */
  add(group: THREE.Group, mats: THREE.Matrix4[], mode: 'near' | 'far') {
    const meshes = group.children.filter((c): c is THREE.InstancedMesh => (c as THREE.InstancedMesh).isInstancedMesh);
    if (!meshes.length) return;
    this.sets.push({ meshes, mats, pos: mats.map((m) => new THREE.Vector3().setFromMatrixPosition(m)), near: mode === 'near' });
    if (mode === 'far') for (const m of meshes) { m.count = 0; m.visible = false; }
  }

  /** Re-selects the instances for a camera at `cam` (local frame); cheap no-op if it barely moved. */
  update(cam: THREE.Vector3, force = false) {
    if (!force && cam.distanceToSquared(this.last) < 36) return;
    this.last.copy(cam);
    const r2 = this.radius * this.radius;
    for (const s of this.sets) {
      let k = 0;
      for (let i = 0; i < s.mats.length; i++) {
        if (s.pos[i].distanceToSquared(cam) < r2 !== s.near) continue;
        for (const m of s.meshes) m.setMatrixAt(k, s.mats[i]);
        k++;
      }
      for (const m of s.meshes) {
        m.count = k;
        m.visible = k > 0; // empty InstancedMeshes still cost a program bind each
        m.instanceMatrix.needsUpdate = true;
      }
    }
  }

  get size() {
    return this.sets.length;
  }
}

/** Drives an InstanceLod from the camera, four times a second, while its landmark is visible. */
export function attachLod(game: Game, obj: THREE.Object3D, lod: InstanceLod) {
  if (!lod.size || typeof document === 'undefined') return;
  const inv = new THREE.Matrix4();
  const p = new THREE.Vector3();
  let t = 1;
  const sys: System & { name: string } = {
    name: 'palcirc-lod',
    priority: 96,
    update(dt: number) {
      t += dt;
      if (t < 0.25) return;
      t = 0;
      if (!obj.parent || !obj.visible) return;
      inv.copy(obj.matrixWorld).invert();
      lod.update(p.copy(game.camera.position).applyMatrix4(inv));
    },
  };
  game.addSystem(sys);
}
