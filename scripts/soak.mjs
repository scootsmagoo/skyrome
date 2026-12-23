#!/usr/bin/env node
/**
 * AC-20 soak: the game runs for N minutes (default 30) with a bot playing it — wandering to
 * random reachable places, fighting a mugger every few minutes, quicksaving and loading — and
 * must not crash, log errors, or keep growing its memory (< 100 MB after a 5-minute warm-up).
 *
 *   node scripts/soak.mjs [--minutes 30] [--warmup 5] [--home 90] [--stuck stuck.json] [--die-every 0] [--arrest]
 *
 * The bot survives dying: it notices the player is dead (the muggers it fights are real), logs
 * it, and recovers within a tenth of a second, before the game's own 3 s death flow can put up
 * its "Mortuus es" box: the Aesculapian rescue (heal, fifth of the purse, wake on the Tiber
 * Island), then a teleport back to where the run started so the next trips go on as before. If
 * that box is up anyway (a death during a load), it presses Load/Yes. --die-every M kills the
 * player every M minutes to exercise this (default 0 = off).
 *
 * The bot answers what opens over the game: a guard's arrest talk (its swings land on bystanders;
 * it pays, or resists when the purse is empty), any other talk or box (logged by id, then closed).
 * Until December 2026 it answered nothing: the talk paused the game for the rest of the run, the
 * deaths and rescues went on counting, and the run passed (14 of 70 nights). So a run now also fails when the bot
 * stands frozen for two minutes or the game is paused for more than 6 s in two of its minutes.
 *
 * --arrest commits a crime beside a guard at the start, to exercise the arrest talk.
 *
 * --home R keeps the bot's goals within R m of where it started (separates leaks from the city
 * streaming in new districts).
 *
 * --stuck FILE writes the NPC unstick log (position, district, edge ahead).
 *
 * Each minute's frame rate is the mean and the lowest second of that minute, measured in the page
 * (never next to the forced garbage collection of the memory sample, which stalls it). "gave up" counts the
 * bot's own abandoned trips; NPCs that had to be freed are counted in the "NPC unsticks" report.
 *
 * Chromium only (performance.memory). Prints a sample every minute, the NPC stuck report and a verdict.
 */
import { createServer as createNetServer } from 'node:net';
import { writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = parseArgs(process.argv.slice(2));
const minutes = Number(args.minutes ?? 30);
const warmup = Number(args.warmup ?? 5);
const home = Number(args.home ?? 0);
const dieEvery = Number(args['die-every'] ?? 0);
const arrest = Boolean(args.arrest);

const { createServer } = await import('vite');
const port = await freePort();
const server = await createServer({ root, logLevel: 'error', server: { port, strictPort: true, host: '127.0.0.1', hmr: false, watch: null } });
await server.listen();
const { chromium } = await import('playwright');
const browser = await chromium.launch({ headless: true, args: [...(process.platform === 'darwin' ? ['--use-angle=metal'] : ['--use-angle=vulkan', '--enable-features=Vulkan']), '--enable-gpu', '--ignore-gpu-blocklist', '--enable-precise-memory-info'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', (e) => errors.push(`[pageerror] ${String(e?.message ?? e)}`));
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(`[console] ${m.text()}`);
  else if (m.text().startsWith('[soak]')) console.log(m.text());
});
const cdp = await page.context().newCDPSession(page);
let crashed = false;
page.on('crash', () => (crashed = true));

const t0 = Date.now();
await page.goto(`http://127.0.0.1:${port}/?scene=rome&at=rostra&hour=10`, { waitUntil: 'load' });
await page.waitForFunction(() => window.__skyrome?.ready, null, { timeout: 120000, polling: 200 });
console.log(`booted in ${((Date.now() - t0) / 1000).toFixed(0)} s`);

// The bot, in the page.
await page.evaluate(([home, dieEvery, arrest]) => {
  const game = window.__skyrome.game;
  const p = game.player;
  const s = (window.__soak = { trips: 0, fights: 0, saves: 0, loads: 0, gaveUp: 0, gaveUpAt: {}, talks: {}, pausedMs: 0, walked: 0, deaths: 0, recovered: 0, deathLog: [] });
  const t00 = performance.now();
  let goal = null;
  let since = performance.now();
  let lastFight = performance.now();
  let lastSave = performance.now();
  let lastPos = p.position.clone();
  let still = 0;
  const start = p.position.clone();
  const startYaw = p.yaw;
  let lastDie = performance.now();
  const pick = () => {
    const g = game.population?.nav?.grid;
    for (let i = 0; i < 20; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 25 + Math.random() * 60;
      const o = home ? start : p.position;
      const x = o.x + Math.cos(a) * (home ? Math.random() * home : r);
      const z = o.z + Math.sin(a) * (home ? Math.random() * home : r);
      const c = g?.nearestWalkable(x, z, 6, { x: 0, z: 0 }, true);
      if (c) return c;
    }
    return { x: p.position.x + 20, z: p.position.z };
  };
  let waitForGuard = 0;
  if (arrest) {
    waitForGuard = performance.now() + 20000;
    // --arrest: a crime with a guard at hand, right at the start (the case that froze the old soak).
    const pop = game.population;
    const guard = pop.near(p.position, 400, (n) => pop.isGuard(n) && !n.dead)[0];
    game.crime.commit('vis', { witnessed: ['soak-a', 'soak-b'], victimId: 'soak-a', district: game.locations?.current?.()?.id });
    if (guard) p.teleport(p.position.clone().set(guard.position.x + 4, guard.position.y + 0.1, guard.position.z), 0);
  }
  // The frame rate second by second, drained by each minute's sample. The seconds around the sample
  // are left out: its forced garbage collection stalls the page.
  s.secs = [];
  s.quietUntil = 0;
  setInterval(() => {
    if (!game.paused && performance.now() > s.quietUntil && game.stats.fps) s.secs.push(game.stats.fps);
  }, 1000);
  // Whatever opens over the game gets an answer, with the keys a player has: a paused game tests nothing.
  const key = (code) => {
    const target = document.activeElement ?? document.body;
    for (const type of ['keydown', 'keyup']) target.dispatchEvent(new KeyboardEvent(type, { code, key: code.replace('Digit', ''), bubbles: true, cancelable: true }));
  };
  let open = null;
  let picks = 0;
  let answeredAt = 0;
  const answer = (now) => {
    const top = game.ui?.top ?? null;
    if (top !== open) {
      open = top;
      picks = 0;
      if (top) {
        s.talks[top.id] = (s.talks[top.id] ?? 0) + 1;
        console.log(`[soak] ${top.id} opened at ${p.position.toArray().map(Math.round).join(',')}: ${(top.view?.line?.text ?? '').slice(0, 90)}`);
      }
    }
    if (!top || now - answeredAt < 500) return;
    answeredAt = now;
    if (top.id !== 'dialogue') return key('Escape');
    const choices = top.view?.choices ?? [];
    if (!choices.length) return key('Space');
    // The first choice open to him (pay the fine); if the talk goes round in circles, the last (resist).
    const can = choices.map((c, i) => (c.disabled ? -1 : i)).filter((i) => i >= 0);
    if (picks++ > 8 || !can.length) return key('Tab');
    key(`Digit${(picks > 4 ? can[can.length - 1] : can[0]) + 1}`);
  };
  let lastTick = performance.now();
  game.input.simulate('KeyW', true);
  setInterval(() => {
    const now = performance.now();
    if (game.paused) s.pausedMs += now - lastTick;
    lastTick = now;
    // Death: log, recover, carry on. (The mugger fight below can kill the player for real.)
    const vit = p.sheet.vitals;
    if (dieEvery && now - lastDie > dieEvery * 60000 && !vit.dead && game.flow?.state === 'playing') {
      lastDie = now;
      vit.damage(1e9, 'soak-test');
    }
    if (vit.dead) {
      const at = p.position.toArray().map(Math.round).join(',');
      // Only reached while the player is dead, so this is the death box ('Mortuus es'), not any confirm.
      const box = document.querySelector('.confirm-btns button');
      if (box) {
        // The death box is up (the flow got there first): Load, or Title when there is no save.
        s.deaths++;
        s.recovered++;
        box.click();
        s.deathLog.push({ min: Math.round((now - t00) / 600) / 100, at, how: 'box:' + box.textContent });
      } else if (game.flow?.state === 'playing' && game.combat?.rescue) {
        s.deaths++;
        game.combat.rescue();
        game.input.simulate('KeyF', false);
        if (home) p.teleport(start, startYaw);
        goal = null;
        still = 0;
        s.recovered++;
        s.deathLog.push({ min: Math.round((now - t00) / 600) / 100, at, how: 'rescue' });
        console.log(`[soak] player died at ${at}; rescued (${s.deaths} so far)`);
      }
      return;
    }
    if (game.flow && game.flow.state !== 'playing') return; // loading, spawning: nothing to steer
    answer(now);
    if (game.paused) return;
    if (now < waitForGuard && !s.talks.dialogue) return void game.input.simulate('KeyW', false); // --arrest: stand and be caught
    // A fight every ~3 minutes: a mugger right ahead, fought with F until it drops.
    const foe = game.combat?.core.get('soak-foe');
    // (a foe who fled far or yielded is done with: chasing him forever stalled the bot, playtest 2026-10-14)
    const foeOn = foe && foe.active && foe.status === 'active' && Math.hypot(foe.position.x - p.position.x, foe.position.y - p.position.y, foe.position.z - p.position.z) < 20 && now - lastFight < 60000;
    if (foeOn) {
      p.yaw = Math.atan2(-(foe.position.x - p.position.x), -(foe.position.z - p.position.z));
      game.input.simulate('KeyF', true);
      setTimeout(() => game.input.simulate('KeyF', false), 60);
      return;
    }
    if (now - lastFight > 180000 && game.combat) {
      lastFight = now;
      s.fights++;
      // On walkable ground: three metres ahead blindly was sometimes inside a building, and he fell through the world.
      const w = game.population?.nav?.grid?.nearestWalkable(p.position.x + Math.sin(p.heading) * 3, p.position.z + Math.cos(p.heading) * 3, 6, { x: 0, z: 0 }, true) ?? p.position;
      const f = { x: w.x, y: (game.physics.groundHeight(w.x, w.z, p.position.y + 2, 6) ?? p.position.y) + 0.05, z: w.z };
      game.combat.spawnEnemy('grassator', f, { id: 'soak-foe', engage: true });
      return;
    }
    // Quicksave now and then, and load it back once in a while.
    if (now - lastSave > 240000) {
      lastSave = now;
      s.saves++;
      void game.rpg.save.quicksave();
      if (s.saves % 2 === 0) setTimeout(() => game.flow.loadSlot('quick').then((ok) => ok && s.loads++), 3000);
    }
    // Wander: a new reachable goal when there, after 40 s, or when going nowhere.
    const moved = Math.hypot(p.position.x - lastPos.x, p.position.z - lastPos.z);
    lastPos = p.position.clone();
    s.walked += Math.min(moved, 5); // (a teleport is not walking)
    still = moved < 0.05 ? still + 1 : 0;
    if (!goal || Math.hypot(goal.x - p.position.x, goal.z - p.position.z) < 3 || now - since > 40000 || still > 40) {
      if (goal && still > 40) {
        s.gaveUp++;
        const at = p.position.toArray().map(Math.round).join(',');
        s.gaveUpAt[at] = (s.gaveUpAt[at] ?? 0) + 1;
      }
      goal = pick();
      since = now;
      still = 0;
      s.trips++;
    }
    // W again every tick: a death, a rescue or a load resets the held keys (Input.reset), and a bot
    // that pressed W once at the start stood still from then on (playtest 2026-10-14).
    game.input.simulate('KeyW', true);
    const path = game.population?.nav?.findPath(p.position.x, p.position.z, goal.x, goal.z);
    const c = Array.isArray(path) ? (path.find((q) => Math.hypot(q.x - p.position.x, q.z - p.position.z) > 1.2) ?? goal) : goal;
    p.yaw = Math.atan2(-(c.x - p.position.x), -(c.z - p.position.z));
  }, 100);
}, [home, dieEvery, arrest]);

const samples = [];
const sample = async () => {
  if (crashed) return null;
  try {
    // The minute's frame rate and pauses, before the collection below stalls the page.
    const minute = await page.evaluate(() => {
      const s = window.__soak;
      const f = s.secs.splice(0).sort((a, b) => a - b);
      const out = { fps: f.length ? Math.round(f.reduce((a, b) => a + b, 0) / f.length) : 0, low: Math.round(f[0] ?? 0), pausedMs: s.pausedMs, walked: Math.round(s.walked) };
      s.pausedMs = 0;
      s.walked = 0;
      s.quietUntil = performance.now() + 3000;
      return out;
    });
    // A full collection first, through DevTools: otherwise the heap swings ±50 MB with garbage.
    await cdp.send('HeapProfiler.collectGarbage');
    const state = await page.evaluate(() => {
      const g = window.__skyrome.game;
      const info = g.renderer.info.memory;
      let objects = 0;
      g.scene.traverse(() => objects++);
      const count = { geo: info.geometries, tex: info.textures, objects, colliders: g.physics.world.colliders.len(), actors: g.combat?.core.list.length ?? null };
      return { count, heap: Math.round(performance.memory.usedJSHeapSize / 1048576), soak: { ...window.__soak }, pos: g.player.position.toArray().map(Math.round), hp: Math.round(g.player.sheet.vitals.health.current) };
    });
    return { ...state, ...minute };
  } catch {
    return null;
  }
};
for (let m = 1; m <= minutes; m++) {
  await page.waitForTimeout(60000);
  const s = await sample();
  if (!s) {
    console.log(`minute ${m}: the page is gone (crashed: ${crashed})`);
    break;
  }
  samples.push({ m, ...s });
  console.log(`minute ${String(m).padStart(2)}: heap ${s.heap} MB · ${s.fps} fps (lowest second ${s.low}) · trips ${s.soak.trips} (bot gave up ${s.soak.gaveUp}) · walked ${s.walked} m · paused ${(s.pausedMs / 1000).toFixed(0)} s · fights ${s.soak.fights} · saves ${s.soak.saves} loads ${s.soak.loads} · deaths ${s.soak.deaths} (recovered ${s.soak.recovered}) · at ${s.pos.join(',')} · hp ${s.hp} · ${JSON.stringify(s.count)}`);
}
// NPC stuck report (NpcManager.stuckLog, one entry per unstick): where and against what.
let stuck = null;
if (!crashed) {
  try {
    stuck = await page.evaluate(() => {
      const m = window.__skyrome.game.population;
      return m ? { total: m.stats.unstuck, log: m.stuckLog } : null;
    });
  } catch {}
}
await browser.close();
await server.close();
if (stuck) {
  const by = (f) => { const o = {}; for (const r of stuck.log) { const k = f(r); o[k] = (o[k] ?? 0) + 1; } return Object.entries(o).sort((a, b) => b[1] - a[1]); };
  const bucket = (r) => (r.rise === null ? 'no floor ahead' : r.rise > 0.3 ? 'rise > 0.30' : r.rise > 0.09 ? 'rise 0.09-0.30' : r.rise < -0.3 ? 'drop > 0.30' : 'flat');
  console.log(`NPC unsticks: ${stuck.total} total (${stuck.log.length} logged, ${(stuck.total / minutes).toFixed(1)} per minute)`);
  console.log('  by district:', by((r) => r.district).slice(0, 8).map(([k, v]) => `${k} ${v}`).join(', '));
  console.log('  by edge:', by(bucket).map(([k, v]) => `${k} ${v}`).join(', '));
  console.log('  planner said the step ahead was fine:', by((r) => String(r.planned)).map(([k, v]) => `${k} ${v}`).join(', '));
  console.log('  wall at knee height ahead:', stuck.log.filter((r) => r.wall[1] !== null).length, ' in view:', stuck.log.filter((r) => r.seen).length);
  if (args.stuck) writeFileSync(resolve(root, String(args.stuck)), JSON.stringify(stuck, null, 1));
}

// Median of three minutes at each end: one sample can catch a burst of streaming.
const median3 = (at) => {
  const i = Math.max(0, Math.min(samples.length - 3, at));
  const h = samples.slice(i, i + 3).map((s) => s.heap).sort((a, b) => a - b);
  return { m: samples[i]?.m, heap: h[Math.floor(h.length / 2)] };
};
const warm = samples.length ? median3(samples.findIndex((s) => s.m === warmup)) : null;
const last = samples.length ? median3(samples.length - 3) : null;
const growth = warm && last ? last.heap - warm.heap : NaN;
// Was the game really played? A frozen bot or a paused game makes every other number here worthless.
let frozen = null;
for (let i = 1; i < samples.length; i++) if (samples[i].walked < 5 && samples[i - 1].walked < 5) frozen ??= samples[i - 1].m;
const pausedMinutes = samples.filter((s) => s.pausedMs > 6000).map((s) => s.m);
const played = frozen === null && pausedMinutes.length < 2;
const talks = Object.entries(samples.at(-1)?.soak.talks ?? {}).map(([k, v]) => `${k} ${v}`).join(', ');
console.log(`opened over the game: ${talks || 'nothing'} · minutes mostly paused: ${pausedMinutes.join(', ') || 'none'} · bot frozen from minute: ${frozen ?? 'never'}`);
const caught = Object.entries(samples.at(-1)?.soak.gaveUpAt ?? {}).sort((a, b) => b[1] - a[1]).slice(0, 6);
if (caught.length) console.log(`where the bot gave up most: ${caught.map(([k, v]) => `${k} (${v})`).join(' · ')}`);
const slow = [...samples].sort((a, b) => a.fps - b.fps)[0];
if (slow) console.log(`slowest minute: ${slow.m} at ${slow.fps} fps (lowest second ${slow.low}), at ${slow.pos.join(',')}`);
const ok = !crashed && samples.length === minutes && growth < 100 && errors.length === 0 && played;
console.log(`\n${ok ? 'PASS' : 'FAIL'}  ${minutes} min · crashed ${crashed} · median heap ${warm?.heap} MB from minute ${warm?.m} → ${last?.heap} MB from minute ${last?.m} (growth ${growth} MB, limit 100) · errors ${errors.length} · really played ${played}`);
if (errors.length) console.log(`  first errors:\n  ${[...new Set(errors)].slice(0, 8).join('\n  ')}`);
process.exit(ok ? 0 : 1);

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) continue;
    const key = a.slice(2);
    const next = argv[i + 1];
    if (next === undefined || next.startsWith('--')) out[key] = true;
    else { out[key] = next; i++; }
  }
  return out;
}

function freePort() {
  return new Promise((res, rej) => {
    const s = createNetServer();
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => res(port));
    });
    s.on('error', rej);
  });
}
