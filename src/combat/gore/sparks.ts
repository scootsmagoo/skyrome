/**
 * Sparks off steel and chips off wood where a blow is stopped (a parry, a blade on a guard): one
 * THREE.Points, hidden while there are none. They fly in real time, so they burst while the
 * hit-stop holds the fighters still.
 */
import * as THREE from 'three';
import { smallAtTheEye } from './blood';

const MAX = 120;
const STEEL = new THREE.Color(3.2, 2.1, 0.9);
const WOOD = new THREE.Color(0.5, 0.36, 0.2);

export class SparkFx {
  readonly points: THREE.Points;
  private readonly pos = new Float32Array(MAX * 3);
  private readonly col = new Float32Array(MAX * 3);
  private readonly vel = new Float32Array(MAX * 3);
  private readonly life = new Float32Array(MAX);
  private readonly span = new Float32Array(MAX);
  private readonly tint = new Float32Array(MAX * 3);
  private count = 0;

  constructor(private readonly rng: () => number = Math.random) {
    const geo = new THREE.BufferGeometry();
    for (const [name, a] of [['position', this.pos], ['color', this.col]] as const) {
      const attr = new THREE.BufferAttribute(a, 3);
      attr.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute(name, attr);
    }
    geo.setDrawRange(0, 0);
    this.points = new THREE.Points(geo, smallAtTheEye(new THREE.PointsMaterial({ size: 0.035, sizeAttenuation: true, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })));
    this.points.name = 'combat:sparks';
    this.points.frustumCulled = false;
    this.points.visible = false;
  }

  /** `n` sparks from `at`, thrown out along (dx, dz) and up. */
  burst(at: THREE.Vector3Like, dx: number, dz: number, n: number, steel: boolean, speed = 4) {
    const c = steel ? STEEL : WOOD;
    for (let i = 0; i < n; i++) {
      const k = this.count < MAX ? this.count++ : Math.floor(this.rng() * MAX);
      const j = k * 3;
      const s = speed * (0.35 + this.rng());
      this.pos[j] = at.x;
      this.pos[j + 1] = at.y;
      this.pos[j + 2] = at.z;
      this.vel[j] = (dx * 0.4 + (this.rng() - 0.5) * 1.6) * s;
      this.vel[j + 1] = (0.15 + this.rng() * 0.8) * s;
      this.vel[j + 2] = (dz * 0.4 + (this.rng() - 0.5) * 1.6) * s;
      this.tint.set([c.r, c.g, c.b], j);
      this.span[k] = this.life[k] = (steel ? 0.16 : 0.3) * (0.6 + this.rng() * 0.8);
    }
    this.points.visible = true;
  }

  /** `dt`: real seconds. */
  update(dt: number) {
    if (!this.count) return;
    for (let i = 0; i < this.count; ) {
      this.life[i] -= dt;
      const j = i * 3;
      if (this.life[i] <= 0) {
        const l = --this.count;
        if (l !== i) {
          for (const a of [this.pos, this.vel, this.tint]) a.copyWithin(j, l * 3, l * 3 + 3);
          this.life[i] = this.life[l];
          this.span[i] = this.span[l];
        }
        continue;
      }
      this.vel[j + 1] -= 9.8 * dt;
      const k = this.life[i] / this.span[i];
      for (let a = 0; a < 3; a++) {
        this.pos[j + a] += this.vel[j + a] * dt;
        this.col[j + a] = this.tint[j + a] * k;
      }
      i++;
    }
    const geo = this.points.geometry;
    geo.setDrawRange(0, this.count);
    geo.getAttribute('position').needsUpdate = true;
    geo.getAttribute('color').needsUpdate = true;
    this.points.visible = this.count > 0;
  }

  get alive(): number {
    return this.count;
  }

  clear() {
    this.count = 0;
    this.points.visible = false;
  }

  dispose() {
    this.points.removeFromParent();
    this.points.geometry.dispose();
    (this.points.material as THREE.Material).dispose();
  }
}
