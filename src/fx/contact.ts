/** Where a blow lands and what it lands on (pure; ActionFx draws it). */

export type Impact = 'flesh' | 'cloth' | 'chips' | 'sparks';

export interface ImpactCase {
  /** Stopped by a guard or a parry. */
  stopped: boolean;
  /** The one struck holds a shield (it stops the blow; a parry with a shield too). */
  shield: boolean;
  /** Both weapons are steel. */
  steelAttack: boolean;
  steelGuard: boolean;
  /** Bare hands. */
  fists?: boolean;
  /** The weapon cuts (a club or a fist raises dust from the clothes first). */
  blunt: boolean;
  /** Settings → Gameplay → Gore. */
  gore: 'off' | 'normal' | 'ultra';
}

/** The answers a blow gets, the strongest first: a shield's face gives chips and dust, its rim (steel on it) a few sparks. */
export function impactsFor(c: ImpactCase): Impact[] {
  if (c.stopped) {
    // A fist on a guard, or on a shield, breaks nothing.
    if (c.fists) return ['cloth'];
    if (c.shield) return c.steelAttack ? ['chips', 'sparks'] : ['chips'];
    return c.steelAttack && c.steelGuard ? ['sparks'] : ['chips'];
  }
  if (c.gore === 'off') return ['cloth'];
  return c.blunt ? ['cloth', 'flesh'] : ['flesh'];
}

export interface Blade {
  gx: number;
  gy: number;
  gz: number;
  tx: number;
  ty: number;
  tz: number;
}

export interface Trunk {
  x: number;
  y: number;
  z: number;
  radius: number;
  height: number;
}

/** A blade further than this from the body's surface is not touching it, whatever the rules say: fall back. */
const REACH = 0.55;

/**
 * The point on a standing body where a blade meets it: the blade's nearest point to the trunk's axis, brought to the
 * body's surface on that side. Without a blade (fists, arrows), or with one that is nowhere near, the chest on the
 * striker's side (`fromX`, `fromZ`). Writes and returns `out`.
 */
export function contactPoint(b: Blade | null, t: Trunk, fromX: number, fromZ: number, out: { x: number; y: number; z: number }) {
  let dx = fromX - t.x;
  let dz = fromZ - t.z;
  let l = Math.hypot(dx, dz) || 1;
  dx /= l;
  dz /= l;
  const r = t.radius * 0.8;
  const lo = t.y + t.height * 0.42;
  const hi = t.y + t.height * 0.9;
  let y = t.y + t.height * 0.7;
  if (b) {
    let best = Infinity;
    let bx = 0;
    let by = 0;
    let bz = 0;
    for (let i = 0; i <= 16; i++) {
      const k = i / 16;
      const x = b.gx + (b.tx - b.gx) * k;
      const yy = b.gy + (b.ty - b.gy) * k;
      const z = b.gz + (b.tz - b.gz) * k;
      const d = Math.hypot(x - t.x, z - t.z) + Math.max(0, lo - yy, yy - hi);
      if (d < best) {
        best = d;
        bx = x;
        by = yy;
        bz = z;
      }
    }
    if (best < t.radius + REACH) {
      y = Math.min(hi, Math.max(lo, by));
      const ex = bx - t.x;
      const ez = bz - t.z;
      l = Math.hypot(ex, ez);
      if (l > 0.05) {
        // Halfway round to the striker's side: a cut that ends past the body opened it on the way.
        const mx = ex / l + dx * 0.7;
        const mz = ez / l + dz * 0.7;
        const m = Math.hypot(mx, mz);
        if (m > 0.2) {
          dx = mx / m;
          dz = mz / m;
        }
      }
    }
  }
  out.x = t.x + dx * r;
  out.y = y;
  out.z = t.z + dz * r;
  return out;
}

/** Nearest point of a blade to a point (a shield's boss), kept within `max` m of it. */
export function nearestOnBlade(b: Blade, x: number, y: number, z: number, max: number, out: { x: number; y: number; z: number }) {
  const ux = b.tx - b.gx;
  const uy = b.ty - b.gy;
  const uz = b.tz - b.gz;
  const k = Math.min(1, Math.max(0, ((x - b.gx) * ux + (y - b.gy) * uy + (z - b.gz) * uz) / (ux * ux + uy * uy + uz * uz || 1)));
  const px = b.gx + ux * k - x;
  const py = b.gy + uy * k - y;
  const pz = b.gz + uz * k - z;
  const s = Math.min(1, max / (Math.hypot(px, py, pz) || 1));
  out.x = x + px * s;
  out.y = y + py * s;
  out.z = z + pz * s;
  return out;
}
