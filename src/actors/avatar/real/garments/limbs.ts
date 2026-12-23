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

/** `joint` is the elbow's height for an arm code, the knee's for a leg's. Moves the skinned point `p` (rest position `rest`, blended skin matrix `skin`) out of the limb named by `legs`. */
export function pushLimb(p: THREE.Vector3, rest: THREE.Vector3, legs: ArrayLike<number>, joint: number, bones: readonly THREE.Matrix4[], skin: THREE.Matrix4) {
  const [ax, az, keep, code] = [legs[0], legs[1], legs[2], legs[3]];
  if (!(keep > 0)) return p;
  const armed = code > 2.5;
  lift.set(0, 0, 0);
  for (let k = 0; k < 2; k++) {
    const arm = armed && (k === 1 || rest.y > 0.78 * joint);
    const thigh = armed && !arm;
    const side = armed ? (code < 4 ? 1 : -1) : k === 0 ? 1 : -1;
    const calf = thigh && rest.z < az && rest.y < 0.67 * joint;
    const bone = calf ? (side > 0 ? B.shinL : B.shinR) : thigh ? (side > 0 ? B.thighL : B.thighR) : arm ? (k === 0 ? (side > 0 ? B.upperArmL : B.upperArmR) : side > 0 ? B.forearmL : B.forearmR) : code < 1.5 ? (k === 0 ? B.thighL : B.thighR) : k === 0 ? B.shinL : B.shinR;
    const ex = side * ax * (thigh ? 0.42 : 1);
    const ey = arm ? joint : calf ? Math.min(rest.y, 0.445 * joint) : !armed && code >= 2 ? Math.min(rest.y, joint) : rest.y;
    dir.set(side * Math.max(0, side * (rest.x - ex)), 0, rest.z - az);
    const o0 = dir.length();
    if (o0 < 1e-4) continue;
    const r = Math.min(thigh ? 0.115 * joint : keep, o0 * 0.98);
    dir.transformDirection(skin);
    if (!arm) dir.setY(Math.max(0, dir.y)).normalize();
    const s0 = arm ? (k === 0 ? 0 : -0.43 * joint) : -0.16;
    const s1 = arm ? (k === 0 ? 0.285 * joint : 0) : 0.16;
    a.set(ex, ey + s0, az).applyMatrix4(bones[bone]);
    ab.set(ex, ey + s1, az).applyMatrix4(bones[bone]).sub(a);
    // A forearm held out level goes out through the cloth: driven to its far end, the cloth stood out in shards.
    const hang = arm && k === 1 ? Math.min(1, Math.max(0, (ab.y / ab.length() - 0.35) / 0.3)) : 1;
    q.copy(p).sub(a);
    q.addScaledVector(ab, -Math.min(1, Math.max(0, q.dot(ab) / ab.dot(ab))));
    const t = q.dot(dir);
    let h = r - t;
    if (h <= 0) continue;
    if (arm) {
      const f = Math.min(1, h / 0.05);
      h += Math.max(0, 0.1 * joint - r) * f * f * (3 - 2 * f);
    }
    const w = q.addScaledVector(dir, -t).length() / (r + (0.9 + 3 * (code % 1)) * h);
    if (w >= 1) continue;
    l.copy(dir).multiplyScalar(Math.min(h, 0.4) * hang * (1 - w * w * (3 - 2 * w)));
    if (l.lengthSq() > lift.lengthSq()) lift.copy(l);
  }
  return p.add(lift);
}
