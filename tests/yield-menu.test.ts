import { describe, expect, it } from 'vitest';
import { givesUp, kneelingWith, lotMenu } from '../src/combat/yieldMenu';

const man = (id: string, x: number, status = 'yielded', name = id) => ({ id, name, status, position: { x, z: 0 } });

describe('several men on their knees', () => {
  const men = [man('a', 0), man('b', 3), man('up', 2, 'active'), man('far', 40), man('notMine', 1)];

  it('are asked about together: those near, on their knees, and the player’s to decide over', () => {
    expect(kneelingWith(men[0], men, (o) => o.id !== 'notMine').map((m) => m.id)).toEqual(['a', 'b']);
  });

  it('get one menu, whose choice is for all of them, or go one at a time', () => {
    const did: string[] = [];
    const m = lotMenu([man('a', 0, 'yielded', 'Felix'), man('b', 1, 'yielded', 'Stichus'), man('c', 2, 'yielded', 'Stichus')], 'no mandate', (c) => did.push(c), () => did.push('one'));
    expect(m.name).toBe('Felix and Stichus');
    expect(m.text).toMatch(/^All three of them go down on their knees, hands/); // (a fistfight: nothing to throw down)
    expect(givesUp([{ ...man('a', 0), weapon: { class: 'blade' } }])).toMatch(/weapon/);
    expect(m.opts.map((o) => !!o.disabled)).toEqual([false, false, true, false, false]);
    for (const o of m.opts) if (!o.disabled) o.act();
    expect(did).toEqual(['spare', 'rob', 'kill', 'one']);
  });
});
