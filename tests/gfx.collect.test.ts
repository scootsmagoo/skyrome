import { afterEach, expect, it, vi } from 'vitest';
import { isWebKit } from '../src/gfx/collect';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)';
afterEach(() => (vi.unstubAllGlobals(), vi.resetModules()));

it('knows Safari and the other browsers of an iPhone from Chrome', () => {
  expect(isWebKit(`${IPHONE} Version/18.1 Mobile/15E148 Safari/604.1`, false)).toBe(true);
  expect(isWebKit(`${IPHONE} CriOS/131.0 Mobile/15E148 Safari/604.1`, false)).toBe(true);
  const android = 'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
  expect(isWebKit(android, true)).toBe(false);
  expect(isWebKit(android, false)).toBe(false);
});

it('makes a collection due on an iPhone, at most twice a second, and never on a desktop', async () => {
  let asked = 0, now = 1000;
  class Counted { constructor(n: number) { asked += n; } }
  const page = async (search: string) => {
    vi.resetModules();
    vi.stubGlobal('location', { search });
    vi.stubGlobal('navigator', { userAgent: `${IPHONE} Version/18.1 Mobile/15E148 Safari/604.1`, maxTouchPoints: 5, platform: 'iPhone' });
    vi.stubGlobal('ArrayBuffer', Counted);
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    return (await import('../src/gfx/collect')).collectSoon;
  };
  const soon = await page('?lite=1');
  expect(soon()).toBe(true);
  expect(asked).toBeGreaterThanOrEqual(200 * 1024 * 1024);
  const once = asked;
  now += 200;
  expect(soon()).toBe(false);
  now += 400;
  expect(soon()).toBe(true);
  expect(asked).toBe(2 * once);
  expect((await page('?lite=0'))()).toBe(false);
  expect(asked).toBe(2 * once);
});
