/**
 * Animals that belong to a place: the oxen before a night cart, a mule waiting to unload, the cattle market, a dog asleep by a
 * popina. A builder collects them in its own frames (all face −z there, like its props) and hangs them on its object: they are
 * a `Herd` (src/npc/animals), alive near by, one cheap draw further off.
 */
import type * as THREE from 'three';
import type { Draw } from '../../arch/fabric/draw';
import { Herd, type HerdAnimal } from '../../npc/animals';

export class Livestock {
  readonly animals: HerdAnimal[] = [];

  /** An animal standing at a point of the frame `d`, facing its −z turned by `ry`. A body of the same size keeps people out of it. */
  add(d: Draw, kind: HerdAnimal['kind'], x: number, y: number, z: number, ry: number, o: Omit<HerdAnimal, 'kind' | 'x' | 'y' | 'z' | 'yaw'> & { solid?: boolean } = {}) {
    const { solid = true, ...rest } = o;
    const f = d.at(x, y, z, ry);
    const p = f.point(0, 0, 0);
    this.animals.push({ kind, x: p.x, y: p.y, z: p.z, yaw: f.yaw + Math.PI, ...rest });
    if (!solid) return;
    const k = o.size ?? 1;
    const lie = o.stance === 'lie';
    if (kind === 'ox') f.solid(-0.35 * k, lie ? 0 : 0.3, -1.05 * k, 0.35 * k, lie ? 0.85 : 1.4 * k, 0.88 * k);
    else if (kind === 'mule') f.solid(-0.26 * k, 0.3, -0.85 * k, 0.26 * k, 1.4 * k, 0.72 * k);
  }

  /** A pair of oxen under one yoke, `half` either side of the pole of the cart whose frame is `d` (variant `CART_FOR.pair`, standing at `z` 3.25 behind them). */
  yoked(d: Draw, half: number, z: number, ground: (x: number, z: number) => number = () => 0, solid = true) {
    let top = 0;
    for (const s of [-1, 1]) {
      const x = s * half;
      const y = ground(x, z);
      top += y / 2;
      this.add(d, 'ox', x, y, z, s * 0.03, { solid, size: 1, seed: s > 0 ? 7 : 12, coat: s > 0 ? 0 : 1 });
    }
    // The yoke lies on both necks before the withers, with a pin down each side of a neck and a strap under the throat.
    const yz = z - 0.735;
    const at = (x: number) => ({ x, y: top + (Math.abs(Math.abs(x) - half) < 0.2 ? 1.525 : 1.475), z: yz });
    const xs = [-half - 0.36, -half - 0.17, -half, -half + 0.17, 0, half - 0.17, half, half + 0.17, half + 0.36];
    for (let i = 1; i < xs.length; i++) d.rod('wood', at(xs[i - 1]), at(xs[i]), 0.042, 7);
    d.rod('wood_dark', { x: 0, y: top + 1.33, z: yz }, { x: 0, y: top + 1.55, z: yz }, 0.05, 6);
    for (const s of [-1, 1]) for (const e of [-0.2, 0.2]) d.rod('wood_dark', { x: s * half + e, y: top + 1.6, z: yz }, { x: s * half + e * 0.92, y: top + 1.12, z: yz - 0.02 }, 0.016, 5);
  }

  /** Put them on the finished object of the builder. */
  on(object: THREE.Object3D, name: string) {
    if (this.animals.length) object.add(new Herd(name, this.animals).group);
  }
}
