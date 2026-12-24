#!/usr/bin/env node
/**
 * What a phone's browser would hold in memory: production builds in Playwright's WebKit (JavaScriptCore and WebKit's own
 * allocators, as on an iPhone), told that the machine has 3 GB, while loading and then while walking a fixed way through
 * the city. The page process is read from /proc/<pid>/smaps (Linux only) four times a second and split by who holds it.
 *
 *   node scripts/phone-memory.mjs --dist .cache/dist-a,.cache/dist-b [--rounds 2] [--minutes 3] [--query "lite=..." | --queries "a=1|b=2"]
 *                                 [--route tour|long] [--speed 9] [--draw] [--gc] [--json out.json] [--shot dir] [--trace]
 *
 * --dist     built copies of the game (npx vite build --outDir ...), run in turn; the order turns round each round
 * --minutes  minutes of the game's own time on the way
 * --draw     really draw: without it the draw calls are skipped (everything is still built, compiled and uploaded), since the
 *            software renderer takes ten minutes over a boot and its own memory is not the page's
 * --gc       also what JavaScriptCore itself counts as alive, from its log: it collects when its count has grown by a share
 * --route    tour: Forum, Subura, Quirinal, Esquiline, Colosseum, Forum; long: the same twice and out to the Aventine
 *
 * The Low tier is asked for in the address, as a phone gets it by itself: a browser that is driven keeps the defaults (High).
 *
 * Printed, in MB (docs/research/mobile-crash-2026-10.md says how far each can be trusted):
 *   js        [anon:WKFastMalloc]: WebKit's allocator (JS objects, DOM, decoded audio)
 *   arrays    [anon:JSGigacage]: typed arrays and WASM memory
 *   other     every other private page of the process but the next (JIT code, stacks, libraries' data)
 *   driver    [heap]: glibc malloc (all of it: big blocks and threads are told to stay there), here mostly the software GL driver; on an iPhone that is another process, so it is
 *             left out of `page`
 *   page      js + arrays + other: what would count against the tab
 *   gpu       bytes asked of WebGL (buffers + textures + renderbuffers), counted at the calls: the other process's share
 */
import http from 'node:http';
import { readFile, stat, mkdir } from 'node:fs/promises';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';

const args = Object.fromEntries(process.argv.slice(2).reduce((a, x, i, all) => (x.startsWith('--') ? [...a, [x.slice(2), all[i + 1] === undefined || all[i + 1].startsWith('--') ? true : all[i + 1]]] : a), []));
if (typeof args.dist !== 'string') throw new Error('--dist is needed: a built copy of the game, or several with commas');
// The engine's log comes through Playwright's own, on stderr (read before Playwright is loaded).
let hear = null;
if (args.gc) {
  process.env.DEBUG = 'pw:browser';
  const say = process.stderr.write.bind(process.stderr);
  process.stderr.write = (m, ...a) => (String(m).includes('pw:browser') ? (hear?.(String(m)), true) : say(m, ...a));
}
const { webkit, devices } = await import('playwright');
const minutes = Number(args.minutes ?? 3), rounds = Number(args.rounds ?? 1), speed = Number(args.speed ?? 9);
const TOUR = [[26, 0], [60, 5], [150, -60], [271, -165], [290, -260], [260, -420], [330, -400], [480, -330], [620, -230], [760, -150], [700, -40], [560, 80], [460, 150], [330, 110], [180, 50], [60, 5]];
const ROUTE = args.route === 'long' ? [...TOUR, [-40, 180], [-60, 420], [120, 560], [318, 588], [330, 300], ...TOUR.slice(2)] : TOUR;
const queries = typeof args.queries === 'string' ? args.queries.split('|') : [null]; // several addresses in one go
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const MARK = `SKYROME_PHONE_${process.pid}`;

const serve = (dir) =>
  new Promise((res) => {
    const s = http.createServer(async (q, a) => {
      try {
        let p = join(dir, decodeURIComponent(new URL(q.url, 'http://x').pathname));
        if ((await stat(p)).isDirectory()) p = join(p, 'index.html');
        const b = await readFile(p);
        a.writeHead(200, { 'content-type': TYPES[extname(p)] ?? 'application/octet-stream', 'content-length': b.length });
        a.end(b);
      } catch {
        a.writeHead(404);
        a.end();
      }
    });
    s.listen(0, '127.0.0.1', () => res(s));
  });

/** The page's process: ours (by a mark in its environment), WebKit's web process, the biggest if there are more. */
function pageProcess(mark) {
  let best = null, most = 0;
  for (const pid of readdirSync('/proc')) {
    if (!/^\d+$/.test(pid)) continue;
    try {
      if (!/WebProcess/.test(readFileSync(`/proc/${pid}/cmdline`, 'utf8')) || !readFileSync(`/proc/${pid}/environ`, 'utf8').includes(mark)) continue;
      const rss = Number(readFileSync(`/proc/${pid}/statm`, 'utf8').split(' ')[1]);
      if (rss > most) [best, most] = [pid, rss];
    } catch { /* gone, or not ours */ }
  }
  return best;
}

function split(pid) {
  const out = { js: 0, arrays: 0, other: 0, driver: 0, page: 0 };
  let name = '';
  for (const line of readFileSync(`/proc/${pid}/smaps`, 'utf8').split('\n')) {
    const head = /^[0-9a-f]+-[0-9a-f]+ \S+ \S+ \S+ \d+\s*(.*)$/.exec(line);
    if (head) name = head[1];
    else if (line.startsWith('Private_Dirty:') || line.startsWith('Swap:')) {
      const mb = Number(line.split(/\s+/)[1]) / 1024;
      out[name === '[heap]' ? 'driver' : name.includes('WKFastMalloc') ? 'js' : name.includes('JSGigacage') ? 'arrays' : 'other'] += mb;
      if (args.trace && name) (out.names ??= {})[name] = (out.names[name] ?? 0) + mb;
    }
  }
  out.page = out.js + out.arrays + out.other;
  return out;
}

/** Counts the bytes WebGL is asked to hold. Runs in the page before the game. */
function countGl() {
  const P = WebGL2RenderingContext.prototype, M = (window.__gl = { buffers: 0, textures: 0, peak: 0, kinds: {} });
  const size = new WeakMap(), bound = new Map(), elem = new WeakMap();
  let vao = null, unit = 0;
  const wrap = (k, f) => { const old = P[k]; P[k] = function (...a) { const r = old.apply(this, a); f.call(this, a, r); return r; }; };
  const label = new WeakMap();
  const set = (o, n, kind, what) => {
    if (!o) return;
    const was = label.get(o);
    if (was) M.kinds[was] -= size.get(o) ?? 0;
    if (what) { label.set(o, what); M.kinds[what] = (M.kinds[what] ?? 0) + n; }
    M[kind] += n - (size.get(o) ?? 0);
    size.set(o, n);
    M.peak = Math.max(M.peak, M.buffers + M.textures);
  };
  const BPP = { 0x8058: 4, 0x8c43: 4, 0x881a: 8, 0x8814: 16, 0x8c3a: 4, 0x8229: 1, 0x822b: 2, 0x822d: 2, 0x822f: 4, 0x8230: 8, 0x822e: 4, 0x81a5: 2, 0x81a6: 4, 0x8cac: 4, 0x88f0: 4, 0x8cad: 8, 0x8f9b: 4, 0x8051: 3, 0x8056: 2, 0x8d62: 2, 0x8c3d: 4 };
  const BLOCK = (f) => (f === 0x9274 || f === 0x9275 || f === 0x9270 || f === 0x83f0 || f === 0x83f1 || f === 0x8c4d ? 0.5 : 1);
  wrap('bindVertexArray', ([v]) => { vao = v; });
  wrap('bindBuffer', function ([t, b]) { if (t === 34963 && vao) elem.set(vao, b); else bound.set(t, b); });
  wrap('bufferData', ([t, d]) => set(t === 34963 && vao ? elem.get(vao) : bound.get(t), typeof d === 'number' ? d : (d?.byteLength ?? 0), 'buffers'));
  wrap('deleteBuffer', ([b]) => { if (b) set(b, 0, 'buffers'); });
  wrap('activeTexture', ([u]) => { unit = u; });
  wrap('bindTexture', ([t, x]) => { bound.set(`${unit}:${t >= 0x8515 && t <= 0x851a ? 0x8513 : t}`, x); });
  const tex = (t) => bound.get(`${unit}:${t >= 0x8515 && t <= 0x851a ? 0x8513 : t}`);
  const mips = (l, w, h, d = 1) => { let n = 0; for (let i = 0; i < l; i++) n += Math.max(1, w >> i) * Math.max(1, h >> i) * d; return n; };
  const bpp = (f) => BPP[f] ?? BLOCK(f);
  wrap('texStorage2D', ([t, l, f, w, h]) => set(tex(t), mips(l, w, h) * bpp(f) * (t === 0x8513 ? 6 : 1), 'textures', `${w}x${h} ${f.toString(16)}`));
  wrap('texStorage3D', ([t, l, f, w, h, d]) => set(tex(t), mips(l, w, h, d) * bpp(f), 'textures', `${w}x${h}x${d} ${f.toString(16)}`));
  wrap('texImage2D', (a) => { if (a.length >= 9 && a[1] === 0) set(tex(a[0]), a[3] * a[4] * bpp(a[2]) * (a[0] === 0x0de1 ? 1 : 6), 'textures', `${a[3]}x${a[4]} ${a[2].toString(16)}`); });
  wrap('deleteTexture', ([x]) => { if (x) set(x, 0, 'textures'); });
  wrap('bindRenderbuffer', ([, r]) => { bound.set('rb', r); });
  wrap('renderbufferStorage', ([, f, w, h]) => set(bound.get('rb'), w * h * bpp(f), 'textures', `rb ${w}x${h} ${f.toString(16)}`));
  wrap('renderbufferStorageMultisample', ([, s, f, w, h]) => set(bound.get('rb'), w * h * bpp(f) * Math.max(1, s), 'textures', `rb${s} ${w}x${h} ${f.toString(16)}`));
  wrap('deleteRenderbuffer', ([r]) => { if (r) set(r, 0, 'textures'); });
}

/** What the loading screen said, and when. */
function noteSteps() {
  const S = (window.__steps = []);
  let was = '';
  new MutationObserver(() => {
    const t = document.querySelector('.ld-label')?.textContent?.trim();
    if (t && t !== was) S.push([Date.now(), (was = t)]);
  }).observe(document, { subtree: true, childList: true, characterData: true });
}

/** With --gc: the things JavaScriptCore counts at their full size beside its objects (canvases, decoded sound, bitmaps, WASM memory), and its own total. */
function noteHeld() {
  const held = { canvas: [], audio: [], bitmap: [], image: [], wasm: [] };
  const H = (window.__held = { log: [], held });
  const keep = (k, o) => (held[k].push(new WeakRef(o)), o);
  const make = Document.prototype.createElement;
  Document.prototype.createElement = function (n, ...a) { const e = make.call(this, n, ...a); if (String(n).toLowerCase() === 'canvas') keep('canvas', e); return e; };
  const after = (o, k, kind) => { const f = o?.[k]; if (f) o[k] = function (...a) { const r = f.apply(this, a); if (r?.then) return r.then((v) => keep(kind, v)); return keep(kind, r); }; };
  after(window, 'createImageBitmap', 'bitmap');
  after(CanvasRenderingContext2D.prototype, 'getImageData', 'image');
  after(window.BaseAudioContext?.prototype, 'createBuffer', 'audio');
  after(window.BaseAudioContext?.prototype, 'decodeAudioData', 'audio');
  const inst = WebAssembly.instantiate;
  WebAssembly.instantiate = async function (...a) { const r = await inst.apply(this, a); for (const e of Object.values((r.instance ?? r).exports)) if (e instanceof WebAssembly.Memory) keep('wasm', e); return r; };
  const size = { canvas: (c) => c.width * c.height * 4, audio: (b) => b.length * b.numberOfChannels * 4, bitmap: (b) => b.width * b.height * 4, image: (d) => d.width * d.height * 4, wasm: (m) => m.buffer.byteLength };
  H.now = () => Object.fromEntries(Object.entries(held).map(([k, l]) => { let n = 0, b = 0; for (const r of l) { const o = r.deref(); if (o) { n++; b += size[k](o); } } return [k, [n, Math.round(b / 1048576)]]; }));
  setInterval(() => H.log.push([Date.now(), H.now()]), 500);
}

/** Draw calls that draw nothing. */
function skipDraws() {
  const P = WebGL2RenderingContext.prototype;
  for (const k of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced', 'drawRangeElements']) P[k] = () => {};
  const get = P.getExtension;
  P.getExtension = function (n) {
    const e = get.call(this, n);
    if (e && n === 'WEBGL_multi_draw') for (const k of ['multiDrawArraysWEBGL', 'multiDrawElementsWEBGL', 'multiDrawArraysInstancedWEBGL', 'multiDrawElementsInstancedWEBGL']) e[k] = () => {};
    return e;
  };
}

/** Moves the player along the way at a steady pace in the game's time, over the ground, through whatever stands there. */
function walkOn({ route, speed, seconds }) {
  const game = window.__skyrome.game, p = game.player;
  const step = Object.getPrototypeOf(Object.getPrototypeOf(p)).teleport; // the actor's own: the player's builds the whole place at once
  const W = (window.__walk = { t: 0, m: 0, frames: 0, done: false, crowd: 0 });
  let k = 0, x = route[0][0], z = route[0][1], last = game.elapsed;
  const tick = () => {
    const dt = Math.max(0, game.elapsed - last);
    last = game.elapsed;
    let go = speed * dt;
    while (go > 0) {
      const [tx, tz] = route[(k + 1) % route.length], d = Math.hypot(tx - x, tz - z);
      if (d <= go) { x = tx; z = tz; go -= d; k = (k + 1) % route.length; continue; }
      x += ((tx - x) / d) * go; z += ((tz - z) / d) * go; go = 0;
      p.yaw = Math.atan2(-(tx - x), -(tz - z));
    }
    W.t += dt; W.m += speed * dt; W.frames++;
    step.call(p, { x, y: game.heightmap.heightAt(x, z) + 0.15, z });
    if (W.t >= seconds) W.done = true;
    else requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

const all = [];
const dists = args.dist.split(',');
for (let r = 0; r < rounds; r++)
  for (const dist of r % 2 ? [...dists].reverse() : dists) for (const q of queries) all.push(await run(dist, r, q ?? args.query ?? ''));
if (args.json) writeFileSync(args.json, JSON.stringify(all));
process.exit(0);

async function run(dist, round, query) {
  const name = dist.split('/').pop(), server = await serve(resolve(dist)), mark = `${MARK}_${all.length}`;
  const gcs = new Map(); // heap -> [[s, MB before, MB after, full?]]
  const heard = new Map();
  hear = (m) => {
    for (const g of m.matchAll(/\[GC<(0x[0-9a-f]+)>: START \w (\d+)kb => (\w+)Collection|=> (\d+)kb, p=/g)) {
      if (g[1]) heard.set('last', [g[1], Number(g[2]) / 1024, g[3] === 'Full']);
      else if (heard.get('last')) { const [h, b, f] = heard.get('last'); heard.delete('last'); if (!gcs.has(h)) gcs.set(h, []); gcs.get(h).push([(Date.now() - t0) / 1000, Math.round(b), Math.round(Number(g[4]) / 1024), f]); }
    }
  };
  const browser = await webkit.launch({ headless: true, env: { ...(args.gc ? { JSC_logGC: '1' } : {}), ...process.env, JSC_forceRAMSize: '3221225472', GLIBC_TUNABLES: 'glibc.malloc.mmap_max=0:glibc.malloc.arena_max=1', SKYROME_MARK: mark } });
  const context = await browser.newContext({ ...devices['iPhone 15 Pro'] });
  const page = await context.newPage();
  const errors = [], samples = [];
  const t0 = Date.now();
  let crashed = false, phase = 'load', stop = false, pid = null;
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)));
  page.on('crash', () => { crashed = true; });
  await page.addInitScript(countGl);
  await page.addInitScript(noteSteps);
  if (args.gc) await page.addInitScript(noteHeld);
  if (!args.draw) await page.addInitScript(skipDraws);
  const sampler = (async () => {
    while (!stop) {
      try {
        pid = pageProcess(mark) ?? pid;
        if (pid) samples.push({ t: (Date.now() - t0) / 1000, phase, ...split(pid) });
        // (a loop that never ends took 64 GB of the machine once: no phone would live to see 8)
        if (pid && samples.at(-1).page > 8192) { errors.push('RUNAWAY: past 8 GB, stopped'); stop = true; await browser.close().catch(() => {}); }
      } catch { /* the process went between two reads */ }
      await new Promise((f) => setTimeout(f, 250));
    }
  })();
  const show = (s) => (s ? `${s.page.toFixed(0).padStart(5)} (js ${s.js.toFixed(0)}, arrays ${s.arrays.toFixed(0)}, other ${s.other.toFixed(0)}; driver ${s.driver.toFixed(0)})` : '-');
  let ready = 0, gl = null, walk = null, steps = [];
  try {
    await page.goto(`http://127.0.0.1:${server.address().port}/?scene=rome&at=rostra&hour=10${/graphics=/.test(query) ? '' : '&graphics=low'}${query ? `&${query}` : ''}`, { timeout: 600000 });
    await page.waitForFunction(() => window.__skyrome?.ready || window.__skyrome?.error, null, { timeout: 900000, polling: 250 });
    ready = (Date.now() - t0) / 1000;
    steps = (await page.evaluate(() => window.__steps)).map(([t, n]) => [(t - t0) / 1000, n]);
    phase = 'settle';
    await page.waitForTimeout(8000);
    phase = 'walk';
    if (minutes > 0) {
      await page.evaluate(walkOn, { route: ROUTE, speed, seconds: minutes * 60 });
      const until = Date.now() + Number(args.limit ?? 20) * 60000;
      while (Date.now() < until) {
        await page.waitForTimeout(3000);
        walk = await page.evaluate(() => ({ ...window.__walk, x: Math.round(window.__skyrome.game.player.position.x), z: Math.round(window.__skyrome.game.player.position.z) }));
        if (samples.length) Object.assign(samples[samples.length - 1], { at: Math.round(walk.t) });
        if (walk.done) break;
      }
    }
    phase = 'end';
    await page.waitForTimeout(5000);
    gl = await page.evaluate(() => { const g = window.__skyrome.game, i = g.renderer.info; return { ...window.__gl, programs: i.programs?.length, textures_: i.memory.textures, geometries: i.memory.geometries, colliders: g.physics.world?.colliders?.len?.() ?? 0, tier: (({ graphics, viewDistance, shadows, crowdDensity }) => `${graphics}, view ${viewDistance}, shadows ${shadows}, crowd ${crowdDensity}`)(g.settings.data) }; });
    if (args.gc) {
      let was = '';
      for (const [t, h] of await page.evaluate(() => window.__held.log)) { const x = JSON.stringify(h); if (x !== was) console.log(`  ${((t - t0) / 1000).toFixed(1)} s: ${(was = x)}`); }
      const step = async (n, f) => {
        await page.evaluate(f);
        for (let i = 0; i < 5; i++) await page.evaluate(() => { let a = []; for (let k = 0; k < 40; k++) a.push(new Uint8Array(4e6).fill(1)); a = null; return new Promise((f) => setTimeout(f, 500)); }); // nothing in the page can ask for a collection: make it due
        console.log(`  after ${n}: ${show(split(pid))}, the engine counts ${[...gcs.values()].sort((a, b) => Math.max(...b.map((g) => g[2])) - Math.max(...a.map((g) => g[2])))[0]?.at(-1)?.[2]}`);
      };
      await step('nothing', () => {});
      await step('the loop stopped', () => { window.requestAnimationFrame = () => 0; });
      await step('the WebGL context lost', () => window.__skyrome.game.renderer.forceContextLoss());
      await step('decoded sound dropped', () => { const a = window.__skyrome.game.audio; for (const k of Object.keys(a ?? {})) if (a[k] instanceof Map) a[k].clear(); });
      await step('2D canvases emptied', () => { for (const r of window.__held.held.canvas) { const c = r.deref(); if (c && c !== window.__skyrome.game.renderer.domElement) c.width = c.height = 0; } });
      await step('the scene dropped', () => { window.__skyrome.game.scene.clear(); });
    }
    if (args.shot) { await mkdir(args.shot, { recursive: true }); await page.screenshot({ path: join(args.shot, `${name}-${round}.png`), timeout: 60000 }).catch(() => {}); }
  } catch (e) { errors.push(String(e).slice(0, 300)); }
  stop = true;
  await sampler;
  await browser.close().catch(() => {});
  server.close();
  const of = (ph) => samples.filter((s) => s.phase === ph);
  const peak = (list) => list.reduce((a, s) => (s.page > (a?.page ?? 0) ? s : a), null);
  const mid = (list) => { const s = [...list].sort((a, b) => a.page - b.page); return s[s.length >> 1]; };
  const w = of('walk'), third = Math.ceil(w.length / 3) || 1;
  console.log(`\n${name} round ${round + 1}${query ? ` ?${query}` : ''}: ready ${ready.toFixed(0)} s${crashed ? ' CRASHED' : ''}${walk ? `, ${walk.m.toFixed(0)} m in ${walk.t.toFixed(0)} s of play, ${walk.frames} frames` : ''}`);
  const top = peak(of('load'));
  console.log(`  peak loading     ${show(top)}${top ? ` at ${top.t.toFixed(0)} s, "${steps.findLast(([t]) => t <= top.t)?.[1] ?? ''}"` : ''}`);
  console.log(`  settled          ${show(mid(of('settle').slice(-12)))}`);
  if (w.length) console.log(`  walking: highest ${show(peak(w))}\n  thirds (middle)  ${[0, 1, 2].map((i) => mid(w.slice(i * third, (i + 1) * third))?.page.toFixed(0)).join(' / ')}`);
  console.log(`  level at the end ${show(mid([...w.slice(-20), ...of('end')]))}`);
  if (gl) console.log(`  gpu ${((gl.buffers + gl.textures) / 1048576).toFixed(0)} (buffers ${(gl.buffers / 1048576).toFixed(0)}, textures ${(gl.textures / 1048576).toFixed(0)}), peak ${(gl.peak / 1048576).toFixed(0)}; ${gl.programs} programs, ${gl.colliders} colliders, ${gl.tier}`);
  if (gl && args.gc) console.log(`  textures by size: ${Object.entries(gl.kinds).filter(([, b]) => b > 2e6).sort((a, b) => b[1] - a[1]).slice(0, 30).map(([k, b]) => `${k} ${Math.round(b / 1048576)}`).join(', ')}`);
  const main = [...gcs.values()].sort((a, b) => Math.max(...b.map((g) => g[1])) - Math.max(...a.map((g) => g[1])))[0];
  if (main) console.log(`  the engine's own count (s: before > after a collection) ${main.filter((g, i) => g[2] > 40 && (i === main.length - 1 || Math.abs(g[2] - (main[i - 1]?.[2] ?? 0)) > 60)).map((g) => `${g[0].toFixed(0)}: ${g[1]} > ${g[2]}`).slice(-22).join(', ')}; ${main.length} collections, ${main.filter((g) => g[3]).length} full`);
  if (args.trace && w.length) console.log(`  other: ${JSON.stringify(Object.entries(peak(w).names).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, v]) => [k, Math.round(v)]))}`);
  for (const e of [...new Set(errors)].slice(0, 5)) console.log(`  ERROR ${e}`);
  return { name, round, query, ready, crashed, walk, gcs: main, gl, errors, steps, samples: samples.map(({ names, ...s }) => s) };
}
