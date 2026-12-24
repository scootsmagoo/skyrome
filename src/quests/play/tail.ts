/**
 * Following somebody through the streets without being seen (docs/design/quests-2026-12.md §4 B).
 *
 * The person walks a route, point by point. At some points he stops, and at some of those he turns
 * round and looks back the way he came. Who sees whom is `stealth.ts`; this file moves him and says
 * how it ended:
 *   onNoticed   he has seen the player (once; the quest decides what he does)
 *   onLost      the player has been out of sight of him and far off for a while
 *   onArrived   he is at the end of his way and the player was not far behind
 * If he wonders (35), he stops where he is and looks round: that is the player's warning.
 *
 * To save one in the middle, keep `leg` (onLeg) and start again `from` it.
 */
import type { IdleLoop } from '../../actors/Actor';
import type { Game } from '../../core/Game';
import { stageTicker, type Ticked } from '../../content/sequence';
import { stealthOf } from './stealth';
import { Walker, type Point } from './walker';

export interface TailLeg extends Point {
  /** Stop here for this long (s). */
  wait?: number;
  loop?: IdleLoop;
  /** He looks back the way he came. */
  look?: boolean;
  /** Called when he gets here. */
  then?: () => void;
}

export interface TailSpec {
  npcId: string;
  legs: readonly TailLeg[];
  /** The leg to start with (a loaded game). */
  from?: number;
  speed?: number;
  /** Farther than this (m) for `loseAfter` seconds without a sight of him, and he is lost. */
  loseAt?: number;
  loseAfter?: number;
  /** The player must be this near at the end to have seen where he went (m). */
  witness?: number;
  scale?: number;
  /**
   * How much of that he minds somebody who isn't going his way (default 0.08): people come the
   * other way in a street all day. When he stands and looks round, or the player runs, it is all of it.
   */
  passing?: number;
  onLeg?: (i: number) => void;
  /** He stops and looks round because something bothers him. */
  onWonders?: () => void;
  onNoticed: () => void;
  onLost: () => void;
  onArrived: () => void;
}

const WONDER_S = 2.4;

export class Tail implements Ticked {
  private leg: number;
  private wait = -1;
  private wonder = 0;
  private far = 0;
  private idle = 0;
  private walker: Walker;
  private off: (() => void)[] = [];
  private from: Point | null = null;
  active = true;

  constructor(
    private readonly game: Game,
    private readonly spec: TailSpec,
  ) {
    this.leg = Math.max(0, Math.min(spec.legs.length - 1, spec.from ?? 0));
    this.walker = new Walker(game, spec.npcId);
    this.off.push(
      stealthOf(game).watch({
        npcId: spec.npcId,
        street: true,
        scale: () => (spec.scale ?? 1) * (this.passing() ? (spec.passing ?? 0.08) : 1),
        onSuspicious: () => {
          if (this.wait >= 0) return;
          this.wonder = WONDER_S;
          const n = this.walker.npc;
          const p = game.player?.position;
          if (n && p) this.walker.stand('stand', Math.atan2(p.x - n.position.x, p.z - n.position.z));
          spec.onWonders?.();
        },
        onNoticed: () => this.end(spec.onNoticed),
      }),
    );
    this.off.push(stageTicker(game).add(this));
    this.go();
  }

  /** He is walking, and the player isn't going his way (standing, or coming the other way), nor running. */
  private passing(): boolean {
    const n = this.walker.npc;
    const p = this.game.player;
    if (!n || !p || this.wonder > 0 || this.wait >= 0 || p.sprinting) return false;
    return Math.sin(n.heading) * (p.velocity?.x ?? 0) + Math.cos(n.heading) * (p.velocity?.z ?? 0) < 0.4;
  }

  /** Stop following (nothing is called). He is given back to his own day unless `keep`. */
  stop(keep = false) {
    if (!this.active) return;
    this.active = false;
    for (const f of this.off) f();
    this.off = [];
    if (!keep) this.walker.stop();
  }

  private end(fn: () => void) {
    if (!this.active) return;
    this.stop(true);
    fn();
  }

  private go() {
    const n = this.walker.npc;
    if (n) this.from = { x: n.position.x, z: n.position.z };
    if (this.walker.go(this.spec.legs[this.leg], this.spec.speed ?? 1.9)) this.idle = 0;
  }

  update(dt: number) {
    if (!this.active || this.game.paused) return;
    const n = this.walker.npc;
    const p = this.game.player?.position;
    // Not in the world (the far side of the city, a load still under way): wait a little, then he is lost.
    if (!n || !p) {
      this.idle += dt;
      if (this.idle > 12) this.end(this.spec.onLost);
      return;
    }
    const seen = stealthOf(this.game).seen(this.spec.npcId);
    const d = Math.hypot(n.position.x - p.x, n.position.z - p.z);
    const loseAt = this.spec.loseAt ?? 32;
    this.far = d > loseAt * 1.8 || (d > loseAt && !seen?.sight) ? this.far + dt : 0;
    if (this.far > (this.spec.loseAfter ?? 9)) return this.end(this.spec.onLost);

    if (this.wonder > 0) {
      this.wonder -= dt;
      if (this.wonder <= 0) this.go();
      return;
    }
    const leg = this.spec.legs[this.leg];
    if (this.wait >= 0) {
      this.wait -= dt;
      if (this.wait < 0) this.next();
      return;
    }
    if (!n.mover?.active && !this.walker.there) {
      // Talked to, shoved or stood still: on he goes.
      this.idle += dt;
      if (this.idle > 1) this.go();
      return;
    }
    if (!this.walker.there) return;
    leg.then?.();
    if (!this.active) return;
    if (leg.wait) {
      this.wait = leg.wait;
      const back = leg.look && this.from ? Math.atan2(this.from.x - n.position.x, this.from.z - n.position.z) : null;
      this.walker.stand(leg.loop ?? 'stand', back);
      return;
    }
    this.next();
  }

  private next() {
    this.wait = -1;
    if (this.leg >= this.spec.legs.length - 1) {
      const n = this.walker.npc;
      const p = this.game.player?.position;
      const near = !!n && !!p && Math.hypot(n.position.x - p.x, n.position.z - p.z) <= (this.spec.witness ?? 34);
      this.end(near ? this.spec.onArrived : this.spec.onLost);
      return;
    }
    this.leg++;
    this.spec.onLeg?.(this.leg);
    this.go();
  }
}
