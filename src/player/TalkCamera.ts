/**
 * The camera while somebody talks: over the player's shoulder, with the speaker's face in the upper
 * half of the picture (the dialogue panel has the lower). The plain follow camera stands right behind
 * the player, who then hides the person they talk to.
 *
 * Runs after CameraRig and only bends its result for as long as a conversation lasts, so the player's
 * own view (yaw, zoom, first or third person) is as they left it afterwards. In first person the eye
 * stays and only turns. When no spot at either shoulder sees the speaker (a cell, a narrow door) the
 * camera is the player's own eye. The player turns to whoever they talk to, and after dark a small
 * lamp's worth of light falls on the speaker's face.
 */
import * as THREE from 'three';
import type { Game, System } from '../core/Game';
import { Layer } from '../core/Physics';
import { clamp } from '../core/math';
import type { LightHandle } from '../world/lights/LightPool';
import type { Player } from './Player';

export const TALK_CAMERA = {
  /** Seconds to swing in and out. */
  time: 0.5,
  /** Nobody is framed from further off than this (m): a voice across a square leaves the view alone. */
  reach: 9,
  /** A third person who puts a word in is looked at when they are within this angle of the one talked to. */
  sideGlance: THREE.MathUtils.degToRad(50),
  /** Look this far under the eyes (share of the distance): the face stands clear of the panel. */
  lookBelow: 0.13,
  /** Nobody else's head or shoulders may be nearer than this to the line of sight (m). */
  elbow: 0.42,
  /** How fast the player turns to the speaker (rad/s). */
  turn: 6,
  /** The light on the speaker after dark (street scenes at night are nearly black without it). */
  lamp: { color: 0xffb878, intensity: 5, distance: 5 },
};

/** Shoulder spots to try, best first: metres behind the player, out to the side, and over their feet. */
export const TALK_SPOTS = [
  { back: 1.25, side: 0.9, up: 1.62 },
  { back: 0.7, side: 0.75, up: 1.64 },
  { back: 0.25, side: 0.55, up: 1.66 },
] as const;

type V3 = { x: number; y: number; z: number };

/**
 * Where to stand to see `face` past somebody whose feet are at `feet`: the first spot that is not in a
 * wall and has a free line to the face, the preferred shoulder first at each distance. A spot with
 * somebody else in the picture (`crowded`) is only taken when there is no other. Null = none.
 */
export function talkSpot(feet: V3, face: V3, side: 1 | -1, clear: (a: V3, b: V3) => boolean, crowded?: (a: V3, b: V3) => boolean): V3 | null {
  const dx = face.x - feet.x;
  const dz = face.z - feet.z;
  const d = Math.hypot(dx, dz);
  if (d < 0.3) return null;
  const fx = dx / d;
  const fz = dz / d;
  let second: V3 | null = null;
  for (const s of TALK_SPOTS)
    for (const k of [side, -side]) {
      // Right of somebody looking along (fx, fz) is (-fz, fx).
      const spot = { x: feet.x - fx * s.back - fz * s.side * k, y: feet.y + s.up, z: feet.z - fz * s.back + fx * s.side * k };
      if (!clear({ x: feet.x, y: spot.y, z: feet.z }, spot) || !clear(spot, face)) continue;
      if (!crowded?.(spot, face)) return spot;
      second ??= spot;
    }
  return second;
}

const face = new THREE.Vector3();
const eye = new THREE.Vector3();
const aim = new THREE.Vector3();
const dir = new THREE.Vector3();
const quat = new THREE.Quaternion();
const mat = new THREE.Matrix4();
const UP = new THREE.Vector3(0, 1, 0);

export class TalkCamera implements System {
  readonly name = 'talkCamera';
  /** After CameraRig (100): it bends what the rig made. */
  readonly priority = 101;
  /** Off for tools that place the camera themselves. */
  enabled = true;
  private blend = 0;
  private npcId: string | null = null;
  /** The spot of this conversation, and where player and face were when it was chosen. */
  private spot: THREE.Vector3 | null = null;
  private readonly chosenFeet = new THREE.Vector3(Infinity, 0, 0);
  private readonly chosenFace = new THREE.Vector3(Infinity, 0, 0);
  private readonly look = new THREE.Vector3();
  private readonly pos = new THREE.Vector3();
  private fresh = true;
  private lamp: LightHandle | null = null;

  constructor(
    private readonly game: Game,
    private readonly player: Player,
  ) {}

  lateUpdate(dt: number) {
    const view = this.enabled ? this.game.dialogue?.view : null;
    const p = this.player;
    const { camera } = this.game;
    const framed = !!view && this.faceOf(view.npcId, face) && Math.hypot(face.x - p.position.x, face.z - p.position.z) < TALK_CAMERA.reach;
    this.blend = clamp(this.blend + (framed ? dt : -dt) / TALK_CAMERA.time, 0, 1);
    if (!framed) this.lamp?.setEnabled(false);
    if (this.blend === 0) {
      this.npcId = null;
      this.fresh = true;
      return;
    }
    if (framed) {
      const feet = p.root.position;
      if (view.npcId !== this.npcId || this.chosenFeet.distanceTo(feet) > 0.6 || this.chosenFace.distanceTo(face) > 0.6) {
        this.npcId = view.npcId;
        this.chosenFeet.copy(feet);
        this.chosenFace.copy(face);
        const rig = this.game.getSystem<System & { shoulderSide: 1 | -1 }>('cameraRig');
        const s = talkSpot(feet, face, rig?.shoulderSide ?? 1, this.clear, this.crowded);
        this.spot = s ? new THREE.Vector3(s.x, s.y, s.z) : null;
      }
      if (p.viewMode === 'first') eye.copy(camera.position);
      else if (this.spot) eye.copy(this.spot);
      else eye.set(feet.x, feet.y + p.eyeHeight, feet.z);
      aim.copy(face);
      // Somebody else puts a word in: a glance their way, if they stand near the line.
      if (view.speaker !== 'npc' && view.speaker !== 'player' && this.faceOf(view.speaker, dir)) {
        const a = Math.atan2(face.x - eye.x, face.z - eye.z);
        const b = Math.atan2(dir.x - eye.x, dir.z - eye.z);
        const off = Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a)));
        if (off < TALK_CAMERA.sideGlance && dir.distanceTo(eye) < TALK_CAMERA.reach) aim.copy(dir);
      }
      this.shine(eye);
      if (p.viewMode !== 'first') this.turn(Math.atan2(face.x - p.position.x, face.z - p.position.z), dt);
      aim.y -= aim.distanceTo(eye) * TALK_CAMERA.lookBelow;
      if (this.fresh) {
        this.look.copy(aim);
        this.pos.copy(eye);
        this.fresh = false;
      } else {
        const k = 1 - Math.exp(-7 * dt);
        this.look.lerp(aim, k);
        this.pos.lerp(eye, k);
      }
    }
    const t = this.blend * this.blend * (3 - 2 * this.blend);
    if (p.viewMode !== 'first') camera.position.lerp(this.pos, t);
    quat.setFromRotationMatrix(mat.lookAt(this.pos, this.look, UP));
    camera.quaternion.slerp(quat, t);
    // At the player's own eye, or passing through it: no head from inside.
    if (p.avatar && p.viewMode !== 'first') {
      const near = Math.hypot(camera.position.x - p.root.position.x, camera.position.z - p.root.position.z);
      if (near < 0.42) p.avatar.root.visible = false;
    }
  }

  /** The world stands still while people talk (nobody else moves the figure), so it is turned here. */
  private turn(to: number, dt: number) {
    const p = this.player;
    p.turnToward(to, TALK_CAMERA.turn, dt);
    if (Math.abs(p.root.rotation.y - p.heading) < 1e-3) return;
    p.root.rotation.y = p.heading;
    this.game.invalidate?.();
  }

  /** Between the speaker and the camera, a little above: only lit from dusk to dawn, and no flame to see. */
  private shine(from: THREE.Vector3) {
    dir.copy(from).sub(aim).setY(0).normalize();
    dir.set(aim.x + dir.x * 1.1, aim.y + 0.55, aim.z + dir.z * 1.1);
    this.lamp ??= this.game.lights?.request({ position: dir, ...TALK_CAMERA.lamp, night: true, glow: 0, priority: 4 }) ?? null;
    this.lamp?.setPosition(dir);
    this.lamp?.setEnabled(true);
  }

  /** Somebody who is neither of the two stands in the picture: at the camera's elbow, or in front of the face. */
  private readonly crowded = (a: V3, b: V3) => {
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const l2 = dx * dx + dz * dz || 1;
    return (this.game.actors?.all?.() ?? []).some((o) => {
      if (o.id === this.npcId || (o as unknown) === this.player || o.id === 'player') return false;
      const { x, y, z } = o.position;
      if (Math.abs(y + 1.6 - a.y) > 1.6) return false;
      const t = ((x - a.x) * dx + (z - a.z) * dz) / l2;
      if (t > 0.9 || t < -0.3) return false;
      return Math.hypot(x - a.x - dx * t, z - a.z - dz * t) < TALK_CAMERA.elbow;
    });
  };

  /** Nothing solid between two points (people don't count). */
  private readonly clear = (a: V3, b: V3) => {
    dir.set(b.x - a.x, b.y - a.y, b.z - a.z);
    const d = dir.length();
    if (d < 1e-3) return true;
    dir.divideScalar(d);
    return !this.game.physics.raycast(a, dir, d + 0.15, Layer.World | Layer.CameraBlock);
  };

  /** Eye height of somebody, by their head where they have one (seated and lying people). */
  private faceOf(id: string, out: THREE.Vector3): boolean {
    const a = this.game.actors?.get(id);
    if (!a) return false;
    const av = a.avatar as { bone?(name: 'head'): THREE.Object3D; eyeHeight?: number } | null;
    const bone = av?.bone?.('head');
    if (bone) {
      bone.updateWorldMatrix(true, false);
      out.setFromMatrixPosition(bone.matrixWorld);
      out.y += 0.07;
    } else out.set(a.position.x, a.position.y + (av?.eyeHeight ?? 1.6), a.position.z);
    return true;
  }
}
