import { describe, expect, it } from 'vitest';
import { panelLines } from '../src/content/standins';
import { ALL_WALL_TEXTS } from '../src/content/texts';

describe('the words on walls and notice boards', () => {
  it('breaks a text at its own line ends and between words, and leaves the remarks in brackets out', () => {
    expect(panelLines('PRASINA · VINCIT\nVENETA · VINCIT')).toEqual(['PRASINA VINCIT', 'VENETA VINCIT']);
    expect(panelLines('FELICITER\n(in red, smaller:) NEREVS · RET')).toEqual(['FELICITER', 'NEREVS RET']);
    expect(panelLines('PRIMIGENIVS · IVCVNDAM · AMAT')).toEqual(['PRIMIGENIVS', 'IVCVNDAM AMAT']);
    expect(panelLines(undefined)).toEqual([]);
  });

  it('every text of the world fits its panel', () => {
    for (const t of ALL_WALL_TEXTS) {
      const lines = panelLines(t.latin);
      expect(lines.length, t.id).toBeLessThanOrEqual(6);
      for (const l of lines) expect(l.length, `${t.id}: ${l}`).toBeLessThanOrEqual(20);
    }
  });
});
