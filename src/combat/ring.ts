/**
 * The ring of people who stop to watch a fight in the street. The NPC module keeps them at their
 * distance (brain.ts `alarm`, `isWatching`); this gives each of them a side, lets them shout for it
 * when a blow lands, and once in a fight has somebody throw what they were carrying at the other
 * man. It is their shopping, so afterwards they have to go and get it.
 */
import * as THREE from 'three';
import type { Game } from '../core/Game';
import type { BarkKind } from '../npc/barks';
import type { LooseLoad, LooseLoads } from '../npc/loads';
import type { Npc } from '../npc/Npc';
import type { Combatant } from './Combatant';
import type { CombatCore } from './CombatCore';

export const RING = {
  /** Watchers this near the fight shout (m). */
  hear: 15,
  /** Seconds between two shouts. */
  shoutEvery: 3.2,
  /** Somebody throws something this long into a fight at the earliest, at the most this often. */
  throwAfter: 5,
  throwEvery: 25,
  throwChance: 0.35,
  /** Time in the air (s), how close it has to pass (m) and how long whoever it hits is put off (s). */
  flight: 0.7,
  hitAt: 0.55,
  stagger: 0.45,
  /** Too near to throw, and too far. */
  nearest: 4.5,
  furthest: 13,
};

/** The velocity that carries something from a to b in `t` seconds under gravity. */
export function lob(a: THREE.Vector3Like, b: THREE.Vector3Like, t: number, g = 9.81): { x: number; y: number; z: number } {
  return { x: (b.x - a.x) / t, y: (b.y - a.y) / t + 0.5 * g * t, z: (b.z - a.z) / t };
}

/** What a watcher shouts when a blow lands: for their own man's blow, or at him for taking one. */
export function shoutFor(side: 'player' | 'foe', struck: 'player' | 'foe'): BarkKind {
  return side === struck ? 'jeer' : 'cheer';
}

interface People {
  near(p: THREE.Vector3Like, r: number, filter?: (n: Npc) => boolean): Npc[];
  bark(n: Npc, kind: BarkKind, urgent?: boolean): boolean;
  loads: LooseLoads;
}

export class StreetRing {
  private sides = new WeakMap<Npc, 'player' | 'foe'>();
  private nextShout = 0;
  private nextThrow = Infinity;
  private flying: { load: LooseLoad; at: Combatant; by: Npc; until: number } | null = null;
  private readonly chest = new THREE.Vector3();

  constructor(
    private readonly game: Game,
    private readonly core: CombatCore,
    private readonly rng: () => number,
  ) {
    const ev = game.events;
    ev.on('combat:started', () => (this.nextThrow = game.elapsed + RING.throwAfter));
    ev.on('combat:hit', (e) => {
      if (e.blocked || e.parried) return;
      const [a, b] = [this.core.get(e.attackerId), this.core.get(e.targetId)];
      if (a && b && (a.isPlayer || b.isPlayer)) this.blow(b);
    });
    ev.on('actor:yielded', (e) => this.over(this.core.get(e.actorId)));
    ev.on('actor:killed', (e) => this.over(this.core.get(e.victimId)));
  }

  private get people(): People | null {
    return (this.game as unknown as { population?: People }).population ?? null;
  }

  private watchers(c: Combatant): Npc[] {
    if (this.core.bout) return [];
    return this.people?.near(c.position, RING.hear, (n) => !!n.brain?.isWatching() && Math.abs(n.position.y - c.position.y) < 3) ?? [];
  }

  /** Which of the two they are for (made up on the spot, and kept). */
  side(n: Npc): 'player' | 'foe' {
    let s = this.sides.get(n);
    if (!s) this.sides.set(n, (s = this.rng() < 0.55 ? 'player' : 'foe'));
    return s;
  }

  private blow(struck: Combatant) {
    const now = this.game.elapsed;
    if (now < this.nextShout && now < this.nextThrow) return;
    const ring = this.watchers(struck);
    if (!ring.length) return;
    if (now >= this.nextThrow && this.rng() < RING.throwChance && this.throwSomething(ring)) return;
    if (now < this.nextShout) return;
    const n = ring[Math.floor(this.rng() * ring.length)];
    if (this.people!.bark(n, shoutFor(this.side(n), struck.isPlayer ? 'player' : 'foe'), true)) this.nextShout = now + RING.shoutEvery;
  }

  /** One of the two is down: somebody has something to say about it. */
  private over(c: Combatant | undefined) {
    const p = this.core.player;
    if (!c || c.isPlayer || !p || Math.hypot(c.position.x - p.position.x, c.position.z - p.position.z) > 12) return;
    if (this.core.list.some((o) => o !== c && o.active && o.target === p)) return;
    const n = this.watchers(c)[0];
    if (n) this.people!.bark(n, 'floored', true);
  }

  /** A watcher with a load, and one of the other side in reach: over it goes. */
  private throwSomething(ring: Npc[]): boolean {
    const p = this.core.player;
    const loads = this.people?.loads;
    if (!p?.active || !loads || this.flying) return false;
    for (const n of ring) {
      const kind = n.prop?.kind;
      if (kind !== 'basket' && kind !== 'amphora' && kind !== 'sack') continue;
      const foe = this.core.list.find((c) => c.active && c.target === p);
      // (at the story difficulty nobody throws anything at the player)
      const at = this.side(n) === 'foe' && !this.core.easy ? p : foe;
      if (!at) continue;
      const d = Math.hypot(at.position.x - n.position.x, at.position.z - n.position.z);
      if (d < RING.nearest || d > RING.furthest) continue;
      this.nextThrow = this.game.elapsed + RING.throwEvery;
      n.heading = Math.atan2(at.position.x - n.position.x, at.position.z - n.position.z);
      n.humanoid.play('throw', { onHit: () => this.release(n, at, loads) });
      this.people!.bark(n, 'throws', true);
      return true;
    }
    return false;
  }

  private release(n: Npc, at: Combatant, loads: LooseLoads) {
    const o = n.prop?.object;
    if (!o || n.dead || !at.active) return;
    const from = o.getWorldPosition(new THREE.Vector3());
    const v = lob(from, this.aim(at), RING.flight);
    // (LooseLoads.detach gives every load a small hop of its own, about 1.7 m/s up)
    const load = loads.detach(n, { recover: true, kick: { x: v.x, y: v.y - 1.7, z: v.z } });
    if (load) n.brain?.threw();
    if (load) this.flying = { load, at, by: n, until: this.game.elapsed + RING.flight + 0.5 };
  }

  private aim(c: Combatant): THREE.Vector3 {
    return this.chest.set(c.position.x, c.position.y + 1.1, c.position.z);
  }

  /** Follow what is in the air: whoever it was meant for and did not step aside is put off. */
  update() {
    const f = this.flying;
    if (!f) return;
    if (this.game.elapsed > f.until || f.load.landed || !this.people?.loads.has(f.load)) {
      this.flying = null;
      return;
    }
    const at = f.load.holder.position;
    if (!f.at.active || at.distanceTo(this.aim(f.at)) > RING.hitAt) return;
    this.flying = null;
    this.core.pelted(f.at, f.by.position, RING.stagger);
  }
}
