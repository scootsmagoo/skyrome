/**
 * The cloth material's limb push (clothMaterial.ts, LEG_PUSH) in script: the same arithmetic on plain vectors, so
 * tests (and pictures drawn without a graphics card) can tell where a moving limb puts the cloth.
 */
import * as THREE from 'three';
import { B } from '../../rig';

const a = new THREE.Vector3();
const ab = new THREE.Vector3();
const dir = new THREE.Vector3();
const q = new THREE.Vector3();
const l = new THREE.Vector3();
const lift = new THREE.Vector3();

/** Moves the skinned point `p` (rest position `rest`, blended skin matrix `skin`) out of the limb named by `legs`. */
export function pushLimb(p: THREE.Vector3, rest: THREE.Vector3, legs: ArrayLike<number>, elbowY: number, bones: readonly THREE.Matrix4[], skin: THREE.Matrix4) {
  const [ax, az, r, code] = [legs[0], legs[1], legs[2], legs[3]];
  if (!(r > 0)) return p;
  const arm = code > 2.5;
  lift.set(0, 0, 0);
  for (let k = 0; k < 2; k++) {
    const side = arm ? (code < 4 ? 1 : -1) : k === 0 ? 1 : -1;
    const bone = arm ? (k === 0 ? (side > 0 ? B.upperArmL : B.upperArmR) : side > 0 ? B.forearmL : B.forearmR) : code < 1.5 ? (k === 0 ? B.thighL : B.thighR) : k === 0 ? B.shinL : B.shinR;
    const ex = side * ax;
    const ey = arm ? elbowY : rest.y;
    dir.set(side * Math.max(0, side * (rest.x - ex)), 0, rest.z - az);
    if (dir.length() < 1e-4) continue;
    dir.transformDirection(skin);
    const s0 = arm ? (k === 0 ? 0 : -0.37 * elbowY) : -0.16;
    const s1 = arm ? (k === 0 ? 0.285 * elbowY : 0) : 0.16;
    a.set(ex, ey + s0, az).applyMatrix4(bones[bone]);
    ab.set(ex, ey + s1, az).applyMatrix4(bones[bone]).sub(a);
    q.copy(p).sub(a);
    q.addScaledVector(ab, -Math.min(1, Math.max(0, q.dot(ab) / ab.dot(ab))));
    const t = q.dot(dir);
    let h = r - t;
    if (h <= 0) continue;
    if (arm) {
      const f = Math.min(1, h / 0.05);
      h += Math.max(0, 0.1 * elbowY - r) * f * f * (3 - 2 * f);
    }
    const w = q.addScaledVector(dir, -t).length() / (r + 0.9 * h);
    if (w >= 1) continue;
    l.copy(dir).multiplyScalar(Math.min(h, 0.4) * (1 - w * w * (3 - 2 * w)));
    if (l.lengthSq() > lift.lengthSq()) lift.copy(l);
  }
  return p.add(lift);
}
