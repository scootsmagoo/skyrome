/**
 * Texture coordinates for arches. The cut-stone materials draw their courses along v, 0.6 m apart
 * (gfx/textures/stonePatch.ts), so an arch whose v runs along the curve is built of wedge blocks:
 * joints straight across the soffit, joints pointing at the centre on the face. Box projection gave it
 * level courses instead, with the bedding turning a corner half-way up.
 */
import * as THREE from 'three';
import type { MeshBuilder } from '../../gfx/MeshBuilder';
import type { MaterialId } from '../../gfx/materialIds';
import { boxProjectUVs } from '../../gfx/uv';
import { UV_METERS } from '../../gfx/textures/catalog';
import { makeGeometry } from './geom';

/** Course height of the cut-stone materials (m). */
export const COURSE = 0.6;

/** The masonry version of a stone: marble has its own id for walls, the others are cut stone already. */
export function masonry(mat: MaterialId): MaterialId {
  return mat === 'marble' ? 'marble_ashlar' : mat;
}

/** v (m) along an arch of radius r: whole courses up each side, half a course either side of the crown. */
export function voussoirV(angle: number, r: number): number {
  const t = angle <= Math.PI / 2 ? angle : Math.PI - angle;
  const k = Math.max(1, Math.round(((Math.PI / 2) * r) / 0.5 - 0.5)) + 0.5;
  // The two sides are different stones.
  return ((t / (Math.PI / 2)) * k + (angle <= Math.PI / 2 ? 0 : 200)) * COURSE;
}

/**
 * Give a piece of wall with a round arch (axis along z, centre (cx, cy), radius r) box UVs in the
 * builder's frame, and its soffit UVs that run round the curve. Add the result with `uv: 'keep'`.
 */
export function archUVs(g: THREE.BufferGeometry, cx: number, cy: number, r: number, m?: THREE.Matrix4): THREE.BufferGeometry {
  const out = g.index ? g.toNonIndexed() : g.clone();
  const boxed = boxProjectUVs(m ? out.clone().applyMatrix4(m) : out.clone());
  const uv = (boxed.getAttribute('uv') as THREE.BufferAttribute).clone();
  const pos = out.getAttribute('position');
  for (let i = 0; i < pos.count; i += 3) {
    let on = true;
    let flat = true;
    let mx = 0;
    for (let k = i; k < i + 3; k++) {
      const x = pos.getX(k) - cx;
      const y = pos.getY(k) - cy;
      if (Math.abs(Math.hypot(x, y) - r) > 1e-3 || y < -1e-3) on = false;
      if (Math.abs(pos.getZ(k) - pos.getZ(i)) > 1e-4) flat = false;
      mx += x;
    }
    if (!on || flat) continue;
    for (let k = i; k < i + 3; k++) {
      let a = Math.atan2(pos.getY(k) - cy, pos.getX(k) - cx);
      if (Math.abs(a - Math.PI / 2) < 1e-6) a += mx > 0 ? -1e-5 : 1e-5;
      uv.setXY(k, pos.getZ(k) / UV_METERS, voussoirV(a, r) / UV_METERS);
    }
  }
  out.setAttribute('uv', uv);
  return out;
}

/** Radial UVs for a flat or moulded band round an arch: u outward from the centre, v along the curve. */
export function bandUVs(g: THREE.BufferGeometry, cx: number, cy: number, r: number): THREE.BufferGeometry {
  const out = g.index ? g.toNonIndexed() : g.clone();
  const pos = out.getAttribute('position');
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i += 3) {
    const mx = pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2) - 3 * cx;
    for (let k = i; k < i + 3; k++) {
      const x = pos.getX(k) - cx;
      const y = pos.getY(k) - cy;
      let a = Math.max(0, Math.atan2(y, x));
      if (y < 0) a = x > 0 ? 0 : Math.PI;
      if (Math.abs(a - Math.PI / 2) < 1e-6) a += mx > 0 ? -1e-5 : 1e-5;
      // (z joins u so the band's edges, which run straight back, are not one stretched line)
      uv[k * 2] = (Math.hypot(x, y) + Math.abs(pos.getZ(k))) / UV_METERS;
      uv[k * 2 + 1] = voussoirV(a, r) / UV_METERS;
    }
  }
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return out;
}

/**
 * The ring of wedge blocks round an arch of radius r on a wall face: a flat half-annulus r0 → r1 a finger proud of
 * the face at z (`side` −1 faces −z, 1 faces +z). 2n triangles.
 */
export function voussoirRing(b: MeshBuilder, mat: MaterialId, m: THREE.Matrix4, o: { cx: number; cy: number; r: number; r0: number; r1: number; z: number; n: number; side?: -1 | 1; proud?: number }) {
  const side = o.side ?? -1;
  const z = o.z + side * (o.proud ?? 0.012);
  const pos: number[] = [];
  const nor: number[] = [];
  const at = (r: number, i: number) => {
    const a = Math.PI - (Math.PI * i) / o.n;
    return [o.cx + Math.cos(a) * r, o.cy + Math.sin(a) * r, z];
  };
  for (let i = 0; i < o.n; i++) {
    const A = at(o.r0, i), B = at(o.r1, i), C = at(o.r1, i + 1), D = at(o.r0, i + 1);
    for (const p of side < 0 ? [A, B, C, A, C, D] : [A, C, B, A, D, C]) {
      pos.push(...p);
      nor.push(0, 0, side);
    }
  }
  b.add(bandUVs(makeGeometry(pos, nor), o.cx, o.cy, o.r), masonry(mat), m, { uv: 'keep', castShadow: false });
}
