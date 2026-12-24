#!/usr/bin/env node
/**
 * Films and measures a fight frame by frame (scripts/fight-lab.js steps the game at exactly 60 Hz).
 *
 *   node scripts/fight-lab.mjs --run <job.mjs> [--out .shots/fight] [--query "scene=arena&enemy=grassator&noai=1&crowd=0&audio=0"] [--size 1280x800] [--touch]
 *   node scripts/fight-lab.mjs     the table (scripts/fight-timing.mjs): key press to motion, contact, free again; hit-stop, push, sound
 *
 * A job file default-exports `async ({ page, lab, sheet, log })`: `lab(fn, arg)` runs in the page
 * (window.__lab, game, core), `sheet(name, cols)` writes the pictures taken so far.
 */
import { createServer as createNetServer } from 'node:net';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = Object.fromEntries(process.argv.slice(2).reduce((a, x, i, all) => (x.startsWith('--') ? [...a, [x.slice(2), all[i + 1] === undefined || all[i + 1].startsWith('--') ? true : all[i + 1]]] : a), []));
const out = resolve(root, args.out ?? '.shots/fight');
mkdirSync(out, { recursive: true });
const { createServer } = await import('vite');
const port = await new Promise((res) => { const s = createNetServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); });
const server = await createServer({ root, logLevel: 'error', server: { port, strictPort: true, host: '127.0.0.1', hmr: false } });
await server.listen();
const { chromium } = await import('playwright');
const browser = await chromium.launch({ headless: true, args: ['--use-angle=vulkan', '--enable-features=Vulkan', '--enable-gpu', '--ignore-gpu-blocklist', '--force-color-profile=srgb'] });
const [w, h] = String(args.size ?? (args.touch ? '844x390' : '1280x800')).split('x').map(Number);
const job = await import(args.run ? pathToFileURL(resolve(args.run)).href : pathToFileURL(resolve(root, 'scripts/fight-timing.mjs')).href);
let code = 0;
try {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: !!args.touch, isMobile: !!args.touch });
  const open = async (query) => {
    const page = await ctx.newPage();
    page.on('pageerror', (e) => { code = 1; console.log('PAGE ERROR', String(e?.message ?? e)); });
    await page.goto(`http://127.0.0.1:${port}/?${query}`, { waitUntil: 'load' });
    await page.waitForFunction(() => window.__skyrome?.ready || window.__skyrome?.error, null, { timeout: 180000, polling: 200 });
    const err = await page.evaluate(() => window.__skyrome.error);
    if (err) throw new Error(err);
    await page.waitForTimeout(1200);
    await page.addScriptTag({ path: resolve(root, 'scripts/fight-lab.js') });
    const lab = (fn, arg) => page.evaluate(`(${fn})(window.__lab, window.__skyrome.game, window.__skyrome.game.combat.core, ${JSON.stringify(arg) ?? 'undefined'})`);
    const sheet = async (name, cols = 5) => {
      const url = await page.evaluate((c) => window.__lab.sheet(c), cols);
      if (!url) return;
      const file = join(out, `${name}.png`);
      writeFileSync(file, Buffer.from(url.split(',')[1], 'base64'));
      console.log(`sheet ${file}`);
    };
    return { page, lab, sheet };
  };
  await job.default({ open, out, args, log: console.log, query: args.query });
} finally {
  await browser.close();
  await server.close();
}
process.exit(code);
