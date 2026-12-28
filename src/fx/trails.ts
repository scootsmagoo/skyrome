/**
 * The traces of the blades in the air: every fighter's recent path (trail.ts) as one ribbon mesh, rebuilt while somebody
 * strikes and hidden otherwise. Steel that has been here a moment ago, in the light it is in: it covers a little of
 * what is behind it, and adds nothing at night.
 */
import * as THREE from 'three';
import { overPicture } from './particles';
import { SUB, TRAIL_LIFE, type Trail } from './trail';

/** Enough for six blades at 60 Hz (a tenth of a second each). */
const SECTIONS = 6 * (10 * SUB + 1);

const VERT = /* glsl */ `
attribute vec4 aColor;
attribute float aAcross;
varying vec4 vColor;
varying float vAcross;
void main() {
  vColor = aColor;
  vAcross = aAcross;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  // Nothing sweeps across the lens.
  vColor.a *= smoothstep(0.18, 0.5, -mv.z);
  gl_Position = projectionMatrix * mv;
}
`;

const FRAG = /* glsl */ `
varying vec4 vColor;
varying float vAcross;
void main() {
  // Thin toward the hand, full just short of the point's path, soft at its very edge.
  float edge = 1.0 - smoothstep(0.94, 1.0, vAcross);
  float a = vColor.a * edge * (0.22 * vAcross * vAcross + 0.6 * smoothstep(0.72, 0.95, vAcross));
  if (a < 0.004) discard;
  gl_FragColor = vec4(vColor.rgb, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * a, a);
}
`;

export class TrailMesh {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly pos = new THREE.BufferAttribute(new Float32Array(SECTIONS * 6), 3).setUsage(THREE.DynamicDrawUsage);
  private readonly col = new THREE.BufferAttribute(new Float32Array(SECTIONS * 8), 4).setUsage(THREE.DynamicDrawUsage);
  /** Sections written this frame, and the first of the ribbon being written. */
  private n = 0;
  private start = 0;
  private readonly index: Uint16Array;
  private quads = 0;
  // What the section writer needs of the ribbon at hand.
  private r = 0;
  private g = 0;
  private b = 0;
  private a = 0;
  private readonly eye = new THREE.Vector3();
  private readonly prev = new THREE.Vector3();

  constructor() {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', this.pos);
    geo.setAttribute('aColor', this.col);
    const across = new Float32Array(SECTIONS * 2);
    for (let i = 0; i < SECTIONS; i++) across[i * 2 + 1] = 1;
    geo.setAttribute('aAcross', new THREE.BufferAttribute(across, 1));
    this.index = new Uint16Array(SECTIONS * 6);
    geo.setIndex(new THREE.BufferAttribute(this.index, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setDrawRange(0, 0);
    const mat = new THREE.ShaderMaterial({ name: 'fx:trails', vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide, fog: false });
    overPicture(mat);
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.name = 'fx:trails';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 7;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.visible = false;
  }

  begin(camera: THREE.Camera) {
    this.n = this.quads = 0;
    this.eye.setFromMatrixPosition(camera.matrixWorld);
  }

  /** One blade's trace: `inner` m of it from the point back, in this light. */
  add(trail: Trail, t: number, inner: number, light: THREE.Color, alpha: number) {
    this.start = this.n;
    this.r = light.r;
    this.g = light.g;
    this.b = light.b;
    this.a = alpha;
    trail.sections(t, inner, this.section);
  }

  private readonly section = (ix: number, iy: number, iz: number, ox: number, oy: number, oz: number, alpha: number) => {
    if (this.n >= SECTIONS) return;
    const i = this.n++;
    const p = this.pos.array as Float32Array;
    const c = this.col.array as Float32Array;
    const o = i * 6;
    p[o] = ix;
    p[o + 1] = iy;
    p[o + 2] = iz;
    p[o + 3] = ox;
    p[o + 4] = oy;
    p[o + 5] = oz;
    if (i > this.start) {
      // A thrust runs along the blade and would leave a ribbon of no width: give it a hair of it, square to the eye.
      const tx = ox - this.prev.x;
      const ty = oy - this.prev.y;
      const tz = oz - this.prev.z;
      const bx = ox - ix;
      const by = oy - iy;
      const bz = oz - iz;
      const tl = Math.hypot(tx, ty, tz);
      const bl = Math.hypot(bx, by, bz);
      if (tl > 1e-5 && bl > 1e-5) {
        const along = Math.abs(tx * bx + ty * by + tz * bz) / (tl * bl);
        if (along > 0.8) {
          const ex = this.eye.x - ox;
          const ey = this.eye.y - oy;
          const ez = this.eye.z - oz;
          let sx = by * ez - bz * ey;
          let sy = bz * ex - bx * ez;
          let sz = bx * ey - by * ex;
          const k = (((along - 0.8) / 0.2) * 0.028) / (Math.hypot(sx, sy, sz) || 1);
          sx *= k;
          sy *= k;
          sz *= k;
          p[o] = ox - sx;
          p[o + 1] = oy - sy;
          p[o + 2] = oz - sz;
          p[o + 3] = ox + sx;
          p[o + 4] = oy + sy;
          p[o + 5] = oz + sz;
        }
      }
      const q = this.quads++ * 6;
      const a = (i - 1) * 2;
      this.index[q] = a;
      this.index[q + 1] = a + 1;
      this.index[q + 2] = a + 2;
      this.index[q + 3] = a + 2;
      this.index[q + 4] = a + 1;
      this.index[q + 5] = a + 3;
    }
    this.prev.set(ox, oy, oz);
    for (let e = 0; e < 8; e += 4) {
      c[i * 8 + e] = this.r;
      c[i * 8 + e + 1] = this.g;
      c[i * 8 + e + 2] = this.b;
      c[i * 8 + e + 3] = alpha * this.a;
    }
  };

  end() {
    const geo = this.mesh.geometry;
    this.mesh.visible = this.quads > 0;
    geo.setDrawRange(0, this.quads * 6);
    if (!this.quads) return;
    for (const [a, size] of [[this.pos, 6], [this.col, 8]] as const) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, this.n * size);
      a.needsUpdate = true;
    }
    const ix = geo.index!;
    ix.clearUpdateRanges();
    ix.addUpdateRange(0, this.quads * 6);
    ix.needsUpdate = true;
  }

  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}

export { TRAIL_LIFE };
