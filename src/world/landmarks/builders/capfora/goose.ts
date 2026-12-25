/**
 * One of Juno's geese: a skin drawn over a bent spine (tail, body, breast, the S of the neck, head), folded wings, a bill, legs with
 * webbed feet. Some 200 triangles; `low` some 90. Faces −z, feet at y = 0. A flock is not eleven of the same bird: `pose`.
 */
import * as THREE from 'three';
import type { MeshBuilder } from '../../../../gfx/MeshBuilder';
import { paint } from './paint';

export type GoosePose = 'stand' | 'alert' | 'graze' | 'sit';

/** Rings from the tail to the brow: z, y, half width, half height. */
type Ring = readonly [number, number, number, number];
const BODY: readonly Ring[] = [[0.4, 0.425, 0.014, 0.008], [0.31, 0.39, 0.07, 0.036], [0.18, 0.335, 0.128, 0.098], [0.02, 0.305, 0.155, 0.138], [-0.12, 0.32, 0.138, 0.132]];
const NECK: Record<GoosePose, readonly Ring[]> = {
  stand: [[-0.215, 0.385, 0.084, 0.09], [-0.255, 0.475, 0.046, 0.05], [-0.25, 0.57, 0.034, 0.037], [-0.255, 0.655, 0.033, 0.036], [-0.285, 0.71, 0.041, 0.042], [-0.33, 0.718, 0.036, 0.037], [-0.365, 0.707, 0.022, 0.024]],
  alert: [[-0.205, 0.4, 0.08, 0.088], [-0.24, 0.5, 0.043, 0.047], [-0.252, 0.62, 0.032, 0.035], [-0.262, 0.735, 0.031, 0.034], [-0.29, 0.8, 0.04, 0.041], [-0.335, 0.81, 0.036, 0.037], [-0.37, 0.802, 0.022, 0.024]],
  graze: [[-0.225, 0.34, 0.084, 0.088], [-0.3, 0.325, 0.047, 0.05], [-0.375, 0.26, 0.034, 0.037], [-0.425, 0.175, 0.033, 0.036], [-0.455, 0.105, 0.04, 0.042], [-0.475, 0.065, 0.034, 0.036], [-0.487, 0.036, 0.021, 0.023]],
  sit: [[-0.205, 0.37, 0.084, 0.09], [-0.235, 0.45, 0.047, 0.05], [-0.215, 0.53, 0.034, 0.037], [-0.21, 0.6, 0.033, 0.036], [-0.235, 0.65, 0.041, 0.042], [-0.28, 0.655, 0.036, 0.037], [-0.315, 0.643, 0.022, 0.024]],
};

/** A closed skin over rings that stand square to their spine (in the plane x = `x`), `n` corners each. */
function loft(rings: readonly Ring[], n: number, x = 0): THREE.BufferGeometry {
  const pos: number[] = [], idx: number[] = [];
  rings.forEach(([z, y, w, h], i) => {
    const a = rings[Math.max(0, i - 1)], b = rings[Math.min(rings.length - 1, i + 1)];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]), nz = (b[1] - a[1]) / l, ny = -(b[0] - a[0]) / l; // square to the spine, up its back
    for (let k = 0; k < n; k++) {
      const t = ((k + 0.5) / n) * Math.PI * 2;
      pos.push(x + Math.sin(t) * w, y + Math.cos(t) * h * ny, z + Math.cos(t) * h * nz);
    }
    if (i) for (let k = 0; k < n; k++) {
      const p = (i - 1) * n, q = i * n, k1 = (k + 1) % n;
      idx.push(p + k, p + k1, q + k, p + k1, q + k1, q + k);
    }
  });
  const last = (rings.length - 1) * n;
  for (let k = 1; k < n - 1; k++) idx.push(0, k + 1, k, last, last + k, last + k + 1);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export function goose(b: MeshBuilder, at: THREE.Matrix4, high: boolean, pose: GoosePose = 'stand') {
  const m = pose === 'sit' ? at.clone().multiply(new THREE.Matrix4().makeTranslation(0, -0.165, 0)) : at;
  const neck = NECK[pose], n = high ? 8 : 5, orange = paint('#E08A2A', 0.6);
  b.add(loft([...BODY, ...(high ? neck : neck.filter((_, i) => i !== 2 && i !== 5))], n), 'fabric_white', m);
  // The bill goes on from the brow, a little down.
  const [z1, y1] = neck[5], [z2, y2] = neck[6], l = Math.hypot(z2 - z1, y2 - y1), fz = (z2 - z1) / l, fy = (y2 - y1) / l;
  const along = (d: number, w: number, h: number): Ring => [z2 + fz * d, y2 + fy * d - d * 0.12, w, h];
  b.add(loft([along(-0.012, 0.021, 0.021), along(0.03, 0.017, 0.013), along(0.062, 0.012, 0.006)], high ? 5 : 3), orange, m);
  if (high) for (const s of [-1, 1]) {
    // Eyes, and the wings folded along the back with their tips crossed over the tail.
    const eye = new THREE.OctahedronGeometry(0.0075, 0);
    eye.translate(s * 0.036, y1 + 0.012, z1);
    b.add(eye, 'black', m);
    const wing = loft([[-0.13, 0.365, 0.012, 0.03], [-0.04, 0.36, 0.026, 0.085], [0.12, 0.372, 0.026, 0.078], [0.27, 0.41, 0.018, 0.04], [0.43, 0.44, 0.005, 0.01]], 6);
    const p = wing.getAttribute('position');
    // (out over the flank, in to the tail)
    for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) + s * (0.138 - 0.4 * Math.max(0, p.getZ(i) - 0.08) - 1.25 * Math.max(0, p.getY(i) - 0.385) - 0.25 * Math.max(0, -0.06 - p.getZ(i))));
    wing.computeVertexNormals();
    b.add(wing, 'fabric_white', m);
  }
  if (pose === 'sit') return;
  for (const s of [-1, 1]) {
    const z = s * 0.03 + 0.01;
    const leg = new THREE.CylinderGeometry(0.016, 0.011, 0.2, 4, 1, true);
    leg.translate(s * 0.065, 0.115, z);
    b.add(leg, orange, m);
    const foot = new THREE.BufferGeometry();
    const t = [s * 0.065, 0.03, z], heel = [s * 0.065, 0.004, z + 0.025], l1 = [s * 0.065 - 0.045, 0.004, z - 0.075], mid = [s * 0.065, 0.004, z - 0.095], r1 = [s * 0.065 + 0.045, 0.004, z - 0.075];
    foot.setAttribute('position', new THREE.Float32BufferAttribute([t, mid, l1, t, r1, mid, t, l1, heel, t, heel, r1].flat(), 3));
    b.add(foot, orange, m);
  }
}
