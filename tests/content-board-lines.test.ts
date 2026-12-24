/** Chapters 5 to 7: a screen holds about 200 characters, and nothing a player can pick leads nowhere. */
import { describe, expect, it } from 'vitest';
import tabula from '../src/dialogue/content/tabula';
import sacculus from '../src/dialogue/content/sacculus';
import aurum from '../src/dialogue/content/aurum';
import initiates from '../src/dialogue/content/initiates';
import type { DialogueNode } from '../src/dialogue/types';

const defs = [...tabula, ...sacculus, ...aurum, ...initiates];
const all = defs.flatMap((d) => Object.entries(d.nodes).map(([id, n]) => ({ at: `${d.id}/${id}`, d, n: n as DialogueNode })));

describe('the lines of Chapters 5 to 7', () => {
  it('no screen is longer than the panel holds', () => {
    expect(all.filter(({ n }) => typeof n.text === 'string' && n.text.length > 205).map((x) => x.at)).toEqual([]);
  });

  it('every pick and every "next" has a node to go to', () => {
    const lost: string[] = [];
    for (const { at, d, n } of all) {
      const to = [n.next, ...(Array.isArray(n.choices) ? n.choices : []).flatMap((c) => [c.goto, c.check?.pass, c.check?.fail, c.bribe?.goto])];
      for (const t of to) if (t && !d.nodes[t] && t !== 'hub') lost.push(`${at} -> ${t}`);
    }
    expect(lost).toEqual([]);
  });
});
