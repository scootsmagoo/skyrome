#!/usr/bin/env node
/**
 * The same pictures of the plants, every time (for before and after; scripts/look-sheet.mjs pairs two runs).
 *
 *   node scripts/look-trees.mjs [--set nursery|city|both] [--only re] [--hour 10] [--weather rain] [--query 'graphics=low']
 *                               [--size 1280x720] [--out .shots/trees]
 *
 * nursery: every species by itself (?scene=trees) from 3 m, 9 m, 24 m and 90 m. city: the plants of Rome where people walk past
 * them. Prints draw calls and triangles per view; exit code 1 on a page or shader error.
 */
import { createServer as createNetServer } from 'node:net';
import { mkdirSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SPECIES = ['umbrella_pine', 'cypress', 'plane', 'olive', 'laurel', 'fig', 'oleander', 'reeds'];
/** Where the crown is (height) and how wide, for framing. */
const CROWN = { umbrella_pine: [9, 6], cypress: [5, 1.4], plane: [8, 4.5], olive: [3.4, 3], laurel: [3.4, 2], fig: [3, 2.8], oleander: [1.5, 1.4], reeds: [1.3, 1] };
const NURSERY = [];
SPECIES.forEach((s, i) => {
  const [h, r] = CROWN[s], z = -15 * i;
  NURSERY.push({ name: `${s}-near`, cam: [r * 0.7, 1.7, z + r + 3], look: [0, h * 0.85, z] });
  NURSERY.push({ name: `${s}-mid`, cam: [7.5, 1.9, z + r + 9 + h * 0.6], look: [7.5, h * 0.62, z], fov: 75 });
});
NURSERY.push({ name: 'all-mid', cam: [-24, 2, 14], look: [15, 5, -40] }, { name: 'all-far', cam: [-85, 3, 30], look: [15, 6, -45], fov: 45 }, { name: 'against-sun', cam: [15, 1.7, -78], look: [30, 6, -50] },
  { name: 'greenery', cam: [68, 1.7, -4.2], look: [68, 1.5, 0], fov: 75 }, { name: 'hedge-vine', cam: [69, 1.7, -12], look: [70, 1.3, -5], fov: 70 }, { name: 'beds', cam: [68, 1.7, -14.5], look: [68, 0.5, -10], fov: 70 });
/** A place in the city (game metres), looking `angle` degrees round (0 = north) at what is `dist` m off and `up` m high. */
const tree = (name, x, z, angle, dist, up) => { const t = (angle * Math.PI) / 180; return { name, at: [x, z], cam: [0, 1.8, 0], look: [Math.sin(t) * dist, up, -Math.cos(t) * dist] }; };
/** Trees picked by dice from the city's eleven thousand, each seen from the open side of its trunk. */
const CITY = [
  tree('plane-1', -90.6, -890.4, 180, 11.0, 6),
  tree('plane-3', -778.4, 242.1, 180, 11.0, 6),
  tree('plane-4', 521.4, 325.6, 180, 11.0, 6),
  tree('laurel-1', 72.3, -412.2, 180, 7.0, 2.6),
  tree('laurel-2', 297.4, 162.0, 180, 7.0, 2.6),
  tree('laurel-3', 476.9, 258.9, 180, 7.0, 2.6),
  tree('fig-2', 342.8, -612.0, 180, 7.0, 2.6),
  tree('fig-4', 699.8, -548.6, 180, 7.0, 2.6),
  tree('olive-1', 584.4, 101.7, 315, 7.0, 2.6),
  tree('olive-2', -334.2, -23.4, 180, 7.0, 2.6),
  tree('olive-4', -145.7, 15.3, 180, 7.0, 2.6),
  tree('pine-2', 338.3, 325.6, 180, 11.0, 8),
  tree('pine-4', 263.8, 166.0, 203, 11.0, 8),
  tree('pine-5', 128.3, -217.7, 315, 11.0, 8),
  tree('cypress-1', 826.4, -98.8, 180, 7.0, 5),
  tree('cypress-2', 223.1, 354.4, 180, 7.0, 5),
  tree('cypress-5', 381.5, 608.9, 180, 7.0, 5),
  tree('oleander-1', 458.8, -234.7, 203, 7.0, 2.6),
  tree('oleander-3', -102.6, 64.0, 248, 7.0, 2.6),
  tree('reeds-1', -316.2, 418.2, 135, 7.1, 2.6),
];

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = Object.fromEntries(process.argv.slice(2).reduce((a, x, i, all) => (x.startsWith('--') ? [...a, [x.slice(2), all[i + 1] === undefined || all[i + 1].startsWith('--') ? true : all[i + 1]]] : a), []));
const set = args.set ?? 'nursery', re = new RegExp(args.only ?? '.');
const [vw, vh] = String(args.size ?? '1280x720').split('x').map(Number);
const out = resolve(root, args.out ?? '.shots/trees');
mkdirSync(out, { recursive: true });
if (args.spots) CITY.splice(0, 99, ...String(args.spots).split(';').map((s) => { const [n, p] = s.split(':'); const [x, z, a = 0, d = 8, up = 3] = p.split(',').map(Number); return tree(n, x, z, a, d, up); }));
const port = await new Promise((res) => { const s = createNetServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); });
const { createServer } = await import('vite');
const server = await createServer({ root, logLevel: 'error', server: { port, strictPort: true, host: '127.0.0.1', hmr: false, watch: null } });
await server.listen();
const { chromium } = await import('playwright');
const browser = await chromium.launch({ headless: true, args: ['--use-angle=vulkan', '--enable-features=Vulkan', '--enable-gpu', '--ignore-gpu-blocklist'] });
let failed = false;
const run = async (query, views, city) => {
  if (!views.length) return;
  const page = await browser.newPage({ viewport: { width: vw, height: vh } });
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|404/.test(m.text())) { failed = true; console.log(m.text().slice(0, 1500)); } });
  page.on('pageerror', (e) => { failed = true; console.log(`page error: ${e.message}`); });
  await page.goto(`http://127.0.0.1:${port}/?${query}${args.hour ? `&hour=${args.hour}` : '&hour=10'}${args.query ? `&${args.query}` : ''}`);
  await page.waitForFunction(() => window.__skyrome?.ready || window.__skyrome?.error, null, { timeout: 180000, polling: 200 });
  await page.waitForTimeout(1500);
  await page.addStyleTag({ content: '.ui-root{display:none!important}' });
  await page.evaluate(([w, city]) => {
    const g = window.__skyrome.game;
    if (w) g.sky.setWeather(w, 0);
    if (city) { const rig = g.getSystem('cameraRig'); if (rig) g.removeSystem(rig); setInterval(() => { for (const a of g.actors.all()) a.root.scale.setScalar(1e-4); }, 100); }
  }, [args.weather ?? null, city]);
  for (const v of views) {
    await page.evaluate(async ([v, city]) => {
      const g = window.__skyrome.game;
      if (!city) return window.__trees.cam(v.cam, v.look, v.fov ?? 60);
      const p = g.player;
      if (Math.hypot(p.position.x - v.at[0], p.position.z - v.at[1]) > 0.5) {
        p.teleport({ x: v.at[0], y: g.heightmap.heightAt(v.at[0], v.at[1]) + 0.3, z: v.at[1] }, 0);
        await new Promise((r) => setTimeout(r, 2500));
      }
      const y = g.heightmap.heightAt(v.at[0], v.at[1]);
      g.camera.position.set(v.at[0] + v.cam[0], y + v.cam[1], v.at[1] + v.cam[2]);
      g.camera.lookAt(v.at[0] + v.look[0], y + v.look[1], v.at[1] + v.look[2]);
      g.camera.updateMatrixWorld(true);
      g.world?.refreshAll?.();
    }, [v, city]);
    await page.waitForTimeout(700);
    const s = await page.evaluate(() => window.__skyrome.game.stats);
    await page.screenshot({ path: join(out, `${v.name}.png`) });
    console.log(`${v.name}: ${s.drawCalls} draws, ${(s.triangles / 1e3).toFixed(0)} k triangles`);
  }
  if (!city) console.log(JSON.stringify(await page.evaluate(() => window.__trees.tris())));
  await page.close();
};
try {
  await Promise.all([
    set !== 'city' && run('scene=trees', NURSERY.filter((v) => re.test(v.name)), false),
    set !== 'nursery' && run('at=rostra&quick=1', CITY.filter((v) => re.test(v.name)), true),
  ]);
} catch (e) { failed = true; console.log(`FAILED: ${e.message}`); }
await browser.close();
await server.close();
process.exit(failed ? 1 : 0);
