#!/usr/bin/env node
/**
 * Plays Chapters 5 to 7 on foot, from the Chapter 5 checkpoint, with scripts/player-bot.js: walking, prompts, answers and
 * fights by input, and no god mode. Reports how long each chapter took, every fight and death, and every place
 * where it was not clear where to go or what to do.
 *
 *   node scripts/play-through.mjs [--minutes 50] [--part stairs] [--touch] [--size 390x844] [--style a|b] [--seven] [--shots dir] [--trace] [--eval js] [--talk mq05-after]
 *
 * With --shots there is a picture of every line of the staged scenes too (--talk: a pattern of conversations). --eval runs in the page first (`game` is there): a state to begin from. --touch plays with the on-screen controls. Reading is not in the clock (the bot answers at once): the words are counted,
 * and the report adds them at 200 a minute.
 */
import { createServer as createNetServer } from 'node:net';
import { mkdirSync, readFileSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = Object.fromEntries(process.argv.slice(2).reduce((a, x, i, all) => (x.startsWith('--') ? [...a, [x.slice(2), all[i + 1] === undefined || all[i + 1].startsWith('--') ? true : all[i + 1]]] : a), []));
const [width, height] = String(args.size ?? '1280x720').split('x').map(Number);
const bot = readFileSync(resolve(root, 'scripts/player-bot.js'), 'utf8');
const shots = args.shots ? resolve(root, '.shots', String(args.shots)) : null;
if (shots) mkdirSync(shots, { recursive: true });

const { createServer } = await import('vite');
const port = await new Promise((res) => {
  const s = createNetServer();
  s.listen(0, '127.0.0.1', () => {
    const p = s.address().port;
    s.close(() => res(p));
  });
});
const server = await createServer({ root, logLevel: 'error', server: { port, strictPort: true, host: '127.0.0.1', hmr: false } });
await server.listen();
const { chromium } = await import('playwright');
const browser = await chromium.launch({ headless: true, args: [...(process.platform === 'darwin' ? ['--use-angle=metal'] : ['--use-angle=vulkan', '--enable-features=Vulkan']), '--enable-gpu', '--ignore-gpu-blocklist'] });
const context = await browser.newContext({ viewport: { width, height }, ...(args.touch ? { hasTouch: true, isMobile: true, deviceScaleFactor: 2 } : {}) });
const page = await context.newPage();
const pageErrors = [];
page.on('pageerror', (e) => pageErrors.push(String(e?.message ?? e)));
page.on('console', (m) => m.type() === 'error' && pageErrors.push(`[console] ${m.text()}`));
page.on('crash', () => console.log('PAGE CRASHED'));
await page.goto(`http://127.0.0.1:${port}/?scene=rome&part=${args.part ?? 'stairs'}${args.touch ? '&mobile=1' : ''}&${args.query ?? ''}`);
await page.waitForFunction(() => window.__skyrome?.ready, null, { timeout: 150000, polling: 200 });
await page.waitForTimeout(3000);
if (args.eval) console.log('eval:', await page.evaluate(`(async () => { const game = window.__skyrome.game; ${args.eval} })()`));
await page.evaluate((o) => (window.__pbOpts = o), { touch: !!args.touch, style: args.style ?? 'a', seven: !!args.seven, talk: args.talk ?? (shots ? 'mq0[567]-' : '') });
await page.addScriptTag({ content: bot });

const t0 = Date.now();
let seen = 0;
let shot = 0;
let lastTrace = 0;
let errors = 0;
while (Date.now() - t0 < Number(args.minutes ?? 50) * 60000) {
  await page.waitForTimeout(1000);
  const s = await page.evaluate((from) => {
    const L = window.__pb;
    const g = window.__skyrome.game;
    return { done: L.done, events: L.events.slice(from), n: L.events.length, errors: L.errors.slice(), shots: L.shots.splice(0), step: L.step, pos: g.player.position.toArray().map((v) => +v.toFixed(1)), hour: g.time.hour.toFixed(1), cell: g.interiors?.current?.() ?? '-' };
  }, seen);
  for (const e of s.events) console.log(`${String(e[0]).padStart(7)} s  ${e.slice(1).join(' · ')}`);
  seen = s.n;
  for (const e of s.errors.slice(errors)) console.log(`        ERROR ${e}`);
  errors = s.errors.length;
  if (shots) for (const n of [...new Set(s.shots)]) await page.screenshot({ path: join(shots, `${String(shot++).padStart(3, '0')}-${n}.png`) });
  if (s.shots.length) await page.evaluate((n) => window.__pb.taken.push(...n), s.shots);
  if (args.trace && Date.now() - lastTrace > 10000) (lastTrace = Date.now()), console.log(`        trace ${s.step} at ${s.pos.join(',')} ${s.cell} hour ${s.hour}`);
  if (s.done) break;
}
const r = await page.evaluate(() => {
  const L = window.__pb;
  clearInterval(L.timer);
  return { seconds: (performance.now() - L.t0) / 1000, unclear: L.unclear, errors: L.errors, deaths: L.deaths, fights: L.fights, chapters: L.chapters, walked: Math.round(L.walked), words: L.words, teleports: L.teleports ?? 0, done: L.done, step: L.step };
});
const min = (x) => `${Math.floor(x / 60)}:${String(Math.round(x % 60)).padStart(2, '0')}`;
console.log(`\n${r.done ? 'FINISHED' : `STOPPED at "${r.step}"`} after ${min(r.seconds)} (${width}x${height}${args.touch ? ', touch' : ''}, style ${args.style ?? 'a'}); walked ${r.walked} m, ${r.words} words (${min((r.words / 200) * 60)} to read), ${r.teleports} teleports`);
let from = { at: 0, words: 0 };
for (const [q, c] of Object.entries(r.chapters).sort((a, b) => a[1].at - b[1].at)) {
  if (!['mq-05-tabula', 'mq-06-sacculus', 'mq-07-aurum'].includes(q)) continue;
  console.log(`  ${q}: ${min(c.at - from.at)} of play + ${min(((c.words - from.words) / 200) * 60)} of reading`);
  from = c;
}
console.log(`Fights (${r.fights.length}):`);
for (const f of r.fights) console.log(`  ${f.step}: ${f.foes.join(', ')} ${f.seconds} s, health ${f.from} to ${f.to} of ${f.max}`);
console.log(`Deaths (${r.deaths.length}): ${r.deaths.map((d) => `${d.step} at ${d.t} s`).join('; ')}`);
console.log(`Unclear (${r.unclear.length}):`);
for (const u of r.unclear) console.log(`  ${u.t} s  ${u.step}: ${u.kind} ${u.detail}  at ${u.pos} ${u.cell ?? ''}  (HUD: ${u.hud})`);
const errs = [...new Set([...r.errors, ...pageErrors])];
if (errs.length) console.log(`Errors (${errs.length}):\n  ${errs.slice(0, 12).join('\n  ')}`);
await browser.close();
await server.close();
process.exit(r.done ? 0 : 1);
