/**
 * Something the quest has put in the player's hands (or on their head): seen in the third person,
 * on whatever body the player has now, until the returned undo is called.
 */
import type * as THREE from 'three';
import type { HumanoidAvatar } from '../../actors/avatar/HumanoidAvatar';
import { stageTicker } from '../../content/sequence';
import type { Game } from '../../core/Game';

export interface CarrySpec {
  object: () => THREE.Object3D;
  socket: Parameters<HumanoidAvatar['getSocket']>[0];
  at?: readonly [number, number, number];
  turn?: readonly [number, number, number];
}

export function carry(game: Game, spec: CarrySpec): () => void {
  let on: { avatar: unknown; object: THREE.Object3D } | null = null;
  const off = () => {
    on?.object.removeFromParent();
    on = null;
  };
  const undo = stageTicker(game).add({
    update() {
      const p = game.player;
      const avatar = p?.avatar as (HumanoidAvatar & { getSocket?: unknown }) | null | undefined;
      const want = avatar && typeof avatar.getSocket === 'function' && p.viewMode !== 'first' ? avatar : null;
      if (on && on.avatar !== want) off();
      if (on || !want) return;
      const object = spec.object();
      object.position.set(...(spec.at ?? [0, 0, 0]));
      object.rotation.set(...(spec.turn ?? [0, 0, 0]));
      want.getSocket(spec.socket).add(object);
      on = { avatar: want, object };
    },
  });
  return () => {
    undo();
    off();
  };
}
