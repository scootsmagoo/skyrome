#!/usr/bin/env node
/**
 * The same six people in the same light every time, at the cameras a player has: the talk camera, the hero's back,
 * passers-by a few metres off. For before and after a change to skin, cloth, hair or the light on them.
 *
 *   node scripts/people-look.mjs [--out .shots/people] [--only opening,sun,shade,night] [--who 0,1,4]
 *                                [--query 'graphics=low'] [--size 1280x720] [--touch] [--no hero,row,talk] [--panel]
 *
 * One dev server, one page per light. Prints page and shader errors; exit code 1 on any.
 */
import { createServer as createNetServer } from 'node:net';
import { mkdirSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = Object.fromEntries(process.argv.slice(2).reduce((a, x, i, all) => (x.startsWith('--') ? [...a, [x.slice(2), all[i + 1] === undefined || all[i + 1].startsWith('--') ? true : all[i + 1]]] : a), []));
const [w, h] = String(args.size ?? (args.touch ? '844x390' : '1280x720')).split('x').map(Number);
const out = resolve(root, args.out ?? '.shots/people');
mkdirSync(out, { recursive: true });
const without = String(args.no ?? '').split(',');
const who = args.who ? String(args.who).split(',').map(Number) : [0, 1, 2, 3, 4, 5];

const LIGHTS = [
  { name: 'opening', opening: true },
  { name: 'sun', at: [26, 0], to: [20, 12], hour: 10 },
  { name: 'shade', at: [271, -165], to: [-9, -1.7], hour: 7.3 },
  { name: 'night', at: [271, -165], to: [-9, -1.7], hour: 22 },
];
const only = args.only ? String(args.only).split(',') : null;
const lights = LIGHTS.filter((b) => !only || only.includes(b.name));

const port = await new Promise((res) => { const s = createNetServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); });
const { createServer } = await import('vite');
const server = await createServer({ root, logLevel: 'error', server: { port, strictPort: true, host: '127.0.0.1', hmr: false, watch: null } });
await server.listen();
const base = `http://127.0.0.1:${port}/`;
const { chromium } = await import('playwright');
const browser = await chromium.launch({ headless: true, args: [...(process.platform === 'darwin' ? ['--use-angle=metal'] : ['--use-angle=vulkan', '--enable-features=Vulkan']), '--enable-gpu', '--ignore-gpu-blocklist', '--force-color-profile=srgb'] });
let failed = false;

/** In the page: six people who are the same in every run. */
async function cast() {
  const { Actor } = await import('/src/actors/Actor.ts');
  const { createHumanoid } = await import('/src/actors/avatar/HumanoidAvatar.ts');
  const game = window.__skyrome.game;
  const tunic = (color, more = []) => [{ kind: 'tunica', color }, ...more];
  const long = (color, more = []) => [{ kind: 'tunica-long', color }, ...more];
  const APPS = [
    { sex: 'male', age: 'adult', build: 'average', height: 1.7, skin: '#d9a886', hair: { style: 'cropped', color: '#3a2618' }, beard: 'stubble', garments: tunic('#8a3a2a'), footwear: 'calcei' },
    { sex: 'male', age: 'adult', build: 'muscular', height: 1.75, skin: '#5a3a28', hair: { style: 'curly-short', color: '#14100c' }, beard: 'short', garments: tunic('#b9ab8c'), footwear: 'soleae' },
    { sex: 'male', age: 'old', build: 'slight', height: 1.65, skin: '#c08d68', hair: { style: 'receding', color: '#a8a29a' }, beard: 'full', garments: tunic('#e8e0d0', [{ kind: 'toga', color: '#eee8dc' }]), footwear: 'calcei' },
    { sex: 'female', age: 'young', build: 'average', height: 1.58, skin: '#e0b494', hair: { style: 'bun', color: '#5a3820' }, garments: long('#d8c9a8'), footwear: 'soleae' },
    { sex: 'female', age: 'middle', build: 'average', height: 1.6, skin: '#7a4e34', hair: { style: 'braided-crown', color: '#1c1410' }, garments: long('#4a5a78', [{ kind: 'palla', color: '#8a6a3a' }]), footwear: 'calcei' },
    { sex: 'male', age: 'middle', build: 'stocky', height: 1.68, skin: '#b98561', hair: { style: 'cropped', color: '#1e1610' }, beard: 'none', garments: tunic('#6a5a40'), armor: { helmet: undefined, body: { kind: 'lorica-hamata', metal: 'iron' } }, footwear: 'caligae' },
  ];
  window.__cast = APPS.map((app, i) => {
    const p = game.player.position;
    const actor = new Actor(game, { id: `cast-${i}`, position: { x: p.x, y: p.y + 30 + i * 3, z: p.z }, heading: 0, avatar: createHumanoid(app, { lod: 'auto' }) });
    game.actors.add(actor);
    actor.root.visible = false;
    return actor;
  });
  // On their feet, not falling.
  game.addSystem({ name: 'lookCast', priority: 1, fixedUpdate: (dt) => { for (const a of window.__cast) if (a.root.visible) a.locomote({ x: 0, y: 0, z: 0 }, dt); } });
  /** Stand `i` so far ahead of the player and so far to the right, turned to them by `turn`. */
  window.__put = (i, ahead, right, turn = 0) => {
    const p = game.player.position, y = game.player.yaw;
    const f = [-Math.sin(y), -Math.cos(y)], r = [Math.cos(y), -Math.sin(y)];
    const a = window.__cast[i];
    const x = p.x + f[0] * ahead + r[0] * right, z = p.z + f[1] * ahead + r[1] * right;
    a.teleport({ x, y: game.player.position.y + 0.02, z }, Math.atan2(p.x - x, p.z - z) + turn);
  };
}

async function play(b) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: !!args.touch, isMobile: !!args.touch });
  const page = await ctx.newPage();
  const bad = (t) => { failed = true; console.log(`${b.name}: ${t}`); };
  page.on('pageerror', (e) => bad(`page error: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && m.text().includes('Shader Error')) bad(`shader: ${/^ERROR.*$/m.exec(m.text())?.[0] ?? m.text().slice(0, 200)}`); });
  const shot = (tag) => page.screenshot({ path: join(out, `${b.name}${tag ? `-${tag}` : ''}.png`) });
  try {
    await page.goto(`${base}?${b.opening ? 'story=1' : 'quick=1&at=rostra&hour=10'}${args.query ? `&${args.query}` : ''}`, { waitUntil: 'load' });
    await page.waitForFunction(() => window.__skyrome?.ready || window.__skyrome?.error, null, { timeout: 240000, polling: 200 });
    if (b.opening) {
      await page.waitForTimeout(5500);
      await shot();
    } else {
      await page.evaluate(async (b) => {
        const game = window.__skyrome.game;
        game.console?.exec('tgm on');
        game.console?.exec(`sethour ${b.hour}`);
        game.sky.weather.auto = false;
        game.sky.setWeather('clear', 0);
        const p = game.player, yaw = Math.atan2(-b.to[0], -b.to[1]);
        p.teleport({ x: b.at[0], y: (game.heightmap?.heightAt(b.at[0], b.at[1]) ?? 10) + 0.3, z: b.at[1] }, yaw + Math.PI);
        await new Promise((r) => setTimeout(r, 4000));
        p.yaw = yaw;
        p.pitch = -0.06;
        game.sky.invalidate();
      }, b);
      await page.evaluate(cast);
      // The panel is there (the camera makes room for it) and not seen, unless asked for.
      if (!args.panel) await page.addStyleTag({ content: '.ui-root{opacity:0!important}' });
      // The crowd stays out of the picture: it is another one every time.
      await page.evaluate(() => {
        const game = window.__skyrome.game;
        setInterval(() => { for (const a of game.actors.all()) if (a !== game.player && !String(a.id).startsWith('cast-')) a.root.scale.setScalar(1e-4); }, 60);
      });
      if (!without.includes('hero')) { await page.waitForTimeout(1500); await shot('hero'); }
      if (!without.includes('row')) {
        await page.evaluate(() => { const at = [[3.2, 1.5], [3.4, 0.7], [4.2, 2.6], [4.4, -1.2], [5.4, 0.5], [7, 1.8]]; const turn = [0.3, -0.5, 0.5, 0.9, -0.3, 2.8]; at.forEach(([a, r], i) => { window.__cast[i].root.visible = true; window.__put(i, a, r, turn[i]); }); });
        await page.waitForTimeout(2500);
        await shot('row');
      }
      if (!without.includes('talk')) {
        for (const i of who) {
          await page.evaluate((i) => {
            const game = window.__skyrome.game;
            window.__cast.forEach((a, k) => { a.root.visible = k === i; if (k !== i) a.root.scale.setScalar(1e-4); else a.root.scale.setScalar(1); if (k !== i) window.__put(k, -14, k * 1.5); });
            window.__put(i, 1.6, 0.1);
          }, i);
          await page.waitForTimeout(700);
          const ok = await page.evaluate((i) => !!window.__skyrome.game.dialogue.start(`cast-${i}`, { name: 'Somebody' }), i);
          if (!ok) bad(`nobody to talk to: ${i}`);
          await page.waitForTimeout(1500);
          await shot(`talk${i}`);
          await page.evaluate(() => window.__skyrome.game.dialogue.end());
          await page.waitForTimeout(200);
        }
      }
    }
  } catch (e) { bad(`failed: ${e.message}`); }
  await ctx.close();
}
const queue = [...lights];
await Promise.all(Array.from({ length: Number(args.par ?? 2) }, async () => { while (queue.length) await play(queue.shift()); }));
await browser.close();
await server.close();
process.exit(failed ? 1 : 0);
