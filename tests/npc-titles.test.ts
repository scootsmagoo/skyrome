/** The line under a name: short plain English (it wrapped on a phone, and half of it was Latin). */
import { describe, expect, it } from 'vitest';
import type { NpcDef } from '../src/npc/types';

const files = import.meta.glob<{ default?: NpcDef[] }>('../src/npc/content/*.ts', { eager: true });
const defs = Object.values(files).flatMap((m) => (Array.isArray(m.default) ? m.default : []));

describe('titles', () => {
  it('are at most 28 letters, with no brackets and no Latin offices', () => {
    expect(defs.length).toBeGreaterThan(60);
    const latin = /\b(princeps|frumentari|peregrin|optio|cohors|urbana|vigiles|sebaciarius|virgo|maxima|horre|capsarius|apparitor|sicarius|aedile|insula|castra)/i;
    const bad = defs.filter((d) => d.title && (d.title.length > 28 || /[()]/.test(d.title) || latin.test(d.title))).map((d) => `${d.id}: ${d.title}`);
    expect(bad).toEqual([]);
  });
});
