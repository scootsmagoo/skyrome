/**
 * A part for the MeshBuilder in one pass: the geometry's triangles spelled out (non-indexed), moved by the matrix, with world-
 * scale box UVs. It is what `toNonIndexed().applyMatrix4(m)` + `boxProjectUVs` give, number for number, without the
 * attribute objects, clones and per-vertex calls between them: the city's walls and the landmarks are some tens of
 * thousands of parts, a tenth of the boot.
 */
import * as THREE from 'three';

const N3 = new THREE.Matrix3();

/** The attribute's numbers when it is a plain float one of `size` per vertex, else null. */
function plain(g: THREE.BufferGeometry, name: string, size: number): Float32Array | null {
  const a = g.getAttribute(name) as THREE.BufferAttribute | undefined;
  return a && !(a as unknown as { isInterleavedBufferAttribute?: boolean }).isInterleavedBufferAttribute && a.itemSize === size && !a.normalized && a.array instanceof Float32Array ? a.array : null;
}

/**
 * The part (position, normal, uv only), or null when the geometry is not a plain one (interleaved, packed, without
 * normals): the caller takes the long way. `box`: metres per texture repeat of box UVs; null keeps the geometry's own.
 */
export function transformedPart(geometry: THREE.BufferGeometry, matrix: THREE.Matrix4 | undefined, box: number | null): THREE.BufferGeometry | null {
  const P = plain(geometry, 'position', 3), N = plain(geometry, 'normal', 3);
  const T = box === null ? plain(geometry, 'uv', 2) : null;
  if (!P || !N || (box === null && !T) || geometry.drawRange.start !== 0 || geometry.drawRange.count !== Infinity) return null;
  const index = geometry.index?.array ?? null;
  const count = index ? index.length : P.length / 3;
  if (N.length < P.length || (box !== null && count % 3)) return null;
  const pos = new Float32Array(count * 3), nor = new Float32Array(count * 3), uv = new Float32Array(count * 2);
  const e = matrix?.elements, n = matrix ? N3.getNormalMatrix(matrix).elements : null;
  for (let i = 0; i < count; i++) {
    const j = index ? index[i] : i, a = j * 3, o = i * 3;
    const x = P[a], y = P[a + 1], z = P[a + 2], nx = N[a], ny = N[a + 1], nz = N[a + 2];
    if (e && n) {
      const w = 1 / (e[3] * x + e[7] * y + e[11] * z + e[15]);
      pos[o] = (e[0] * x + e[4] * y + e[8] * z + e[12]) * w;
      pos[o + 1] = (e[1] * x + e[5] * y + e[9] * z + e[13]) * w;
      pos[o + 2] = (e[2] * x + e[6] * y + e[10] * z + e[14]) * w;
      const tx = n[0] * nx + n[3] * ny + n[6] * nz, ty = n[1] * nx + n[4] * ny + n[7] * nz, tz = n[2] * nx + n[5] * ny + n[8] * nz;
      const k = 1 / (Math.sqrt(tx * tx + ty * ty + tz * tz) || 1);
      nor[o] = tx * k;
      nor[o + 1] = ty * k;
      nor[o + 2] = tz * k;
    } else {
      pos[o] = x;
      pos[o + 1] = y;
      pos[o + 2] = z;
      nor[o] = nx;
      nor[o + 1] = ny;
      nor[o + 2] = nz;
    }
    if (T) {
      uv[i * 2] = T[j * 2];
      uv[i * 2 + 1] = T[j * 2 + 1];
    }
  }
  if (box !== null) boxUVs(pos, nor, uv, 1 / box);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  // (As BufferGeometry.clone does; toNonIndexed starts afresh.)
  if (!index) g.userData = geometry.userData;
  return g;
}

/** boxProjectUVs (uv.ts) over bare arrays: each triangle on the plane its own normal faces, signed by its shading normals. */
function boxUVs(P: Float32Array, N: Float32Array, uv: Float32Array, s: number) {
  for (let i = 0; i < P.length; i += 9) {
    let nx = N[i] + N[i + 3] + N[i + 6], ny = N[i + 1] + N[i + 4] + N[i + 7], nz = N[i + 2] + N[i + 5] + N[i + 8];
    const ax = P[i + 3] - P[i], ay = P[i + 4] - P[i + 1], az = P[i + 5] - P[i + 2];
    const bx = P[i + 6] - P[i], by = P[i + 7] - P[i + 1], bz = P[i + 8] - P[i + 2];
    const gx = ay * bz - az * by, gy = az * bx - ax * bz, gz = ax * by - ay * bx;
    if (gx * gx + gy * gy + gz * gz > 1e-12) {
      const f = gx * nx + gy * ny + gz * nz < 0 ? -1 : 1;
      nx = gx * f;
      ny = gy * f;
      nz = gz * f;
    }
    const x = Math.abs(nx), y = Math.abs(ny), z = Math.abs(nz);
    const o = (i / 3) * 2;
    for (let k = 0; k < 3; k++) {
      const p = i + k * 3, q = o + k * 2;
      if (y >= x && y >= z) {
        uv[q] = P[p] * s;
        uv[q + 1] = P[p + 2] * s;
      } else if (x >= z) {
        uv[q] = P[p + 2] * Math.sign(nx || 1) * s;
        uv[q + 1] = P[p + 1] * s;
      } else {
        uv[q] = P[p] * -Math.sign(nz || 1) * s;
        uv[q + 1] = P[p + 1] * s;
      }
    }
  }
}
