/** The text of a conversation reads over the brightest picture, and the picture above it is left alone. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync('src/ui/dialogue/dialogue.css', 'utf8');
const base = readFileSync('src/ui/ui-base.css', 'utf8');

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const lum = (c: number[]) => {
  const [r, g, b] = c.map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const strip = /\.dlg-box::before \{[^}]*\}/.exec(css)![0];
const stops = [...strip.matchAll(/rgba\((\d+), (\d+), (\d+), ([\d.]+)\)/g)].map((m) => m.slice(1).map(Number));

describe('the strip behind the text', () => {
  it('gives every ink 4.5:1 over white marble', () => {
    const [r, g, b, a] = stops.at(-1)!;
    const behind = [r, g, b].map((v) => v * a + 255 * (1 - a));
    for (const ink of ['ink', 'ink-2', 'ink-3', 'gold', 'bad', 'warn', 'good']) {
      const hex = new RegExp(`--sr-${ink}:\\s*(#[0-9a-f]{6})`).exec(base)![1];
      expect((lum(rgb(hex)) + 0.05) / (lum(behind) + 0.05), ink).toBeGreaterThanOrEqual(4.5);
    }
  });
  it('is the only darkness: nothing covers the picture above the text', () => {
    expect(css).not.toContain('dlg-shade');
    expect(stops[0][3]).toBe(0);
    const above = /inset: -([\d.]+)rem/.exec(strip)!;
    expect(Number(above[1])).toBeLessThan(2.5);
  });
});
