/**
 * Leading a named NPC along a list of points (the tail and the chase share it). It goes through
 * the population's `direct`, so the person walks the nav grid, steers round the crowd and is given
 * back to their own day by `stop`. While led they are `staged`: the combat module leaves them alone.
 */
import type { IdleLoop } from '../../actors/Actor';
import type { Game } from '../../core/Game';
import type { Npc } from '../../npc/Npc';

export interface Point {
  x: number;
  z: number;
}

interface PopulationView {
  get?(id: string): Npc | undefined;
  direct?(npc: Npc, x: number, z: number, speed: number, arrive?: number): boolean;
  undirect?(npc: Npc): void;
  nav?: { snap?(x: number, z: number, r?: number): Point };
  grid?: { ready(x: number, z: number): boolean; walkable(x: number, z: number): boolean; lineClear(ax: number, az: number, bx: number, bz: number): boolean } | null;
}

export const populationOf = (game: Game) => game.population as unknown as PopulationView | undefined;

/** The person, when they are in the world, alive and not busy talking or fighting. */
export function body(game: Game, npcId: string): Npc | null {
  const n = populationOf(game)?.get?.(npcId);
  return n && !n.dead && n.position ? n : null;
}

/** The nearest walkable point to `p` (the point itself without a nav grid). */
export function walkable(game: Game, p: Point, r = 4): Point {
  return populationOf(game)?.nav?.snap?.(p.x, p.z, r) ?? p;
}

/**
 * Room for `n` people round `from`, all in the same open space as it (never beyond a wall of a narrow place): in a
 * clear line from it, 2 to 5 m off, apart from each other and from the player, the far side from the player first.
 * Fewer than `n` when there is no room; null without a built nav grid.
 */
export function roomRound(game: Game, from: Point, n: number): Point[] | null {
  const grid = populationOf(game)?.grid;
  if (!grid?.ready(from.x, from.z)) return null;
  const p = game.player?.position;
  const all: (Point & { score: number })[] = [];
  for (const r of [2.2, 3.2, 4.2, 5]) {
    for (let k = 0; k < 24; k++) {
      const a = (k / 24) * Math.PI * 2;
      const at = { x: from.x + Math.sin(a) * r, z: from.z + Math.cos(a) * r };
      const off = p ? Math.hypot(at.x - p.x, at.z - p.z) : 9;
      if (off < 1.6 || !grid.walkable(at.x, at.z) || !grid.lineClear(from.x, from.z, at.x, at.z)) continue;
      all.push({ ...at, score: Math.min(off, 4) - r * 0.6 });
    }
  }
  all.sort((a, b) => b.score - a.score);
  const out: Point[] = [];
  for (const c of all) {
    if (out.length >= n) break;
    if (out.every((o) => Math.hypot(o.x - c.x, o.z - c.z) > 1.4)) out.push({ x: c.x, z: c.z });
  }
  return out;
}

export class Walker {
  private going: Point | null = null;
  /** Times they have been sent to the same point. */
  private tries = 0;

  constructor(
    private readonly game: Game,
    readonly npcId: string,
  ) {}

  get npc(): Npc | null {
    return body(this.game, this.npcId);
  }

  /** Send them to a point; call again with another speed to change pace. False when they can't be led now. */
  go(to: Point, speed: number, arrive = 1.2): boolean {
    const n = this.npc;
    if (!n) return false;
    const p = walkable(this.game, to);
    if (!populationOf(this.game)?.direct?.(n, p.x, p.z, speed, arrive)) return false;
    (n as Npc & { staged?: boolean }).staged = true;
    this.tries = this.going && Math.hypot(this.going.x - p.x, this.going.z - p.z) < 0.5 ? this.tries + 1 : 0;
    this.going = p;
    return true;
  }

  /** Change pace on the way. */
  pace(speed: number) {
    const m = this.npc?.mover;
    if (m) m.speed = speed;
  }

  /**
   * At the point they were sent to? Stopped a few steps short counts (somebody stands on it); stopped
   * far off counts only once they have been sent there again and again (the way there is shut).
   */
  get there(): boolean {
    const n = this.npc;
    if (!n || !this.going) return false;
    const d = Math.hypot(n.position.x - this.going.x, n.position.z - this.going.z);
    if (d < 1.6) return true;
    const stopped = !!n.brain?.arrived || n.mover?.active === false;
    return stopped && (d < 6 || this.tries >= 4);
  }

  stand(loop: IdleLoop | null, face: number | null = null) {
    this.npc?.brain?.scriptStand(loop, face);
  }

  /** Give them back to their own day. */
  stop() {
    const n = this.npc;
    if (!n) return;
    (n as Npc & { staged?: boolean }).staged = false;
    populationOf(this.game)?.undirect?.(n);
  }
}
