/** The player's view swings round to something they must not miss (a third of a second, then it is theirs again). */
import { wrapAngle } from '../../core/math';
import { stageTicker } from '../../content/sequence';
import type { Game } from '../../core/Game';
import type { Point } from './walker';

export function turnTo(game: Game, to: () => Point | null | undefined, pitch = -0.08, seconds = 0.35) {
  const p = game.player;
  if (!p) return;
  let left = seconds;
  const off = stageTicker(game).add({
    update(dt) {
      const at = to();
      if (!at || left <= 0) return off();
      const k = Math.min(1, dt / left);
      left -= dt;
      const yaw = Math.atan2(-(at.x - p.position.x), -(at.z - p.position.z));
      p.yaw += wrapAngle(yaw - p.yaw) * k;
      p.pitch += (pitch - p.pitch) * k;
    },
  });
}
