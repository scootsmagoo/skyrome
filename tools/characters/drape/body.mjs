/**
 * The reference bodies as colliders for the cloth solver: the game's own mesh (public/models/people/<sex>.glb,
 * LOD 0, already in the bind pose; metres, x = the figure's left, y up, z forward), signed distance fields of its
 * trunk and of each arm (an arm can be swung about its shoulder while the cloth settles), and the heights the
 * game's levels() names (src/actors/avatar/build/body.ts).
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
export const ROOT = join(here, '..', '..', '..');
const RIGS = JSON.parse(readFileSync(join(here, '..', 'rigs.json'), 'utf8'));
const BI = Object.fromEntries(RIGS.bones.map((b, i) => [b, i]));

export function readGlb(path) {
  const b = readFileSync(path);
  const n = b.readUInt32LE(12);
  const json = JSON.parse(b.subarray(20, 20 + n).toString());
  const bin = b.subarray(20 + n + 8);
  const T = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
  const K = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
  const accessor = (i) => {
    const a = json.accessors[i];
    const v = json.bufferViews[a.bufferView];
    const C = T[a.componentType];
    const k = K[a.type];
    const off = (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
    const step = v.byteStride ?? k * C.BYTES_PER_ELEMENT;
    const out = new C(a.count * k);
    for (let e = 0; e < a.count; e++) out.set(new C(bin.buffer.slice(bin.byteOffset + off + e * step, bin.byteOffset + off + e * step + k * C.BYTES_PER_ELEMENT)), e * k);
    return out;
  };
  return { json, accessor };
}

/** Signed distance on a voxel grid (exact within `band` of the surface, clamped beyond). */
export class Sdf {
  constructor(lo, hi, h, band) {
    this.h = h;
    this.band = band;
    this.lo = lo.map((v) => v - band - 2 * h);
    this.dim = lo.map((v, k) => Math.ceil((hi[k] - v + 2 * band + 4 * h) / h) + 1);
    this.d = new Float32Array(this.dim[0] * this.dim[1] * this.dim[2]).fill(NaN);
  }
  /**
   * Take in a mesh (union). `sheet`: an open sheet of cloth, whose outward side is its normals' side and which is
   * `thick` thick; beyond its edges the distance is unsigned.
   */
  add(TriGrid, pos, nrm, index, { sheet = false, thick = 0 } = {}) {
    const { h, band, lo, dim, d } = this;
    const grid = new TriGrid(pos, index, 0.03);
    const mark = new Uint8Array(d.length);
    const R = Math.ceil(band / h);
    for (let t = 0; t < index.length; t += 3) {
      const a = [0, 0, 0], b = [0, 0, 0];
      for (let k = 0; k < 3; k++) {
        const v = [0, 1, 2].map((c) => pos[index[t + c] * 3 + k]);
        a[k] = Math.max(0, Math.floor((Math.min(...v) - lo[k]) / h) - R);
        b[k] = Math.min(dim[k] - 1, Math.ceil((Math.max(...v) - lo[k]) / h) + R);
      }
      for (let z = a[2]; z <= b[2]; z++) for (let y = a[1]; y <= b[1]; y++) mark.fill(1, a[0] + dim[0] * (y + dim[1] * z), b[0] + 1 + dim[0] * (y + dim[1] * z));
    }
    // Open edges (a sheet's, and where the arms were cut off the trunk): the sign means nothing beyond them.
    const open = new Set();
    {
      const n = new Map();
      for (let t = 0; t < index.length; t += 3)
        for (let k = 0; k < 3; k++) {
          const p = index[t + k], q = index[t + ((k + 1) % 3)];
          const key = p < q ? p * 1e6 + q : q * 1e6 + p;
          n.set(key, (n.get(key) ?? 0) + 1);
        }
      for (const [key, c] of n) if (c === 1) open.add(key);
    }
    const hit = { tri: 0, u: 0, v: 0, d2: 0 };
    const fresh = new Float32Array(d.length).fill(NaN);
    for (let z = 0, i = 0; z < dim[2]; z++)
      for (let y = 0; y < dim[1]; y++)
        for (let x = 0; x < dim[0]; x++, i++) {
          if (!mark[i]) continue;
          const px = lo[0] + x * h, py = lo[1] + y * h, pz = lo[2] + z * h;
          if (!grid.nearest(px, py, pz, band, hit)) continue;
          const [a, b, c] = [index[hit.tri * 3], index[hit.tri * 3 + 1], index[hit.tri * 3 + 2]];
          const w = [1 - hit.u - hit.v, hit.u, hit.v];
          let s = 0;
          for (let k = 0; k < 3; k++) {
            const q = pos[a * 3 + k] * w[0] + pos[b * 3 + k] * w[1] + pos[c * 3 + k] * w[2];
            const m = nrm[a * 3 + k] * w[0] + nrm[b * 3 + k] * w[1] + nrm[c * 3 + k] * w[2];
            s += ([px, py, pz][k] - q) * m;
          }
          let sign = s < 0 ? -1 : 1;
          if (sign < 0) {
            const e = [[b, c], [a, c], [a, b]].find((_, k) => w[k] < 1e-4);
            if (e && open.has(Math.min(...e) * 1e6 + Math.max(...e))) sign = 1;
          }
          fresh[i] = sign * Math.sqrt(hit.d2) - thick;
        }
    // Far voxels: deep inside where both ends of the run along x are inside, else out.
    for (let z = 0; z < dim[2]; z++)
      for (let y = 0; y < dim[1]; y++) {
        const row = dim[0] * (y + dim[1] * z);
        for (let x = 0; x < dim[0]; x++) {
          if (!Number.isNaN(fresh[row + x])) continue;
          let e = x;
          while (e < dim[0] && Number.isNaN(fresh[row + e])) e++;
          const inside = !sheet && x > 0 && e < dim[0] && fresh[row + x - 1] < 0 && fresh[row + e] < 0;
          fresh.fill(inside ? -band : band, row + x, row + e);
          x = e;
        }
      }
    for (let i = 0; i < d.length; i++) d[i] = Number.isNaN(d[i]) ? fresh[i] : Math.min(d[i], fresh[i]);
    return this;
  }
  /** Distance at p; the (unnormalised) gradient into g. */
  at(px, py, pz, g) {
    const { h, lo, dim, d } = this;
    let x = (px - lo[0]) / h, y = (py - lo[1]) / h, z = (pz - lo[2]) / h;
    if (x < 0 || y < 0 || z < 0 || x >= dim[0] - 1 || y >= dim[1] - 1 || z >= dim[2] - 1) return this.band;
    const ix = x | 0, iy = y | 0, iz = z | 0;
    x -= ix;
    y -= iy;
    z -= iz;
    const sy = dim[0], sz = dim[0] * dim[1];
    const i = ix + sy * iy + sz * iz;
    const a = d[i], b = d[i + 1], c = d[i + sy], e = d[i + sy + 1], f = d[i + sz], j = d[i + sz + 1], k = d[i + sz + sy], l = d[i + sz + sy + 1];
    const x00 = a + (b - a) * x, x10 = c + (e - c) * x, x01 = f + (j - f) * x, x11 = k + (l - k) * x;
    const y0 = x00 + (x10 - x00) * y, y1 = x01 + (x11 - x01) * y;
    if (g) {
      g[2] = y1 - y0;
      g[1] = (x10 - x00) * (1 - z) + (x11 - x01) * z;
      g[0] = ((b - a) * (1 - y) + (e - c) * y) * (1 - z) + ((j - f) * (1 - y) + (l - k) * y) * z;
    }
    return y0 + (y1 - y0) * z;
  }
}

export class Body {
  constructor(sex, TriGrid) {
    this.sex = sex;
    this.TriGrid = TriGrid;
    const { json, accessor } = readGlb(join(ROOT, 'public', 'models', 'people', `${sex}.glb`));
    const node = json.nodes.find((n) => n.name === `${sex}_lod0`);
    const pr = json.meshes[node.mesh].primitives[0];
    const names = json.skins[node.skin].joints.map((j) => json.nodes[j].name);
    this.pos = accessor(pr.attributes.POSITION);
    this.nrm = accessor(pr.attributes.NORMAL);
    this.index = Uint32Array.from(accessor(pr.indices));
    const J = accessor(pr.attributes.JOINTS_0);
    const W = accessor(pr.attributes.WEIGHTS_0);
    const n = this.pos.length / 3;
    this.arm = new Float32Array(n);
    this.head = new Float32Array(n);
    for (let v = 0; v < n; v++)
      for (let k = 0; k < 4; k++) {
        const b = names[J[v * 4 + k]];
        if (/^(upperArm|forearm|hand|fingers|index)/.test(b)) this.arm[v] += W[v * 4 + k];
        if (b === 'head') this.head[v] += W[v * 4 + k];
      }
    const R = RIGS.rigs[sex];
    this.J = R.joints;
    const s = (this.s = R.s);
    const hip = R.joints.thighL[1];
    const shoulder = R.joints.upperArmL[1];
    const waist = hip + (shoulder - hip) * 0.31;
    const knee = R.joints.shinL[1];
    const ankle = R.joints.footL[1];
    this.height = R.height;
    this.L = {
      s, hip, shoulder, waist, belt: waist + 0.005 * s, knee, ankle, crotch: hip - 0.075 * s, chest: R.joints.chest[1] + 0.07 * s, armpit: shoulder - 0.085 * s,
      neckBase: Math.max(shoulder + 0.075 * s, R.height - R.headH - 0.022 * s), hemShort: hip - 0.2 * s, hemKnee: knee + 0.05 * s, hemLong: ankle + 0.035 * s,
      elbow: R.joints.forearmL[1], wrist: R.joints.handL[1],
    };
    this.grid = new TriGrid(this.pos, this.index, 0.03);
    this.trunkIndex = this.subset((v) => this.arm[v] < 0.5);
    this.trunkGrid = new TriGrid(this.pos, this.trunkIndex, 0.03);
  }
  subset(keep) {
    const out = [];
    for (let t = 0; t < this.index.length; t += 3) if (keep(this.index[t]) && keep(this.index[t + 1]) && keep(this.index[t + 2])) out.push(this.index[t], this.index[t + 1], this.index[t + 2]);
    return Uint32Array.from(out);
  }
  /** The trunk of a far body (lod 1 to 3), as the game draws it. */
  coarse(lod) {
    const { json, accessor } = readGlb(join(ROOT, 'public', 'models', 'people', `${this.sex}.glb`));
    const node = json.nodes.find((n) => n.name === `${this.sex}_lod${lod}`);
    const pr = json.meshes[node.mesh].primitives[0];
    const arm = json.skins[node.skin].joints.map((j) => /^(upperArm|forearm|hand|fingers|index)/.test(json.nodes[j].name));
    const J = accessor(pr.attributes.JOINTS_0);
    const W = accessor(pr.attributes.WEIGHTS_0);
    const trunk = (v) => [0, 1, 2, 3].reduce((w, k) => w + (arm[J[v * 4 + k]] ? W[v * 4 + k] : 0), 0) < 0.5;
    const ix = accessor(pr.indices);
    const index = [];
    for (let t = 0; t < ix.length; t += 3) if (trunk(ix[t]) && trunk(ix[t + 1]) && trunk(ix[t + 2])) index.push(ix[t], ix[t + 1], ix[t + 2]);
    return { pos: accessor(pr.attributes.POSITION), index };
  }
  field(index, h = 0.008, band = 0.045) {
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (const v of index) for (let k = 0; k < 3; k++) {
      lo[k] = Math.min(lo[k], this.pos[v * 3 + k]);
      hi[k] = Math.max(hi[k], this.pos[v * 3 + k]);
    }
    // Room for layers of cloth round it.
    return new Sdf(lo.map((v) => v - 0.12), hi.map((v) => v + 0.12), h, band).add(this.TriGrid, this.pos, this.nrm, index);
  }
  /** The trunk's field (with the head and legs), made once. */
  trunk() {
    return (this._trunk ??= this.field(this.trunkIndex));
  }
  armField(side) {
    const sx = side === 'L' ? 1 : -1;
    this._arm ??= {};
    return (this._arm[side] ??= this.field(this.subset((v) => this.arm[v] >= 0.3 && this.pos[v * 3] * sx > 0), 0.008, 0.04));
  }
  /** z of the trunk's vertical axis at height y. */
  axis(y) {
    let a = Infinity, b = -Infinity;
    for (let v = 0; v < this.arm.length; v++) {
      if (this.arm[v] >= 0.5 || Math.abs(this.pos[v * 3 + 1] - y) > 0.012) continue;
      a = Math.min(a, this.pos[v * 3 + 2]);
      b = Math.max(b, this.pos[v * 3 + 2]);
    }
    return a > b ? 0 : (a + b) / 2;
  }
  /** Point of the trunk at height y in direction deg (0 = the figure's left, 90 = front), `out` metres off it. */
  surface(y, deg, out = 0) {
    const a = (deg * Math.PI) / 180;
    const c = Math.cos(a), s = Math.sin(a);
    const zc = this.axis(y);
    const h = this.trunkGrid.raycast(c, y, zc + s, -c, 0, -s, 1);
    const r = (h < 0 ? 0.05 : 1 - h) + out;
    return [c * r, y, zc + s * r];
  }
  /** Radius of the trunk's hull (support) at height y per degree. */
  hull(y) {
    const zc = this.axis(y);
    const r = new Float32Array(360).fill(0.03);
    for (let v = 0; v < this.arm.length; v++) {
      if (this.arm[v] >= 0.5 || Math.abs(this.pos[v * 3 + 1] - y) > 0.012) continue;
      const x = this.pos[v * 3], z = this.pos[v * 3 + 2] - zc;
      for (let d = 0; d < 360; d++) r[d] = Math.max(r[d], x * Math.cos((d * Math.PI) / 180) + z * Math.sin((d * Math.PI) / 180));
    }
    return { r, zc, at: (deg) => r[((Math.round(deg) % 360) + 360) % 360] };
  }
  /** The hull to the nearest centimetre of height, kept. */
  hullAt(y) {
    const k = Math.round(y * 100);
    this._hulls ??= new Map();
    if (!this._hulls.has(k)) this._hulls.set(k, this.hull(k / 100));
    return this._hulls.get(k);
  }
  /** Nearest body point pushed `out` metres along the skin's normal. */
  onSkin(p, out = 0) {
    const h = { tri: 0, u: 0, v: 0, d2: 0 };
    this.grid.nearest(p[0], p[1], p[2], 0.5, h);
    const w = [1 - h.u - h.v, h.u, h.v];
    const q = [0, 0, 0], m = [0, 0, 0];
    for (let c = 0; c < 3; c++) for (let k = 0; k < 3; k++) {
      q[k] += this.pos[this.index[h.tri * 3 + c] * 3 + k] * w[c];
      m[k] += this.nrm[this.index[h.tri * 3 + c] * 3 + k] * w[c];
    }
    const l = Math.hypot(...m) || 1;
    return q.map((v, k) => v + (m[k] / l) * out);
  }
}
