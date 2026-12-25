/**
 * Where the fight camera should stand. Streets are narrow and foes stand close: from straight behind him the
 * player hides the man he is fighting, and with a wall at his back the camera ends up in his hair. Out of a few
 * angles beside the line to the foe and a few heights, this picks the one from which player and foe are both seen;
 * in the open that is the ordinary view a little to one side; against a wall it is one from the open side, over the
 * shoulder on that side, and only where there is no open side one that looks down over the player.
 * Pure: the walls are asked for through `ShotRays` (FightCamera.ts does the raycasts).
 *
 * Angles: `off` turns the view off the line to the foe (rad, + = to the left, which puts the foe to the right of the
 * player); `up` is the camera's height as an angle above the player's shoulder.
 */

export const SHOT = {
  /** Height in the open (rad above the shoulder): over the player's helmet the foe shows from the chest up. */
  up: 0.3,
  /** On an upright phone there is no room beside the player: the foe stands above him in the picture. */
  upPortrait: 0.62,
  /** Heights worth trying above that: a little; and, boxed in on every side, steeply. */
  ups: [0.45, 0.6, 0.8, 1.05],
  /** Angles off the line worth trying, either side. */
  offs: [0.12, 0.3, 0.55, 0.8, 1.05],
  /** Closer than this behind the player the picture is his back (m). */
  near: 1.7,
  /** The foe is kept this far inside the picture's sides (1 = the edge). */
  edge: 0.72,
  /** Half the width of a person, for who stands in front of whom (m). */
  girth: 0.25,
  /** What a turn (per rad), height (per rad above the ordinary one) and a change of height (per rad) cost. */
  perTurn: 0.2,
  perUp: 0.5,
  perClimb: 0.1,
  /** A new angle must be this much better than the one held. */
  gain: 0.18,
} as const;

export interface P3 {
  x: number;
  y: number;
  z: number;
}

export interface ShotScene {
  /** Feet of the player and of the foe. */
  player: P3;
  foe: P3;
  /** How far the shoulder pivot stands out to the right (m; negative = left) and its height over the feet. */
  side: number;
  pivot: number;
  /** Metres behind the pivot the camera would like to stand. */
  dist: number;
  /** Half the picture's height and width (rad). */
  halfV: number;
  halfH: number;
  /** The ordinary height for this screen. */
  up: number;
}

export interface ShotRays {
  /** How far out to that side (1 = right, -1 = left) the pivot can stand at this yaw and height (m, signed like `side`). */
  shoulder(yaw: number, up: number, side: 1 | -1): number;
  /** Metres free from `from` along the unit direction, no more than `max`. */
  free(from: P3, dir: P3, max: number): number;
  /** Nothing solid between two points. */
  clear(a: P3, b: P3): boolean;
}

/** A view held: its angle, its height, the shoulder it looks over. */
export interface Held {
  off: number;
  up: number;
  side: 1 | -1;
}

export interface Shot extends Held {
  score: number;
  /** Shares of the foe and of the player that can be seen (0..1). */
  foe: number;
  me: number;
  dist: number;
}

/** Heading of the view that looks from the player to the foe (a camera yaw). */
export const lineTo = (p: P3, f: P3) => Math.atan2(-(f.x - p.x), -(f.z - p.z));

/** Points that make a person readable: head, both shoulders, belt (side in girths, height). */
const MARKS = [[0, 1.62], [-0.7, 1.3], [0.7, 1.3], [0, 0.95]] as const;

/** Share of the foe that the player's own body does not hide from the camera. */
export function pastPlayer(cam: P3, player: P3, foe: P3): number {
  const dx = foe.x - cam.x;
  const dz = foe.z - cam.z;
  const l = Math.hypot(dx, dz) || 1;
  let n = 0;
  for (const [s, h] of MARKS) {
    const x = foe.x - (dz / l) * s * SHOT.girth;
    const z = foe.z + (dx / l) * s * SHOT.girth;
    const vx = x - cam.x;
    const vz = z - cam.z;
    const t = ((player.x - cam.x) * vx + (player.z - cam.z) * vz) / (vx * vx + vz * vz || 1);
    if (t > 0 && t < 1) {
      const y = cam.y + (foe.y + h - cam.y) * t;
      if (y < player.y + 1.78 && y > player.y && Math.hypot(cam.x + vx * t - player.x, cam.z + vz * t - player.z) < SHOT.girth) continue;
    }
    n++;
  }
  return n / MARKS.length;
}

/** The angle below level at which the view holds the player's shoulders and the foe's head and chest at once. */
export function viewDown(cam: P3, player: P3, foe: P3, halfV: number): number {
  const dp = Math.max(0.25, Math.hypot(player.x - cam.x, player.z - cam.z));
  const df = Math.max(0.25, Math.hypot(foe.x - cam.x, foe.z - cam.z));
  const me = Math.atan2(cam.y - player.y - 1.15, dp);
  const him = Math.atan2(cam.y - foe.y - 1.5, df);
  // The foe's head stays inside the upper edge whatever becomes of the player's feet.
  return Math.min(me * 0.55 + him * 0.45, him + halfV * 0.76);
}

const cam: P3 = { x: 0, y: 0, z: 0 };
const dir: P3 = { x: 0, y: 0, z: 0 };
const from: P3 = { x: 0, y: 0, z: 0 };
const at: P3 = { x: 0, y: 0, z: 0 };

/** What the camera would see from `off`, `up`. */
export function lookFrom(s: ShotScene, rays: ShotRays, off: number, up: number, side: 1 | -1 = s.side < 0 ? -1 : 1): Omit<Shot, 'score'> {
  const yaw = lineTo(s.player, s.foe) + off;
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  const by = rays.shoulder(yaw, up, side);
  from.x = s.player.x + cos * by;
  from.y = s.player.y + s.pivot;
  from.z = s.player.z - sin * by;
  const flat = Math.cos(up);
  dir.x = sin * flat;
  dir.y = Math.sin(up);
  dir.z = cos * flat;
  const dist = Math.max(0.1, rays.free(from, dir, s.dist));
  cam.x = from.x + dir.x * dist;
  cam.y = from.y + dir.y * dist;
  cam.z = from.z + dir.z * dist;
  // Inside the picture?
  const shown = (p: P3, h: number, down: number, edge = 0.88) => {
    const x = p.x - cam.x;
    const z = p.z - cam.z;
    const ahead = -(x * sin + z * cos);
    const under = cam.y - p.y - h;
    const depth = ahead * Math.cos(down) + under * Math.sin(down);
    if (depth < 0.1) return false;
    const across = (x * cos - z * sin) / depth / Math.tan(s.halfH);
    const above = (ahead * Math.sin(down) - under * Math.cos(down)) / depth / Math.tan(s.halfV);
    return Math.abs(across) < edge && Math.abs(above) < 0.92;
  };
  const down = viewDown(cam, s.player, s.foe, s.halfV);
  let foe = shown(s.foe, 1.4, down, SHOT.edge) ? pastPlayer(cam, s.player, s.foe) : 0;
  if (foe > 0) {
    // Both his shoulders: a man half behind the corner of a wall is half seen.
    const half = SHOT.girth * 0.8;
    let hid = 0;
    for (const k of [-half, half]) {
      at.x = s.foe.x + cos * k;
      at.y = s.foe.y + 1.4;
      at.z = s.foe.z - sin * k;
      if (!rays.clear(cam, at)) hid++;
    }
    foe *= 1 - hid * 0.4;
  }
  let me = shown(s.player, 1.2, down) ? 1 : 0.3;
  at.x = s.player.x;
  at.y = s.player.y + 0.8;
  at.z = s.player.z;
  if (!rays.clear(cam, at)) me *= 0.3;
  if (dist < SHOT.near) me *= 0.1 + 0.9 * Math.max(0, (dist - 0.5) / (SHOT.near - 0.5));
  return { off, up, side, foe, me, dist };
}

/**
 * The shot to take. `now`: the angle the view has (or wants, when locked); `held`: the shot taken last time, null
 * while the ordinary one did. Null = the ordinary one will do.
 */
export function chooseShot(s: ShotScene, rays: ShotRays, now: number, held: Held | null): Shot | null {
  const cost = (off: number, up: number) =>
    Math.abs(off - (held?.off ?? now)) * SHOT.perTurn + Math.max(0, up - s.up) * SHOT.perUp + Math.abs(up - (held?.up ?? s.up)) * SHOT.perClimb;
  const own = s.side < 0 ? -1 : 1;
  const rate = (off: number, up: number, side: 1 | -1 = own): Shot => {
    const l = lookFrom(s, rays, off, up, side);
    return { ...l, score: l.foe + l.me - cost(off, up) };
  };
  const plain = rate(now, s.up);
  // Back from a held shot only when the ordinary one is really clear, so that the view doesn't go to and fro.
  if (plain.foe >= 0.75 && plain.me >= (held ? 1 : 0.9) && (!held || plain.dist > SHOT.near * 1.35)) return null;
  let best = plain;
  let bar = plain.score + SHOT.gain;
  if (held) {
    const h = rate(held.off, held.up, held.side);
    if (h.foe >= 0.75 && h.me >= 0.9) return h;
    if (h.score + SHOT.gain > bar) {
      best = h;
      bar = h.score + SHOT.gain;
    }
  }
  for (const up of [s.up, ...SHOT.ups]) {
    if (up < s.up) continue;
    for (const o of [now, ...SHOT.offs, ...SHOT.offs.map((v) => -v)]) {
      const off = o === now ? now : o * own;
      if (2 - cost(off, up) <= bar) continue;
      // Round to one side, over the shoulder on that side: the foe stands beside the player, not behind him.
      const r = rate(off, up, o === now ? own : off < 0 ? -1 : 1);
      if (r.score > bar) {
        best = r;
        bar = r.score;
      }
    }
  }
  return best === plain ? null : best;
}
