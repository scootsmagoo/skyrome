/**
 * People who stand between the camera and a fight, or right in front of the lens, are drawn see-through; so is the
 * player with the lens in his back or his head (a corner, a crowd), fight or no fight.
 *
 * Materials are shared by the whole crowd, so nothing in them changes: a faded person's meshes are drawn after the
 * other solid ones and blended by the GPU's constant alpha (state set round their own draw calls). No new
 * material, shader or texture; nobody faded = nothing done.
 */
import * as THREE from 'three';
import type { Actor } from '../actors/Actor';

export const FADE = {
  /** Nearer to the lens than this (m, to the body's middle) people begin to go, and at `gone` they have gone. */
  near: 1.45,
  gone: 0.75,
  /** What is left of somebody who stands in the way of player or foe. */
  between: 0.2,
  /** Closer to the line of sight than this is in the way (m). */
  girth: 0.33,
  /** How fast they come and go (1/s). */
  rate: 7,
  /** People further from the player than this are never in the way (m). */
  reach: 8,
} as const;

interface Faded {
  a: number;
  seen: number;
  meshes: THREE.Mesh[];
  orders: number[];
}

/** After the sky (world/sky/SkyDome.ts, 1e9): what shows through must be there already. */
const LAST = 2e9;
/** With no fight on only people this near the lens matter (m, along x and z). */
const CAMERA_REACH = 1.6;
const NO_COLOR = new THREE.Color(0, 0, 0);

/** Nearest the segment a–b comes to the upright axis of a person standing at `p`. */
export function besideLine(a: THREE.Vector3Like, b: THREE.Vector3Like, p: THREE.Vector3Like, height = 1.75): number {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const l = dx * dx + dz * dz;
  const t = l > 1e-6 ? Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.z - a.z) * dz) / l)) : 0;
  const y = a.y + (b.y - a.y) * t;
  return Math.hypot(a.x + dx * t - p.x, a.z + dz * t - p.z, Math.max(0, p.y - y, y - p.y - height));
}

/** How solid somebody `d` metres from the lens is drawn. */
export const nearSolid = (d: number) => THREE.MathUtils.smoothstep(d, FADE.gone, FADE.near);

/** The same for the player, who is meant to stand near it: he thins out late, and is gone when the lens is inside him. */
export const selfSolid = (d: number) => Math.max(0.25, nearSolid(d + 0.35)) * THREE.MathUtils.smoothstep(d, 0.4, 0.75);

export class PeopleFade {
  private readonly faded = new Map<THREE.Object3D, Faded>();
  private stamp = 0;

  /** Is anybody see-through now? */
  get active() {
    return this.faded.size > 0;
  }

  /**
   * `eye`: the camera; `player`, `foe`: the two to be seen (no foe: nobody is in the way of anything, only at the
   * lens); `people`: everybody about.
   */
  update(dt: number, eye: THREE.Vector3Like, player: THREE.Object3D, foe: THREE.Object3D | null, people: readonly Actor[]) {
    this.stamp++;
    const me = player.position;
    const reach = foe ? FADE.reach : CAMERA_REACH;
    const mid = foe ? me : eye;
    for (const p of people) {
      const root = p.root;
      if (root === player || !p.avatar) continue;
      const at = root.position;
      if (Math.abs(at.x - mid.x) > reach || Math.abs(at.z - mid.z) > reach) continue;
      let want = nearSolid(besideLine(eye, eye, at));
      if (foe && want > FADE.between && root !== foe) {
        a.set(me.x, me.y + 1.1, me.z);
        b.set(foe.position.x, foe.position.y + 1.3, foe.position.z);
        if (this.before(eye, a, at) || this.before(eye, b, at)) want = FADE.between;
      }
      this.toward(root, want, dt);
    }
    this.toward(player, selfSolid(besideLine(eye, eye, me)), dt);
    for (const [root, f] of this.faded) if (f.seen !== this.stamp) this.toward(root, 1, dt);
  }

  /** Everybody solid again, at once. */
  clear() {
    for (const root of [...this.faded.keys()]) this.restore(root);
  }

  private before(eye: THREE.Vector3Like, to: THREE.Vector3, at: THREE.Vector3): boolean {
    // Only somebody nearer than the one looked at; standing right beside him is not in the way.
    const d = Math.hypot(at.x - eye.x, at.z - eye.z);
    return d < Math.hypot(to.x - eye.x, to.z - eye.z) - 0.3 && besideLine(eye, to, at) < FADE.girth;
  }

  private toward(root: THREE.Object3D, want: number, dt: number) {
    let f = this.faded.get(root);
    if (!f) {
      if (want > 0.98) return;
      f = { a: 1, seen: 0, meshes: [], orders: [] };
      this.faded.set(root, f);
      this.take(root, f);
    }
    // Hair, eyes and shields come and go with the level of detail.
    else if (this.stamp % 16 === 0) this.take(root, f);
    f.seen = this.stamp;
    f.a += (want - f.a) * (1 - Math.exp(-FADE.rate * dt));
    if (want > 0.98 && f.a > 0.96) this.restore(root);
    else root.userData.fade = f.a;
  }

  private take(root: THREE.Object3D, f: Faded) {
    const before: THREE.Object3D['onBeforeRender'] = (r) => {
      const gl = r.getContext();
      // (three's own type leaves the last two arguments out.)
      (r.state.setBlending as (...a: unknown[]) => void)(THREE.CustomBlending, THREE.AddEquation, THREE.ConstantAlphaFactor, THREE.OneMinusConstantAlphaFactor, null, null, null, NO_COLOR, f.a, false);
      // three turns blending off for a solid material: leave its books at "off" and switch it on beside them.
      r.state.setBlending(THREE.NoBlending);
      gl.enable(gl.BLEND);
    };
    const after: THREE.Object3D['onAfterRender'] = (r) => {
      const gl = r.getContext();
      gl.disable(gl.BLEND);
    };
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || Object.hasOwn(m, 'onBeforeRender')) return;
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      if (mats.some((k) => k.transparent)) return;
      f.meshes.push(m);
      f.orders.push(m.renderOrder);
      m.renderOrder = LAST;
      m.onBeforeRender = before;
      m.onAfterRender = after;
    });
  }

  private restore(root: THREE.Object3D) {
    const f = this.faded.get(root);
    if (!f) return;
    f.meshes.forEach((m, i) => {
      m.renderOrder = f.orders[i];
      delete (m as Partial<THREE.Mesh>).onBeforeRender;
      delete (m as Partial<THREE.Mesh>).onAfterRender;
    });
    delete root.userData.fade;
    this.faded.delete(root);
  }
}

const a = new THREE.Vector3();
const b = new THREE.Vector3();
