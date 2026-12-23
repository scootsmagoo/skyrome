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

const right = (left: number) => (left === B.shinL ? B.shinR : left === B.thighL ? B.thighR : left === B.upperArmL ? B.upperArmR : B.forearmR);

/** `joint` is the elbow's height for an arm code, the knee's for a leg's. Moves the skinned point `p` (rest position `rest`, blended skin matrix `skin`) out of the limb named by `legs`. */
export function pushLimb(p: THREE.Vector3, rest: THREE.Vector3, legs: ArrayLike<number>, joint: number, bones: readonly THREE.Matrix4[], skin: THREE.Matrix4) {
  const [ax, az, keep, code] = [legs[0], legs[1], legs[2], legs[3]];
  if (!(keep > 0)) return p;
  const armed = code > 2.5;
  lift.set(0, 0, 0);
  // Two limbs for most cloth: both thighs or both calves. Low behind the leg an outer layer (a quarter more) goes by the
  // calves and the thighs, since the skirt under it goes by the thighs; cloth at the arms' height goes by the upper arm,
  // the forearm, and below the hip by the leg on its side too.
  for (let n = 0; n < (armed || code > 2.2 ? 4 : 2); n++) {
    const arm = armed && n < 2;
    const u = rest.y / joint;
    if (armed && (n === 0 ? u < 0.78 : n === 2 ? u > 0.91 : n === 3 && u > (rest.z > az ? 0.48 : 0.67))) continue;
    const side = armed ? (code < 4 ? 1 : -1) : (n & 1) === 0 ? 1 : -1;
    const calf = armed ? n === 3 : code > 1.5 && n < 2;
    const left = calf ? B.shinL : !arm ? B.thighL : n === 0 ? B.upperArmL : B.forearmL;
    const bone = side > 0 ? left : right(left);
    const ex = side * ax * (armed && !arm ? 0.42 : 1);
    const ey = arm ? joint : calf ? Math.min(rest.y, armed ? 0.445 * joint : joint) : rest.y;
    dir.set(side * Math.max(0, side * (rest.x - ex)), 0, rest.z - az);
    const o0 = dir.length();
    if (o0 < 1e-4) continue;
    // A thigh's thickness and a cloak's clearance: no less than the skirt under it keeps (fit.ts).
    const r = Math.min(armed && !arm ? 0.146 * joint * Math.min(1, (0.91 - u) / 0.06) : keep, o0 * 0.98);
    if (r <= 0) continue;
    dir.transformDirection(skin);
    if (!arm) dir.setY(Math.max(0, dir.y)).normalize();
    const s0 = arm ? (n === 0 ? 0 : -0.43 * joint) : -0.16;
    const s1 = arm ? (n === 0 ? 0.285 * joint : 0) : 0.16;
    a.set(ex, ey + s0, az).applyMatrix4(bones[bone]);
    ab.set(ex, ey + s1, az).applyMatrix4(bones[bone]).sub(a);
    // A forearm held out level goes out through the cloth: driven to its far end, the cloth stood out in shards.
    const hang = arm && n === 1 ? Math.min(1, Math.max(0, (ab.y / ab.length() - 0.35) / 0.3)) : 1;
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
