#!/usr/bin/env node
/**
 * Does the built game start? Serves a production build (dist/) and boots Rome in Chromium: passes
 * when the game is ready with combat, people, content and city life installed and no page error.
 * CI runs it before a deploy; it needs no GPU (`--software`, a minute or two).
 *
 *   npm run build && node scripts/boot-check.mjs [options]
 *
 * Options:
 *   --dist <dir>       the build (default dist)
 *   --software         render on the CPU (CI)
 *   --timeout <s>      longest wait for ready (default 240)
 *   --block <text>     refuse every request whose file name starts with this ('combat-'): the boot must
 *                      then stop with the download message, and the check passes when it does
 */
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import { preview } from 'vite';

const args = process.argv.slice(2);
const opt = (name) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : undefined);
const timeout = Number(opt('timeout') ?? 240) * 1000;
const block = opt('block');
const REQUIRED = ['combat', 'population', 'content', 'life'];

const server = await preview({ build: { outDir: resolve(opt('dist') ?? 'dist') }, preview: { port: 0, host: '127.0.0.1' }, logLevel: 'error' });
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch({ args: args.includes('--software') ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=vulkan'] });
let failure = null;
try {
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  let refused = 0;
  if (block) {
    await page.route((u) => u.pathname.split('/').pop().startsWith(block), (r) => {
      refused++;
      return r.abort();
    });
  }
  const t0 = Date.now();
  await page.goto(`${url}?at=rostra&hour=10&quick=1`);
  await page.waitForFunction(() => window.__skyrome?.ready || window.__skyrome?.error, null, { timeout, polling: 500 });
  const state = await page.evaluate((names) => ({
    ready: window.__skyrome.ready,
    missing: names.filter((n) => !window.__skyrome.game?.[n]),
    screen: document.querySelector('.boot-error')?.textContent ?? null,
    button: !!document.querySelector('.boot-error button'),
  }), REQUIRED);
  const s = ((Date.now() - t0) / 1000).toFixed(1);
  console.log(JSON.stringify({ seconds: Number(s), refused, ...state, errors }));
  if (block) {
    if (!refused) failure = `nothing was called ${block}`;
    else if (state.ready) failure = `the game started without ${block}`;
    else if (!/could not be downloaded/.test(state.screen ?? '') || !state.button) failure = 'the boot stopped without telling the player what to do';
  } else if (!state.ready) failure = `did not start: ${state.screen}`;
  else if (state.missing.length) failure = `started without ${state.missing.join(', ')}`;
  else if (errors.length) failure = `page errors: ${errors.join(' | ')}`;
} catch (err) {
  failure = err.message;
} finally {
  await browser.close();
  await server.close();
}
console.log(failure ? `FAIL: ${failure}` : 'PASS');
process.exit(failure ? 1 : 0);
