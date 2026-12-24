/**
 * Being noticed (GDD §14.2): `game.stealth`, the thing the HUD's sneak eye reads.
 *
 * It does nothing until somebody is watching. A quest asks for a watcher (`watch`), and while there
 * is one the system works out five times a second how much of the player that person perceives
 * (notice.ts has the formula), keeps a level from 0 to 100 for them, and calls back at 35 (he
 * wonders) and at 100 (he has seen you). One sight ray per watcher per tick; four watchers at most.
 *
 *   const off = stealthOf(game).watch({ npcId: 'npc-x', street: true, onNoticed: () => … });
 *
 * Nothing here is saved: a quest puts its watchers back on 'save:loaded'.
 */
import * as THREE from 'three';
import type { Game, System } from '../../core/Game';
import { Layer } from '../../core/Physics';
import type { Npc } from '../../npc/Npc';
import { XP } from '../../rpg/data/tuning';
import { conspicuous } from './dress';
import { gaitOf, lightAt, NOTICED, noticeRate, SUSPICIOUS, type NoticeInput } from './notice';

export interface WatcherSpec {
  /** Who watches: a named NPC. While he isn't in the world the watcher waits. */
  npcId: string;
  /** Street manners: people behind him are nothing special (notice.ts). */
  street?: boolean;
  /** He sleeps now: he can only hear. */
  asleep?: () => boolean;
  /** He is looking for whoever is there, not just passing (notice.ts). */
  keen?: () => boolean;
  /** Quicker or slower than most (default 1); a function when it changes with what he is doing. */
  scale?: number | (() => number);
  /** The level reached 35 (again, after it had dropped away). */
  onSuspicious?: () => void;
  /** The level reached 100. Called once; the level stays there until `reset`. */
  onNoticed?: () => void;
}

/** What a watcher perceived at the last tick. */
export interface Seen {
  level: number;
  distance: number;
  /** Nothing solid between his eyes and the player. */
  sight: boolean;
}

interface Watcher extends Seen {
  spec: WatcherSpec;
  suspicious: boolean;
  noticed: boolean;
}

/** Seconds between looks. */
const TICK = 0.2;
export const MAX_WATCHERS = 4;

const eye = new THREE.Vector3();
const dir = new THREE.Vector3();

interface PopulationView {
  get?(id: string): Npc | undefined;
  near?(p: THREE.Vector3Like, r: number, filter?: (n: Npc) => boolean): Npc[];
}

/** Nothing solid between somebody's eyes and a person standing at `p`? */
export function clearBetween(game: Game, n: Npc, p: THREE.Vector3): boolean {
  const ph = game.physics;
  if (!ph?.raycast) return true;
  eye.copy(n.position).setY(n.position.y + 1.55);
  dir.set(p.x - eye.x, p.y + 1.3 - eye.y, p.z - eye.z);
  const d = dir.length();
  return d < 0.6 || !ph.raycast(eye, dir.divideScalar(d), d - 0.4, Layer.World);
}

export class Stealth implements System {
  readonly name = 'stealth';
  readonly priority = 45;
  private watchers: Watcher[] = [];
  private t = 0;

  constructor(private readonly game: Game) {}

  /** Somebody starts to watch for the player; returns the undo. */
  watch(spec: WatcherSpec): () => void {
    this.watchers = this.watchers.filter((w) => w.spec.npcId !== spec.npcId);
    if (this.watchers.length >= MAX_WATCHERS) this.watchers.shift();
    const w: Watcher = { spec, level: 0, distance: Infinity, sight: false, suspicious: false, noticed: false };
    this.watchers.push(w);
    return () => {
      this.watchers = this.watchers.filter((x) => x !== w);
    };
  }

  /** Is anybody watching for the player? (The HUD shows the eye then, sneaking or not.) */
  get active(): boolean {
    return this.watchers.length > 0;
  }

  /** What this person perceived at the last tick, or null when they are not watching. */
  seen(npcId: string): Seen | null {
    return this.watchers.find((w) => w.spec.npcId === npcId) ?? null;
  }

  /** He has calmed down: back to zero, and `onNoticed` may come again. */
  reset(npcId: string) {
    const w = this.watchers.find((x) => x.spec.npcId === npcId);
    if (!w) return;
    w.level = 0;
    w.suspicious = w.noticed = false;
  }

  /** A noise he heard: so many points at once (the callbacks come with it). */
  add(npcId: string, points: number) {
    const w = this.watchers.find((x) => x.spec.npcId === npcId);
    if (!w || w.noticed) return;
    w.level = Math.min(NOTICED, w.level + points);
    this.tell(w);
  }

  private tell(w: Watcher) {
    if (w.level >= SUSPICIOUS && !w.suspicious) {
      w.suspicious = true;
      w.spec.onSuspicious?.();
    }
    if (w.level >= NOTICED && !w.noticed) {
      w.noticed = true;
      w.spec.onNoticed?.();
    }
  }

  /** The highest level, 0..1, or null when nobody is watching (the HUD eye). */
  detection(): number | null {
    if (!this.watchers.length) return null;
    let m = 0;
    for (const w of this.watchers) m = Math.max(m, w.level);
    return m / NOTICED;
  }

  update(dt: number) {
    if (!this.watchers.length || this.game.paused) return;
    this.t += dt;
    if (this.t < TICK) return;
    const step = Math.min(this.t, 0.5);
    this.t = 0;
    const p = this.game.player;
    if (!p) return;
    const pop = this.game.population as PopulationView | undefined;
    const sheet = p.sheet;
    const hour = this.game.time?.hour ?? 12;
    const worn = Object.values(p.inventory?.equipment ?? {});
    const torch = worn.includes('fax');
    const base: Omit<NoticeInput, 'distance' | 'angle' | 'sight'> = {
      gait: gaitOf(Math.hypot(p.velocity?.x ?? 0, p.velocity?.z ?? 0), !!p.sprinting),
      sneaking: !!p.sneaking,
      light: Math.min(1, lightAt(hour) + (torch ? 0.5 : 0)),
      night: hour < 5 || hour > 19.6,
      stealth: sheet?.skillLevel?.('stealth') ?? 10,
      blend: !!sheet?.hasFlag?.('perk-stealth-crowd-blend'),
      conspicuous: conspicuous(this.game),
      noise: 1 - (sheet?.modifier?.('stealth.noise') ?? 0),
      visibility: 1 + (sheet?.modifier?.('stealth.visibility') ?? 0),
      hobnails: worn.includes('caligae'),
      heavyArmor: !!sheet?.hasFlag?.('heavy-armor.noisy'),
    };
    let hidden = false;
    // A callback may stop a watcher or add one: go through a copy.
    for (const w of [...this.watchers]) {
      const n = pop?.get?.(w.spec.npcId);
      if (!n?.position || n.dead) {
        w.level = Math.max(0, w.level - 15 * step);
        w.sight = false;
        w.distance = Infinity;
        continue;
      }
      w.distance = Math.hypot(n.position.x - p.position.x, n.position.z - p.position.z);
      w.sight = w.distance < 60 && clearBetween(this.game, n, p.position);
      const others = pop?.near?.(p.position, 3, (o) => o !== n).length ?? 0;
      const gaze = Math.atan2(p.position.x - n.position.x, p.position.z - n.position.z) - (n.heading ?? 0);
      const rate = noticeRate({
        ...base,
        distance: w.distance,
        angle: Math.abs(Math.atan2(Math.sin(gaze), Math.cos(gaze))),
        sight: w.sight,
        crowd: others >= 3,
        above: p.position.y - n.position.y,
        hisLight: !!n.light,
        asleep: w.spec.asleep?.() ?? false,
        street: w.spec.street,
        keen: w.spec.keen?.() ?? false,
      });
      const scale = typeof w.spec.scale === 'function' ? w.spec.scale() : (w.spec.scale ?? 1);
      if (!w.noticed) w.level = Math.min(NOTICED, Math.max(0, w.level + (rate > 0 ? rate * scale : rate) * step));
      if (w.level < 20) w.suspicious = false;
      if (w.level < SUSPICIOUS && w.distance < 20) hidden = true;
      this.tell(w);
    }
    // Practice: staying unseen near somebody who is looking out for you (under the 30 a minute of the design).
    if (hidden) sheet?.useSkill?.('stealth', XP.stealth.perSecond * 0.8 * step);
  }

  dispose() {
    this.watchers = [];
  }
}

/** The game's stealth system, installed the first time somebody asks for it. */
export function stealthOf(game: Game): Stealth {
  const g = game as Game & { stealth?: Stealth };
  if (!g.stealth) {
    g.stealth = new Stealth(game);
    game.addSystem?.(g.stealth);
  }
  return g.stealth;
}
