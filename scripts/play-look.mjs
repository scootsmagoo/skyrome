#!/usr/bin/env node
/**
 * What a player sees, the same way every time: the real camera, the HUD, the crowd, and somebody
 * at the keys. For judging a change to the look over a stretch of play (scripts/look.mjs is the
 * still life: no people, no HUD).
 *
 *   node scripts/play-look.mjs [--url http://127.0.0.1:4180/] [--out .shots/play] [--only opening,shade]
 *                              [--query 'graphics=low'] [--size 1280x720] [--touch] [--par 3]
 *
 * --url plays a build that is already served (the old one, for a before); without it a dev server of
 * this checkout is started. Every beat has a page of its own, so they run side by side. Prints page
 * and shader errors; exit code 1 on any.
 */
import { createServer as createNetServer } from 'node:net';
import { mkdirSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = Object.fromEntries(process.argv.slice(2).reduce((a, x, i, all) => (x.startsWith('--') ? [...a, [x.slice(2), all[i + 1] === undefined || all[i + 1].startsWith('--') ? true : all[i + 1]]] : a), []));
const [w, h] = String(args.size ?? (args.touch ? '844x390' : '1280x720')).split('x').map(Number);
const out = resolve(root, args.out ?? '.shots/play');
mkdirSync(out, { recursive: true });

/** at: x, z; to: the way the camera looks (dx, dz); run: ms at a run first; then: what else happens. */
const BEATS = [
  { name: 'opening', query: 'story=1', waits: [2500, 6000] },
  { name: 'forum', at: [26, 0], to: [20, 12], hour: 10, run: 1200 },
  { name: 'forum-west', at: [40, 8], to: [-20, -2], hour: 16, run: 800 },
  { name: 'street', at: [318, 588], to: [-6, -9], hour: 9, run: 1500 },
  { name: 'shade', at: [271, -165], to: [-9, 5], hour: 9, run: 1500 },
  { name: 'noon', at: [271, -165], to: [3, 9], hour: 12.5, run: 700 },
  { name: 'valley', at: [330, 154], to: [10, -6], hour: 11, run: 800 },
  { name: 'gold', at: [330, 154], to: [-9, 4], hour: 18.3, run: 800 },
  { name: 'gold-street', at: [271, -165], to: [-9, 5], hour: 18, run: 800 },
  { name: 'sunset', at: [60, 6], to: [-14, -1.5], hour: 18.6, run: 800 },
  { name: 'morning', at: [271, -165], to: [9, -5], hour: 6.4, run: 800 },
  { name: 'dusk', at: [26, 0], to: [-14, 1], hour: 19.6, run: 400 },
  { name: 'night', at: [271, -165], to: [-9, 5], hour: 22, run: 600 },
  { name: 'dawn', at: [318, 588], to: [-6, -9], hour: 5.6, run: 600 },
  { name: 'rain', at: [26, 0], to: [20, 12], hour: 13, weather: 'rain', run: 1200 },
  { name: 'rain-west', at: [26, 0], to: [-14, 1], hour: 16, weather: 'rain', run: 1200 },
  { name: 'overcast', at: [271, -165], to: [3, 9], hour: 13, weather: 'overcast', run: 700 },
  { name: 'talk', at: [26, 0], to: [20, 12], hour: 10, talk: true },
  { name: 'fight', query: 'scene=arena&enemy=grassator&audio=0', fight: true },
];
const only = args.only ? String(args.only).split(',') : null;
const beats = BEATS.filter((b) => !only || only.includes(b.name));

let base = args.url;
let server = null;
if (!base) {
  const port = await new Promise((res) => { const s = createNetServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); });
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', server: { port, strictPort: true, host: '127.0.0.1', hmr: false, watch: null } });
  await server.listen();
  base = `http://127.0.0.1:${port}/`;
}
const { chromium } = await import('playwright');
const browser = await chromium.launch({ headless: true, args: [...(process.platform === 'darwin' ? ['--use-angle=metal'] : ['--use-angle=vulkan', '--enable-features=Vulkan']), '--enable-gpu', '--ignore-gpu-blocklist', '--force-color-profile=srgb'] });
let failed = false;

async function play(b) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: !!args.touch, isMobile: !!args.touch });
  const page = await ctx.newPage();
  const bad = (t) => { failed = true; console.log(`${b.name}: ${t}`); };
  page.on('pageerror', (e) => bad(`page error: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && m.text().includes('Shader Error')) bad(`shader: ${/^ERROR.*$/m.exec(m.text())?.[0] ?? m.text().slice(0, 200)}`); });
  const shot = async (tag) => page.screenshot({ path: join(out, `${b.name}${tag ? `-${tag}` : ''}.png`) });
  try {
    await page.goto(`${base}?${b.query ?? 'quick=1&at=rostra&hour=10'}${args.query ? `&${args.query}` : ''}`, { waitUntil: 'load' });
    await page.waitForFunction(() => window.__skyrome?.ready || window.__skyrome?.error, null, { timeout: 240000, polling: 200 });
    if (b.waits) {
      for (const [i, ms] of b.waits.entries()) { await page.waitForTimeout(ms); await shot(i); }
    } else if (b.fight) {
      await page.waitForTimeout(1500);
      await page.addScriptTag({ path: resolve(root, 'scripts/fight-lab.js') });
      // Close, swing, and look at the picture every few frames of the blow.
      const labels = await page.evaluate(() => {
        const lab = window.__lab, game = window.__skyrome.game, core = game.combat.core;
        const foe = core.list.find((c) => c !== core.player);
        lab.place(foe, 1.7);
        lab.step(20);
        const hits = [];
        for (let n = 0; n < 3; n++) { lab.key('KeyF', true); lab.film(3, 2, { w: 420, h: 263 }); lab.key('KeyF', false); lab.film(33, 3, { w: 420, h: 263 }); }
        return hits;
      });
      void labels;
      const url = await page.evaluate(() => window.__lab.sheet(6));
      if (url) (await import('node:fs')).writeFileSync(join(out, 'fight.png'), Buffer.from(url.split(',')[1], 'base64'));
    } else {
      await page.evaluate(async (b) => {
        const game = window.__skyrome.game;
        game.console?.exec('tgm on');
        game.console?.exec(`sethour ${b.hour}`);
        if (b.weather) { game.sky.weather.auto = false; game.sky.setWeather(b.weather, 0); game.sky.weather.wetness = b.weather === 'rain' ? 1 : 0; } else { game.sky.weather.auto = false; game.sky.setWeather('clear', 0); }
        const p = game.player;
        const yaw = Math.atan2(-b.to[0], -b.to[1]);
        p.teleport({ x: b.at[0], y: (game.heightmap?.heightAt(b.at[0], b.at[1]) ?? 10) + 0.3, z: b.at[1] }, yaw + Math.PI);
        await new Promise((r) => setTimeout(r, 4000));
        p.yaw = yaw;
        p.pitch = -0.06;
        game.sky.invalidate();
        await new Promise((r) => setTimeout(r, 1500));
      }, b);
      if (b.talk) {
        await page.evaluate(async () => {
          const game = window.__skyrome.game, p = game.player.position;
          const list = [...(game.population?.npcs?.values?.() ?? game.population?.npcs ?? [])].filter((n) => n.actor && !n.actor.disposed && n.actor.position.distanceTo(p) < 40);
          list.sort((a, c) => a.actor.position.distanceTo(p) - c.actor.position.distanceTo(p));
          if (list[0]) game.population.talkTo(list[0]);
          await new Promise((r) => setTimeout(r, 2500));
        });
        await shot();
      } else {
        await shot();
        if (b.run) {
          await page.keyboard.down('KeyW');
          await page.waitForTimeout(b.run);
          await shot('run');
          await page.keyboard.up('KeyW');
        }
      }
    }
    const s = await page.evaluate(() => window.__skyrome.game.stats);
    console.log(`${b.name}: ${s.drawCalls} draws, ${(s.triangles / 1e6).toFixed(2)} M triangles`);
  } catch (e) { bad(`failed: ${e.message}`); }
  await ctx.close();
}
const queue = [...beats];
await Promise.all(Array.from({ length: Number(args.par ?? 3) }, async () => { while (queue.length) await play(queue.shift()); }));
await browser.close();
await server?.close();
process.exit(failed ? 1 : 0);
