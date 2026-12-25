/** Plaster dust, or a splash: a puff that swells and thins out over a few seconds. One draw call while it lasts, then nothing. */
import * as THREE from 'three';
import { stageTicker } from '../../content/sequence';
import type { Game } from '../../core/Game';

let soft: THREE.Texture | null = null;
function softDot(): THREE.Texture | null {
  if (soft || typeof document === 'undefined') return soft;
  const cv = document.createElement('canvas');
  cv.width = cv.height = 64;
  const x = cv.getContext('2d');
  if (!x) return null;
  const g = x.createRadialGradient(32, 32, 2, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,.8)');
  g.addColorStop(0.5, 'rgba(255,255,255,.32)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 64);
  return (soft = new THREE.CanvasTexture(cv));
}

export interface PuffSpec {
  at: { x: number; y: number; z: number };
  /** The way it is blown (m/s, world). */
  push?: { x: number; y: number; z: number };
  /** How many clots, how wide each (m) at the end, how far they scatter (m), and how long they last (s). */
  n?: number;
  size?: number;
  spread?: number;
  life?: number;
  color?: number;
}

export function puff(game: Game, spec: PuffSpec) {
  const map = game.scene ? softDot() : null;
  if (!map) return;
  const { n = 10, size = 1.1, spread = 0.4, life = 2.2 } = spec;
  const push = spec.push ?? { x: 0, y: -0.4, z: 0 };
  const r = () => Math.random() * 2 - 1;
  const pos = new Float32Array(n * 3);
  const vel = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const k = 0.4 + Math.random() * 0.9;
    pos.set([r() * spread, r() * spread * 0.5, r() * spread], i * 3);
    vel.set([push.x * k + r() * 0.25, push.y * k + r() * 0.2, push.z * k + r() * 0.25], i * 3);
  }
  const geo = new THREE.BufferGeometry();
  const at = new THREE.BufferAttribute(pos, 3);
  geo.setAttribute('position', at);
  // By night the dust is as dark as the street.
  const h = game.time?.hour ?? 12;
  const day = Math.max(0.16, Math.min(1, Math.min(h - 5, 19.8 - h) / 1.4));
  const mat = new THREE.PointsMaterial({ map, color: new THREE.Color(spec.color ?? 0xbfae94).multiplyScalar(day), size: size * 0.4, transparent: true, opacity: 0.55, depthWrite: false, sizeAttenuation: true });
  const cloud = new THREE.Points(geo, mat);
  cloud.position.set(spec.at.x, spec.at.y, spec.at.z);
  cloud.frustumCulled = false;
  game.scene.add(cloud);
  let t = 0;
  const off = stageTicker(game).add({
    update(dt) {
      t += dt;
      const k = t / life;
      if (k >= 1) {
        off();
        cloud.removeFromParent();
        geo.dispose();
        mat.dispose();
        return;
      }
      const drag = Math.exp(-1.6 * dt);
      for (let i = 0; i < n * 3; i++) {
        vel[i] *= drag;
        pos[i] += vel[i] * dt;
      }
      at.needsUpdate = true;
      mat.size = size * (0.4 + 0.6 * Math.sqrt(k));
      mat.opacity = 0.55 * (1 - k) * Math.min(1, t * 8);
    },
  });
}
