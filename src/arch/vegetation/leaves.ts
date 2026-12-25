/**
 * Leaves: cards that show one spray of the leaf atlas each (gfx/textures/tools/leaf-atlas.py draws it, the library material
 * `leaves` and the vegetation's own copies of it show it). A spray is a strip of one or two quads, bent along its length, that
 * grows from its stem end; crowns, creepers and hedges are all made of them, so a crown's outline is leaves and the sky shows
 * between them.
 *
 * What is lit is the crown, not the card: the caller gives each corner a soft normal and a shade, and the shader uses the
 * normal from both sides. Trunks of the far stand-ins and dark cores share the mesh: they sit on the atlas's white patch and
 * take their colour from the vertices.
 */
import * as THREE from 'three';

export type LeafKind = 'plane' | 'fig' | 'laurel' | 'olive' | 'oleander' | 'pine' | 'ivy' | 'cypress' | 'flower';

const S = 1024;
/** Cells of the atlas: x, y from the top, w, h in pixels (keep in step with leaf-atlas.py). */
export const LEAF_CELLS: Record<LeafKind, readonly [number, number, number, number]> = {
  plane: [0, 0, 256, 512],
  fig: [256, 0, 256, 512],
  laurel: [512, 0, 256, 512],
  olive: [768, 0, 256, 512],
  oleander: [0, 512, 256, 512],
  pine: [256, 512, 256, 512],
  ivy: [512, 512, 256, 512],
  cypress: [768, 512, 256, 344],
  flower: [768, 856, 168, 168],
};
/** The middle of the white patch (its uv never changes over a triangle, so no mip blurs it). */
const WHITE: readonly [number, number] = [1004 / S, 1 - 1004 / S];
/** And of the dark one: what is inside a hedge. */
const DARK: readonly [number, number] = [964 / S, 1 - 1004 / S];
/** Kept clear of the cell's rim (pixels): the neighbours stay out of the coarser mips. */
const INSET = 5;

export interface Spray {
  kind: LeafKind;
  /** The stem end. */
  base: THREE.Vector3;
  /** The way it grows (unit) and the way its face looks (unit, square to it). */
  grow: THREE.Vector3;
  face: THREE.Vector3;
  length: number;
  /** Width over length; default the cell's own shape. */
  aspect?: number;
  /** How far the tip hangs below the straight line, as a part of the length. */
  droop?: number;
  segments?: 1 | 2;
  /** 0..1: its own phase in the wind. */
  id?: number;
  flip?: boolean;
  tint?: readonly [number, number, number];
}

const GREEN: readonly [number, number, number] = [1, 1, 1];

export class LeafBuilder {
  private pos: number[] = [];
  private nor: number[] = [];
  private col: number[] = [];
  private uv: number[] = [];
  private leaf: number[] = [];
  private head: number[] = [];
  private index: number[] = [];
  sprays = 0;

  /** `light(p, along, out)`: the soft normal at a corner into `out`, and how much light reaches it (0..1+). */
  spray(s: Spray, light: (p: THREE.Vector3, along: number, out: THREE.Vector3) => number) {
    const [cx, cy, cw, ch] = LEAF_CELLS[s.kind];
    const n = s.segments ?? 2;
    const w = (s.length * (s.aspect ?? cw / ch)) / 2;
    const u0 = (cx + INSET) / S, u1 = (cx + cw - INSET) / S, v0 = 1 - (cy + ch - INSET) / S, v1 = 1 - (cy + INSET) / S;
    SIDE.crossVectors(s.grow, s.face).normalize();
    const start = this.pos.length / 3;
    const tint = s.tint ?? GREEN;
    for (let k = 0; k <= n; k++) {
      const t = k / n;
      const sag = (s.droop ?? 0) * s.length * t * t;
      // The strip is a shallow gutter turned face up in the middle: it never lies in one plane.
      const lift = n > 1 && k === 1 ? 0.07 * s.length : 0;
      for (const side of [-1, 1]) {
        P.copy(s.base).addScaledVector(s.grow, t * s.length).addScaledVector(SIDE, side * w).addScaledVector(s.face, lift);
        P.y -= sag;
        const k1 = light(P, t, N);
        this.pos.push(P.x, P.y, P.z);
        this.nor.push(N.x, N.y, N.z);
        this.col.push(k1 * tint[0], k1 * tint[1], k1 * tint[2]);
        this.uv.push((side < 0) === !s.flip ? u0 : u1, v0 + (v1 - v0) * t);
        this.leaf.push(s.id ?? 0, t);
        this.head.push(s.kind === 'flower' ? 1 : 0);
      }
      if (k) {
        const a = start + (k - 1) * 2;
        this.index.push(a, a + 1, a + 3, a, a + 3, a + 2);
      }
    }
    this.sprays++;
  }

  /** Any solid part (position, normal, colour = its albedo): bark, a dark core. */
  solid(g: THREE.BufferGeometry) {
    const p = g.getAttribute('position'), n = g.getAttribute('normal'), c = g.getAttribute('color');
    const start = this.pos.length / 3;
    for (let i = 0; i < p.count; i++) {
      this.pos.push(p.getX(i), p.getY(i), p.getZ(i));
      this.nor.push(n.getX(i), n.getY(i), n.getZ(i));
      this.col.push(c.getX(i), c.getY(i), c.getZ(i));
      this.uv.push(WHITE[0], WHITE[1]);
      this.leaf.push(0, 0);
      this.head.push(0);
    }
    if (g.index) for (let i = 0; i < g.index.count; i++) this.index.push(start + g.index.getX(i));
    else for (let i = 0; i < p.count; i++) this.index.push(start + i);
  }

  /** The dark inside of still greenery (positions; `buildStill`). */
  core(g: THREE.BufferGeometry, shade = 1) {
    const flat = g.index ? g.toNonIndexed() : g;
    if (!flat.getAttribute('normal')) flat.computeVertexNormals();
    const p = flat.getAttribute('position'), n = flat.getAttribute('normal');
    for (let i = 0; i < p.count; i++) {
      this.index.push(this.pos.length / 3);
      this.pos.push(p.getX(i), p.getY(i), p.getZ(i));
      this.nor.push(n.getX(i), n.getY(i), n.getZ(i));
      this.col.push(shade, shade, shade);
      this.uv.push(DARK[0], DARK[1]);
      this.leaf.push(0, 0);
      this.head.push(0);
    }
  }

  get triangles() {
    return this.index.length / 3;
  }

  /**
   * For the static batches (gfx/MeshBuilder), which keep position, normal and uv alone: triangles without an index, and how much
   * light reaches each corner, which goes into the normal's length (MeshBuilder's `shelter`; the material `foliage_leaves` reads it).
   */
  buildStill(): { geometry: THREE.BufferGeometry; shade: Float32Array } {
    const n = this.index.length;
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2), shade = new Float32Array(n);
    this.index.forEach((j, i) => {
      for (let k = 0; k < 3; k++) (pos[i * 3 + k] = this.pos[j * 3 + k]), (nor[i * 3 + k] = this.nor[j * 3 + k]);
      uv[i * 2] = this.uv[j * 2];
      uv[i * 2 + 1] = this.uv[j * 2 + 1];
      shade[i] = Math.min(1, Math.max(STILL_MIN, this.col[j * 3]));
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    return { geometry, shade };
  }

  /** `wind`: with `aLeaf` (phase, height on the spray); `heads`: with `aHead` (1 on flowers). */
  build(o: { wind?: boolean; heads?: boolean } = {}): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    if (o.wind) g.setAttribute('aLeaf', new THREE.Float32BufferAttribute(this.leaf, 2));
    if (o.heads) g.setAttribute('aHead', new THREE.Float32BufferAttribute(this.head, 1));
    g.setIndex(this.index);
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}

/** The darkest a still leaf gets (normals are stored as bytes in some batches). */
const STILL_MIN = 0.3;

const SIDE = new THREE.Vector3();
const P = new THREE.Vector3();
const N = new THREE.Vector3();

/** One bunch of leaves at the end of a branch. */
export interface Cluster {
  center: THREE.Vector3;
  radius: THREE.Vector3;
}

export interface FoliageSpec {
  kind: LeafKind;
  /** Length of a spray (m), least and most. */
  length: readonly [number, number];
  aspect?: number;
  droop?: number;
  /** How the sprays grow: away from the bunch's middle, straight up, hanging (weights; the rest is chance). */
  out: number;
  up: number;
  tint?: readonly [number, number, number];
  /** How dark it is in the heart of the crown and under it (0..1; 1 = no shade). */
  heart?: number;
}

/**
 * The sprays of a crown: `count` on each cluster. They lie over the cluster's surface like shingles, tilted at random, base in and
 * tip out, some deeper inside; light falls off toward the middle of the cluster, the heart of the crown and its underside, which is
 * what gives a crown its depth.
 */
export function foliage(b: LeafBuilder, clusters: readonly Cluster[], crownC: THREE.Vector3, crownR: THREE.Vector3, s: FoliageSpec, count: number, segments: 1 | 2, rnd: () => number, scale = 1, bright = 1) {
  const d = new THREE.Vector3(), g = new THREE.Vector3(), f = new THREE.Vector3(), q = new THREE.Vector3(), t = new THREE.Vector3(), base = new THREE.Vector3(), wob = new THREE.Vector3();
  const heart = s.heart ?? 0.45;
  const ball = (v: THREE.Vector3) => {
    do v.set(rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1); while (v.lengthSq() > 1 || v.lengthSq() < 0.01);
    return v.normalize();
  };
  for (const c of clusters) {
    // Leaves grow to the light: more of them on the side of the bunch that looks out of the crown.
    q.copy(c.center).sub(crownC).divide(crownR);
    for (let i = 0; i < count; i++) {
      ball(d).addScaledVector(q, 0.55);
      d.y += 0.12;
      d.normalize();
      const deep = 0.45 + 0.5 * Math.sqrt(rnd());
      const len = (s.length[0] + (s.length[1] - s.length[0]) * rnd()) * scale;
      ball(t);
      g.copy(d).multiplyScalar(s.out).addScaledVector(t, 1 - s.out);
      g.y += s.up;
      g.normalize();
      // Its face: outward and to the sky, as square to its growth as can be.
      f.copy(d);
      f.y += 0.35;
      ball(wob);
      f.addScaledVector(wob, 0.45);
      f.addScaledVector(g, -f.dot(g));
      if (f.lengthSq() < 0.02) f.copy(wob).addScaledVector(g, -wob.dot(g));
      f.normalize();
      base.copy(d).multiply(c.radius).multiplyScalar(deep).add(c.center).addScaledVector(g, -len * 0.5);
      const own = 0.86 + 0.26 * rnd();
      b.spray({ kind: s.kind, base, grow: g, face: f, length: len, aspect: s.aspect, droop: (s.droop ?? 0) * (0.5 + rnd()), segments, id: rnd(), flip: rnd() < 0.5, tint: s.tint }, (p, along, out) => {
        t.copy(p).sub(crownC).divide(crownR);
        const reach = Math.min(1.1, t.length()), high = t.y;
        out.copy(p).sub(c.center).divide(c.radius);
        const near = Math.min(1, out.length());
        out.normalize().multiplyScalar(0.5).addScaledVector(t.normalize(), 0.45).addScaledVector(f, 0.3);
        out.y += 0.12;
        out.normalize();
        const depth = heart + (1 - heart) * Math.min(1, Math.max(0, (reach - 0.25) / 0.7));
        const under = 0.72 + 0.28 * Math.min(1, Math.max(0, high * 0.8 + 0.75));
        return 1.35 * bright * own * depth * under * (0.5 + 0.3 * near + 0.26 * along);
      });
    }
  }
}
