/**
 * The light on something small and rough in the air at a place: sky fill, the sun or moon if nothing stands in its way
 * (one ray), and the lamps the light pool has lit nearby. Worked out once when a puff is born; it lives a second.
 */
import * as THREE from 'three';
import { Layer } from '../core/Physics';
import type { Game } from '../core/Game';

const from = { x: 0, y: 0, z: 0 };
/** A puff faces every way at once: it takes this much of a light that a wall facing it would take. */
const ROUND = 0.55;
/** The sky's share left where the sun does not reach. */
const SHELTER = 0.6;

export class SceneLight {
  private lamps: THREE.PointLight[] | null = null;
  /** The last answer about the sun, and where it was asked. */
  private readonly asked = { x: Infinity, y: 0, z: 0, at: -1, sun: 1 };

  constructor(private readonly game: Game) {}

  private sunAt(x: number, y: number, z: number): number {
    const a = this.asked;
    const now = this.game.elapsed;
    if (Math.abs(a.x - x) + Math.abs(a.y - y) + Math.abs(a.z - z) < 0.8 && now - a.at < 0.4) return a.sun;
    from.x = x;
    from.y = y + 0.5;
    from.z = z;
    a.x = x;
    a.y = y;
    a.z = z;
    a.at = now;
    return (a.sun = this.game.physics.rayDistance(from, this.game.sky!.lighting.keyDir, 90, Layer.World) < 0 ? 1 : 0);
  }

  /** What a white puff at the place gives back (scene-linear radiance). `sky`: the open sky's share only (rain's splashes). */
  at(x: number, y: number, z: number, out: THREE.Color, sky = false): THREE.Color {
    const L = this.game.sky?.lighting;
    if (!L) return out.setRGB(0.5, 0.48, 0.44);
    const s = this.game.sky!;
    const inside = 1 - 0.6 * Math.min(1, Math.max(0, s.indoor));
    // The fill's even part, and the environment map's (both as the standard materials take them).
    const c = 0.2821 * inside;
    const env = ((this.game.scene.environmentIntensity ?? 0) * L.skyIrradiance) / Math.PI;
    out.setRGB(L.sh[0] * c + env, L.sh[1] * c + env, L.sh[2] * c + env);
    if (sky) return out;
    const sun = s.indoor > 0.5 ? 0 : this.sunAt(x, y, z);
    // What keeps the sun off keeps part of the sky off too (a street's walls, an awning): there the ground is darker as well.
    if (!sun) out.multiplyScalar(SHELTER);
    const key = ((L.keyIntensity * ROUND) / Math.PI) * sun;
    out.r += L.keyColor[0] * key;
    out.g += L.keyColor[1] * key;
    out.b += L.keyColor[2] * key;
    if (L.lampFactor > 0 || s.indoor > 0) this.addLamps(x, y, z, out);
    return out;
  }

  private addLamps(x: number, y: number, z: number, out: THREE.Color) {
    // The pool's lights are in the scene from the start and never change in number (LightPool).
    this.lamps ??= this.game.scene.children.filter((o): o is THREE.PointLight => (o as THREE.PointLight).isPointLight && o.name.startsWith('poolLight'));
    for (const l of this.lamps) {
      if (!(l.intensity > 0)) continue;
      const d2 = (l.position.x - x) ** 2 + (l.position.y - y - 0.3) ** 2 + (l.position.z - z) ** 2;
      const cut = l.distance > 0 ? Math.max(0, 1 - (d2 / (l.distance * l.distance)) ** 2) : 1;
      if (cut <= 0) continue;
      const k = ((l.intensity * ROUND) / Math.PI) * ((cut * cut) / Math.max(0.3, d2));
      out.r += l.color.r * k;
      out.g += l.color.g * k;
      out.b += l.color.b * k;
    }
  }
}
