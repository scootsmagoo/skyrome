/** The fight camera looks for room when a wall is close behind the player (src/combat/fightView.ts). */
import { describe, expect, it } from 'vitest';
import { ROOM, roomyAngle } from '../src/combat/fightView';

/** Metres free behind a player `gap` m in front of a long wall square across his back, at an angle off the line. */
const wall = (gap: number, turned = 0) => (off: number) => {
  const c = Math.cos(off - turned);
  return c > 0.02 ? Math.min(5, gap / c) : 5;
};

describe('room for the fight camera', () => {
  it('leaves the view alone in the open', () => {
    expect(roomyAngle(0.3, null, () => 5)).toBeNull();
  });

  it('turns to the open side when a pier stands behind one shoulder', () => {
    const pier = (off: number) => (off > 0.1 ? 0.6 : 4);
    const off = roomyAngle(0.3, null, pier)!;
    expect(off).toBeLessThan(0);
    expect(pier(off)).toBeGreaterThan(ROOM.enough);
  });

  it('holds the angle it found, and goes back only when the wanted one has room to spare', () => {
    let gap = 0.6;
    const pier = (off: number) => (off > 0.1 ? gap : 4);
    const off = roomyAngle(0.3, null, pier)!;
    gap = ROOM.enough + 0.1;
    expect(roomyAngle(0.3, off, pier)).toBe(off);
    gap = ROOM.enough + ROOM.more + 0.1;
    expect(roomyAngle(0.3, off, pier)).toBeNull();
  });

  it('does not swing about for nothing: flat against a wall, every angle is as bad', () => {
    expect(roomyAngle(0.3, null, wall(0.8))).toBeNull();
  });

  it('keeps the foe inside the aim assist\'s cone', () => {
    for (const t of ROOM.tries) expect(t).toBeLessThan((55 * Math.PI) / 180);
  });
});
