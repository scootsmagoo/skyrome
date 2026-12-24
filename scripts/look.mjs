#!/usr/bin/env node
/**
 * The same views of Rome, every time: fixed cameras by subject, no HUD, for before and after.
 *
 *   node scripts/look.mjs [--group ground,houses,monuments,bodies,clothes] [--only name,name]
 *                         [--out .shots/look] [--query 'graphics=low'] [--size 1280x720] [--list]
 *                         [--hour 22] [--weather rain]   (instead of the views' own)
 *   node scripts/look.mjs --spots "subura:271,-165;capena:318,588" [--roof 45]
 *                         (a survey instead of the views: at each x,z eye level north, east, south
 *                         and west, and one from --roof metres up looking down)
 *
 * One boot per page the groups need (Rome, or the avatar plaza), then every view in turn, each with
 * its hour. Nobody walks through the ground and building views (people are hidden there). Prints
 * draw calls and triangles per view and page errors; exit code 1 on an error.
 * scripts/look-sheet.mjs puts two runs side by side.
 */
import { createServer as createNetServer } from 'node:net';
import { mkdirSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** at: where the player stands (x, z); cam and look: metres from that spot, heights above its ground. */
const VIEWS = [
  // ---- ground: paving, streets, earth and where they meet
  { name: 'forum-paving', group: 'ground', at: [26, 0], cam: [0, 1.7, 0], look: [7, 0, 4], hour: 10 },
  { name: 'forum-floor-far', group: 'ground', at: [26, 0], cam: [-4, 3.2, 0], look: [40, 0, 12], hour: 16 },
  { name: 'subura-street', group: 'ground', at: [271, -165], cam: [0, 1.7, 0], look: [-9, 0, 5], hour: 10 },
  { name: 'subura-edges', group: 'ground', at: [271, -165], cam: [0, 1.7, 0], look: [3, 0, 7], hour: 10 },
  { name: 'subura-cobbles-low', group: 'ground', at: [271, -165], cam: [0, 0.6, 0], look: [-5, 0, -2], hour: 17 },
  { name: 'velabrum-lane', group: 'ground', at: [-47, 200], cam: [0, 1.7, 0], look: [8, 0.2, 3], hour: 10 },
  { name: 'capena-road', group: 'ground', at: [318, 588], cam: [0, 1.7, 0], look: [7, 0, 8], hour: 9 },
  { name: 'colosseum-valley', group: 'ground', at: [330, 154], cam: [0, 1.9, 0], look: [10, 0, 4], hour: 10 },
  // ---- houses: brick, plaster, timber, shutters, doors, roofs
  { name: 'subura-houses', group: 'houses', at: [271, -165], cam: [0, 1.8, 0], look: [6, 3, 12], hour: 10 },
  { name: 'subura-wall-near', group: 'houses', at: [271, -165], cam: [0, 1.8, 0], look: [3, 2.6, -12], hour: 10 },
  { name: 'subura-roofs', group: 'houses', at: [271, -165], cam: [0, 17, 0], look: [14, 8, 24], hour: 15 },
  { name: 'velabrum-houses', group: 'houses', at: [-38.26, 375.76], cam: [0, 14, 0], look: [-28.71, 3, 1.54], hour: 10 },
  { name: 'velabrum-houses-2', group: 'houses', at: [-47, 200], cam: [0, 1.8, 0], look: [8, 3, 3], hour: 15 },
  { name: 'capena-houses', group: 'houses', at: [316, 588], cam: [0, 1.8, 0], look: [-3, 3, 9], hour: 10 },
  // ---- monuments: marble, travertine, tufa, columns, bronze
  { name: 'forum-monuments', group: 'monuments', at: [26, 0], cam: [0, 1.8, 0], look: [20, 5, 12], hour: 10 },
  { name: 'forum-west', group: 'monuments', at: [26, 0], cam: [0, 1.8, 0], look: [-14, 5, 1], hour: 15 },
  { name: 'pacis-colonnade', group: 'monuments', at: [135, -8], cam: [0, 1.8, 0], look: [-9, 3, 7], hour: 10 },
  { name: 'colosseum-wall', group: 'monuments', at: [330, 154], cam: [6, 2.2, 0], look: [16, 9, -14], hour: 10 },
  { name: 'capena-gate', group: 'monuments', at: [314.5, 584], cam: [0, 1.8, 0], look: [-8, 2.6, -8.6], hour: 9 },
  // ---- people: the avatar plaza (scene=avatars), the least dressed, heads, and dressed roles
  { name: 'gladiators', group: 'bodies', page: 'scene=avatars&labels=0&clip=stand', slots: [5, 6, 7, 8] },
  { name: 'faces', group: 'bodies', page: 'scene=avatars&labels=0&clip=stand', heads: [0, 6, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19] },
  { name: 'dressed', group: 'clothes', page: 'scene=avatars&labels=0&clip=stand', slots: [0, 3, 6, 10, 11, 12, 13, 14, 15, 16, 17, 19] },
  { name: 'street-people', group: 'clothes', at: [26, 0], people: 4, hour: 10 },
  // The coarsest body (used from 55 m off), up close.
  { name: 'far-people', group: 'bodies', at: [26, 0], people: 3, lod: 3, hour: 10 },
  { name: 'hero', group: 'clothes', at: [26, 0], hero: true, hour: 10 },
];

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = Object.fromEntries(process.argv.slice(2).reduce((a, x, i, all) => (x.startsWith('--') ? [...a, [x.slice(2), all[i + 1] === undefined || all[i + 1].startsWith('--') ? true : all[i + 1]]] : a), []));
if (args.spots) {
  VIEWS.length = 0;
  for (const spot of String(args.spots).split(';').filter(Boolean)) {
    const [name, xz] = spot.split(':');
    const at = xz.split(',').map(Number);
    const v = { group: 'spots', at, hour: 10 };
    for (const [d, x, z] of [['n', 0, -10], ['e', 10, 0], ['s', 0, 10], ['w', -10, 0]]) VIEWS.push({ ...v, name: `${name}-${d}`, cam: [0, 1.7, 0], look: [x, 1, z] });
    const up = Number(args.roof ?? 45);
    VIEWS.push({ ...v, name: `${name}-up`, cam: [0, up, up * 0.55], look: [0, 0, 0] });
  }
}
const groups = args.group ? String(args.group).split(',') : null;
const only = args.only ? String(args.only).split(',') : null;
const views = VIEWS.filter((v) => (!groups || groups.includes(v.group)) && (!only || only.includes(v.name)));
if (args.list) {
  for (const v of views) console.log(`${v.group.padEnd(10)} ${v.name}`);
  process.exit(0);
}
if (args.hour) for (const v of views) if (v.at) v.hour = Number(args.hour);
if (args.weather) for (const v of views) v.weather = String(args.weather);
const [vw, vh] = String(args.size ?? '1280x720').split('x').map(Number);
const outDir = resolve(root, args.out ?? '.shots/look');
mkdirSync(outDir, { recursive: true });

const port = await new Promise((res) => {
  const s = createNetServer();
  s.listen(0, '127.0.0.1', () => {
    const p = s.address().port;
    s.close(() => res(p));
  });
});
const { createServer } = await import('vite');
const server = await createServer({ root, logLevel: 'error', server: { port, strictPort: true, host: '127.0.0.1', hmr: false, watch: null } });
await server.listen();
const { chromium } = await import('playwright');
const browser = await chromium.launch({ headless: true, args: [...(process.platform === 'darwin' ? ['--use-angle=metal'] : ['--use-angle=vulkan', '--enable-features=Vulkan']), '--enable-gpu', '--ignore-gpu-blocklist'] });
let failed = false;

/** In the page: the camera is ours, the HUD is gone. */
function setup() {
  const game = window.__skyrome.game;
  const css = document.createElement('style');
  css.textContent = '.ui-root{display:none!important}';
  document.head.appendChild(css);
  const rig = game.getSystem('cameraRig');
  if (rig) game.removeSystem(rig);
  const wide = game.camera.fov;
  const cam = (a, b, fov = wide) => {
    game.camera.fov = fov;
    game.camera.updateProjectionMatrix();
    game.camera.position.set(...a);
    game.camera.lookAt(...b);
    game.camera.updateMatrixWorld(true);
    game.world?.refreshAll?.();
    game.invalidate?.();
  };
  const others = () => game.actors.all().filter((a) => a !== game.player && !a.disposed);
  // A long lens (28 degrees), as a portrait is taken: `span` metres of the person fill the picture's height.
  const face = (a, span, midH, turn = 0.35) => {
    const p = a.position;
    const t = a.heading + turn;
    const dist = span / 2 / Math.tan((14 * Math.PI) / 180);
    let y = p.y + midH;
    let head = null;
    if (span < 1) a.root.traverse((o) => (head ??= o.isBone && o.name === 'head' ? o : null));
    const hy = head ? head.getWorldPosition(p.clone()).y + 0.05 : y;
    if (Math.abs(hy - y) < 0.4) y = hy; // some gear carries a 'head' of its own at the feet
    cam([p.x + Math.sin(t) * dist, y, p.z + Math.cos(t) * dist], [p.x, y, p.z], 28);
  };
  const people = (on) => {
    // Shrunk to nothing rather than hidden: the crowd's own culling sets `visible`.
    clearInterval(window.__lookT);
    const set = () => { for (const a of game.actors.all()) a.root.scale.setScalar(on ? 1 : 1e-4); };
    set();
    if (!on) window.__lookT = setInterval(set, 100);
  };
  /** Only this one is drawn, so nobody stands in the way. */
  const solo = (one) => {
    clearInterval(window.__lookT);
    const set = () => { for (const a of game.actors.all()) a.root.scale.setScalar(a === one ? 1 : 1e-4); };
    set();
    window.__lookT = setInterval(set, 100);
  };
  window.__look = { cam, others, face, people, solo };
}

async function boot(page, query) {
  await page.goto(`http://127.0.0.1:${port}/?${query}${args.query ? `&${args.query}` : ''}`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__skyrome?.ready || window.__skyrome?.error, null, { timeout: 120000, polling: 200 });
  await page.waitForTimeout(1500);
  await page.evaluate(setup);
}
const snap = async (page, name) => {
  await page.waitForTimeout(900);
  const s = await page.evaluate(() => window.__skyrome.game.stats);
  await page.screenshot({ path: join(outDir, `${name}.png`) });
  console.log(`${name}: ${s.drawCalls} draws, ${(s.triangles / 1e6).toFixed(2)} M triangles`);
};

const pages = new Map();
for (const v of views) {
  const q = v.page ?? 'at=rostra&quick=1&hour=10';
  if (!pages.has(q)) pages.set(q, []);
  pages.get(q).push(v);
}
await Promise.all(
  [...pages].map(async ([q, list]) => {
    const page = await browser.newPage({ viewport: { width: vw, height: vh } });
    page.on('console', (m) => {
      if (m.type() !== 'error' || !m.text().includes('Shader Error')) return;
      failed = true;
      console.log(`SHADER BROKEN: ${/Material Name: (.*)/.exec(m.text())?.[1] ?? '?'}: ${/^ERROR.*$/m.exec(m.text())?.[0] ?? ''}`);
    });
    page.on('pageerror', (e) => {
      failed = true;
      console.log(`page error: ${e.message}`);
    });
    try {
      await boot(page, q);
      for (const v of list) {
        if (v.at) {
          await page.evaluate(async (v) => {
            const game = window.__skyrome.game;
            game.time.setHour?.(v.hour);
            if (!game.time.setHour) game.console?.exec(`sethour ${v.hour}`);
            if (v.weather) game.sky.setWeather(v.weather, 0);
            const p = game.player;
            if (Math.hypot(p.position.x - v.at[0], p.position.z - v.at[1]) > 0.5) {
              p.teleport({ x: v.at[0], y: (game.heightmap?.heightAt(v.at[0], v.at[1]) ?? 10) + 0.3, z: v.at[1] }, 0);
              await new Promise((r) => setTimeout(r, 2500));
            }
            const g = p.position;
            window.__look.people(!v.cam);
            if (v.cam) window.__look.cam([g.x + v.cam[0], g.y + v.cam[1], g.z + v.cam[2]], [g.x + v.look[0], g.y + v.look[1], g.z + v.look[2]]);
          }, v);
        }
        const shots = v.heads ?? v.slots ?? (v.people ? Array.from({ length: v.people }, (_, i) => i) : v.hero ? [0, 1, 2] : [null]);
        for (const i of shots) {
          if (i !== null) {
            await page.evaluate(([v, i]) => {
              const { others, face, solo } = window.__look;
              const p = window.__skyrome.game.player;
              if (v.hero) solo(p);
              if (v.hero) return i === 0 ? face(p, 2.1, 0.92) : i === 1 ? face(p, 2.1, 0.92, Math.PI + 0.3) : face(p, 0.5, 1.6);
              const list = v.people ? others().sort((a, b) => a.position.distanceTo(p.position) - b.position.distanceTo(p.position)) : others();
              const a = list[i];
              if (!a) return;
              if (v.lod !== undefined) {
                solo(a);
                const real = a.avatar?.real ?? a.real;
                if (!real) throw new Error('no body to set the level of');
                real.updateLod = () => false;
                real.setLod(v.lod);
              }
              if (!v.people) solo(a);
              if (v.heads) face(a, 0.45, 1.6);
              else face(a, 2.1, 0.92);
            }, [v, i]);
          }
          await snap(page, i === null ? v.name : `${v.name}-${i}`);
        }
      }
    } catch (err) {
      failed = true;
      console.log(`FAILED ${q}: ${err.message}`);
    }
    await page.close();
  }),
);
await browser.close();
await server.close();
process.exit(failed ? 1 : 0);
