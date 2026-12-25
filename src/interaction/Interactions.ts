/**
 * Interactables: NPCs to talk to, doors, containers, items on the ground, shrines, beds...
 * Each frame the system picks the best target in front of the player (within reach and roughly
 * under the crosshair), exposes it for the HUD prompt, and calls `interact()` on the Interact action.
 */
import * as THREE from 'three';
import type { Game, System } from '../core/Game';
import { Layer } from '../core/Physics';

declare module '../core/Game' {
  interface Game {
    interactions: Interactions;
  }
}

declare module '../core/Events' {
  interface GameEvents {
    'interact:focus': { target: Interactable | null };
    'interact:used': { target: Interactable };
  }
}

export interface Interactable {
  readonly id: string;
  /** World position used for range/aim tests (center of the thing). */
  position(): THREE.Vector3;
  /** Max distance from the player's eye. Default 3. */
  readonly reach?: number;
  /** Verb shown in the prompt, e.g. "Talk", "Open", "Take", "Pray". */
  verb(): string;
  /** Name shown in the prompt, e.g. "Marcus Ulpius Felix". */
  label(): string;
  /** Extra prompt line, e.g. "Locked (Average)" or "Owned" in red. */
  detail?(): string | null;
  /** Owned/illegal (prompt shows in red). */
  illegal?(): boolean;
  enabled?(): boolean;
  /** One of many: gives way to anything else about as near the crosshair (the crowd round a named person). */
  readonly common?: boolean;
  interact(game: Game): void;
}

/** What being one of the crowd costs: more than the width of the cone. */
const COMMON = 1.5;

/** Where the player's own look and arm start: the eyes and the breast, metres over the feet. */
const BODY = [1.55, 0.95];
/** What of the way to a thing may be the thing itself, or what it stands in (m). */
const SELF = 0.4;

const eye = new THREE.Vector3();
const look = new THREE.Vector3();
const to = new THREE.Vector3();
const from = new THREE.Vector3();
const way = new THREE.Vector3();

export class Interactions implements System {
  readonly name = 'interactions';
  readonly priority = 110; // after camera
  private items = new Set<Interactable>();
  focus: Interactable | null = null;
  /** Both hands are full (a beam, a bier): only what this lets through can be used. */
  only: ((i: Interactable) => boolean) | null = null;

  constructor(private readonly game: Game) {}

  add(i: Interactable) {
    this.items.add(i);
    return () => this.items.delete(i);
  }

  remove(i: Interactable) {
    this.items.delete(i);
    if (this.focus === i) this.setFocus(null);
  }

  /** The registered interactable with this id (a module taking over another's prompt), or undefined. */
  get(id: string): Interactable | undefined {
    for (const i of this.items) if (i.id === id) return i;
    return undefined;
  }

  lateUpdate() {
    const { camera, input, physics } = this.game;
    const player = this.game.player;
    if (!player || !input.enabled) {
      this.setFocus(null);
      return;
    }
    camera.getWorldPosition(eye);
    camera.getWorldDirection(look);
    const thirdPersonExtra = player.viewMode === 'third' ? eye.distanceTo(player.root.position) * 0.6 : 0;

    let best: Interactable | null = null;
    let bestScore = Infinity;
    for (const it of this.items) {
      if (it.enabled && !it.enabled()) continue;
      if (this.only && !this.only(it)) continue;
      const p = it.position();
      const reach = (it.reach ?? 3) + thirdPersonExtra;
      to.subVectors(p, eye);
      const dist = to.length();
      if (dist > reach + 1.5) continue;
      // Must also be near the player's body (third person camera is far back).
      if (p.distanceTo(player.root.position) > (it.reach ?? 3) + 1.2) continue;
      to.divideScalar(dist || 1);
      const cos = to.dot(look);
      if (cos < 0.86) continue; // ~30° cone
      const score = (1 - cos) * 10 + dist * 0.15 + (it.common ? COMMON : 0);
      if (score < bestScore) {
        // Line of sight (ignore actors).
        const hit = physics.raycast(eye, to, Math.max(0, dist - SELF), Layer.World);
        if (hit || (player.viewMode === 'third' && !this.withinReach(player.root.position, p))) continue;
        best = it;
        bestScore = score;
      }
    }
    this.setFocus(best);
    if (best && input.pressed('interact')) {
      best.interact(this.game);
      this.game.events.emit('interact:used', { target: best });
    }
  }

  /** The camera stands behind and above the player and sees over a wall or up on to a platform: the body must have a clear way too. */
  private withinReach(feet: THREE.Vector3, p: THREE.Vector3): boolean {
    return BODY.some((h) => {
      from.set(feet.x, feet.y + h, feet.z);
      way.subVectors(p, from);
      const d = way.length();
      return d <= SELF || !this.game.physics.raycast(from, way.divideScalar(d), d - SELF, Layer.World);
    });
  }

  private setFocus(t: Interactable | null) {
    if (t === this.focus) return;
    this.focus = t;
    this.game.events.emit('interact:focus', { target: t });
  }
}
