/**
 * Somebody runs away and the player goes after him (docs/design/quests-2026-12.md §4 C).
 *
 * He runs a route, at a pace that may change as he goes (a man with a sack of lead starts slower
 * than a walk). He is caught by coming close (`grab`), by a swing that would land, or by a prompt
 * ("Take hold of the sack"), and has got away when he is far off and out of sight, or at the end of
 * his way. Things can happen at set times (`beats`): he shouts, he drops something.
 */
import * as THREE from 'three';
import type { Game } from '../../core/Game';
import { stageTicker, type Ticked } from '../../content/sequence';
import type { Npc } from '../../npc/Npc';
import { Walker, type Point } from './walker';

export interface ChaseSpec {
  npcId: string;
  route: readonly Point[];
  /** Metres a second, `t` seconds after he began. */
  pace: (t: number) => number;
  /** Near enough to grab him (m). Leave out to need `prompt` or a swing. */
  grab?: number;
  /** A prompt on him that catches him. */
  prompt?: { verb: string; label: string };
  /** Seconds before he can be caught at all. */
  start?: number;
  /** Away: farther than this (m) for three seconds. Default 42. */
  escape?: number;
  beats?: readonly { at: number; run: (npc: Npc) => void }[];
  /** He is making for point `i` of the route now. */
  onLeg?: (i: number, npc: Npc) => void;
  onCaught: (npc: Npc) => void;
  onAway: () => void;
  /** He got to the end of his way (he had a reason to go there). Without it he turns back. */
  onEnd?: () => void;
}

const SWING = 2.4;

export class Chase implements Ticked {
  private t = 0;
  private i = 0;
  private beat = 0;
  private far = 0;
  private gone = 0;
  private stuck = 0;
  private idle = 0;
  private held = 0;
  private walker: Walker;
  private off: (() => void)[] = [];
  active = true;

  /** Seconds left of being pulled round. */
  private pulled = 0;

  constructor(
    private readonly game: Game,
    private readonly spec: ChaseSpec,
  ) {
    this.walker = new Walker(game, spec.npcId);
    this.off.push(stageTicker(game).add(this));
    const at = new THREE.Vector3();
    if (spec.prompt && game.interactions?.add) {
      this.off.push(
        game.interactions.add({
          id: `chase:${spec.npcId}`,
          reach: 2.6,
          position: () => {
            const n = this.walker.npc;
            return n ? at.set(n.position.x, n.position.y + 1.1, n.position.z) : at.set(0, -9999, 0);
          },
          verb: () => spec.prompt!.verb,
          label: () => spec.prompt!.label,
          enabled: () => this.active && this.pulled <= 0 && this.t >= (spec.start ?? 0),
          interact: () => this.caught(),
        }) as () => void,
      );
    }
    // He is out of the combat module's reach while led, so this is how a blow lands.
    this.off.push(
      game.events.on('combat:swing', (e) => {
        const p = game.player;
        const n = this.walker.npc;
        if (!p || !n || e.attackerId !== p.id || this.t < (spec.start ?? 0)) return;
        const dx = n.position.x - p.position.x;
        const dz = n.position.z - p.position.z;
        if (Math.hypot(dx, dz) <= SWING + (e.reach ?? 0) && Math.cos(Math.atan2(dx, dz) - p.heading) > 0.5) this.caught();
      }),
    );
    // His own Talk prompt would sit on top of the chase.
    const n = this.walker.npc;
    if (n?.interactable) {
      const was = n.interactable.enabled;
      n.interactable.enabled = () => false;
      this.off.push(() => {
        n.interactable.enabled = was;
      });
    }
    this.go();
  }

  stop(keep = false) {
    if (!this.active) return;
    this.active = false;
    for (const f of this.off) f();
    this.off = [];
    if (!keep) this.walker.stop();
  }

  /** He stops where he is for `s` seconds (a mule, a fright), facing `face`; then he runs on. */
  hold(s: number, face: number | null = null) {
    if (!this.active) return;
    this.held = Math.max(this.held, s);
    this.walker.stand('stand', face);
  }

  /** How far off he is (m). */
  get distance(): number {
    const n = this.walker.npc;
    const p = this.game.player?.position;
    return n && p ? Math.hypot(n.position.x - p.x, n.position.z - p.z) : Infinity;
  }

  private caught() {
    const n = this.walker.npc;
    if (!this.active || !n || this.pulled > 0) return;
    const p = this.game.player?.position;
    this.walker.stand('stand', p ? Math.atan2(p.x - n.position.x, p.z - n.position.z) : null);
    // Pulled round: he has turned to face the player before anybody speaks.
    this.pulled = 0.5;
  }

  private away() {
    if (!this.active || this.pulled > 0) return;
    this.stop();
    this.spec.onAway();
  }

  private go() {
    this.walker.go(this.spec.route[this.i], this.spec.pace(this.t), 1.4);
  }

  update(dt: number) {
    if (!this.active || this.game.paused) return;
    const n = this.walker.npc;
    const p = this.game.player?.position;
    if (!n || !p) {
      this.gone += dt;
      if (this.gone > 6) this.away();
      return;
    }
    if (this.pulled > 0) {
      if ((this.pulled -= dt) > 0) return;
      this.stop(true);
      this.spec.onCaught(n);
      return;
    }
    this.t += dt;
    const beats = this.spec.beats ?? [];
    while (this.beat < beats.length && beats[this.beat].at <= this.t) {
      beats[this.beat++].run(n);
      if (!this.active) return;
    }
    const d = Math.hypot(n.position.x - p.x, n.position.z - p.z);
    if (this.spec.grab && this.t >= (this.spec.start ?? 0) && d <= this.spec.grab) return this.caught();
    this.far = d > (this.spec.escape ?? 42) ? this.far + dt : 0;
    if (this.far > 3) return this.away();
    if (this.held > 0) {
      if ((this.held -= dt) > 0) return;
      this.go();
    }
    this.walker.pace(this.spec.pace(this.t));
    if (this.walker.there) {
      if (this.i < this.spec.route.length - 1) {
        this.i++;
        this.go();
        this.stuck = 0;
        this.spec.onLeg?.(this.i, n);
      } else if (this.spec.onEnd) {
        this.stop(true);
        this.spec.onEnd();
      } else if (d > 14) this.away();
      else if ((this.stuck += dt) > 1.2) {
        // At the end of his way with the player on his heels: back the way he came.
        this.stuck = 0;
        this.i = Math.max(0, this.spec.route.length - 2);
        this.go();
      }
    } else if (n.mover?.active === false && (this.idle += dt) > 0.4) {
      // Stopped short by somebody in the way: on he goes.
      this.idle = 0;
      this.go();
    }
  }
}
