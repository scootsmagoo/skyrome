/** The one-time fight hints: said when the verb would have helped, once, and with the right control. */
import { describe, expect, it } from 'vitest';
import { FightHints, hintText, type HintsShown } from '../src/combat/hints';

const cut = { byPlayer: true, onPlayer: false, blocked: true, parried: false, kind: 'light' };
const struck = { byPlayer: false, onPlayer: true, blocked: false, parried: false, kind: 'light' };

describe('fight hints', () => {
  it('two cuts off a guard running name the shove, the next time the heavy cut, then no more', () => {
    const s: HintsShown = { guard: 0, dodge: false };
    const h = new FightHints(() => s);
    const seen: string[] = [];
    for (let i = 0; i < 8; i++) {
      const x = h.hit(cut);
      if (x) {
        seen.push(x);
        s.guard++;
      }
    }
    expect(seen).toEqual(['bash', 'heavy']);
    expect(h.hit({ ...cut, blocked: false })).toBeNull();
  });

  it('the dodge comes with the second blow taken in a fight, once, and never to someone who has dodged', () => {
    const s: HintsShown = { guard: 0, dodge: false };
    const h = new FightHints(() => s);
    expect(h.hit(struck)).toBeNull();
    h.startFight();
    expect(h.hit(struck)).toBeNull();
    expect(h.hit({ ...struck, blocked: true })).toBeNull();
    expect(h.hit(struck)).toBe('dodge');
    s.dodge = true;
    h.startFight();
    expect([h.hit(struck), h.hit(struck), h.hit(struck)]).toEqual([null, null, null]);
    const d = new FightHints(() => ({ guard: 0, dodge: false }));
    d.dodged = true;
    expect([d.hit(struck), d.hit(struck)]).toEqual([null, null]);
  });

  it('short, and names the control in hand', () => {
    for (const k of ['bash', 'heavy', 'dodge'] as const) expect(hintText(k, (a) => a.toUpperCase()).length).toBeLessThan(90);
    expect(hintText('dodge', () => 'Space')).toMatch(/^Space /);
  });
});
