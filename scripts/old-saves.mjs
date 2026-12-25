#!/usr/bin/env node
/**
 * Do saves made in an older version still work in this one? Two halves:
 *
 *   node scripts/old-saves.mjs --capture <checkout of the older version> --out .cache/old-saves [--minutes 40]
 *     its own golden-path bot plays it, and a save file is written at every quest stage (and once a minute);
 *     then every stage of the chapters and quests the bot does not play is set up from its checkpoint and saved.
 *   node scripts/old-saves.mjs --resume .cache/old-saves [--only mq-05] [--minutes 12]
 *     each file is imported and loaded here, as the menu does it, and a bot plays on until the save's chapter is done.
 *
 * Reported per file: load warnings, where the player stands, the tracked objective and whether it has a marker,
 * how the chapter ended. Exit code 1 if a file does not load clean or its chapter cannot be finished.
 */
import { createServer as createNetServer } from 'node:net';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = Object.fromEntries(process.argv.slice(2).reduce((a, x, i, all) => (x.startsWith('--') ? [...a, [x.slice(2), all[i + 1] === undefined || all[i + 1].startsWith('--') ? true : all[i + 1]]] : a), []));
const root = args.capture ? resolve(String(args.capture)) : here;
const { createServer } = await import('vite');
const port = await new Promise((res) => {
  const s = createNetServer();
  s.listen(0, '127.0.0.1', () => {
    const p = s.address().port;
    s.close(() => res(p));
  });
});
const server = await createServer({ root, cacheDir: resolve(here, '.cache/vite-old-saves', args.capture ? 'old' : 'new'), logLevel: 'error', server: { port, strictPort: true, host: '127.0.0.1', hmr: false, fs: { strict: false } } });
await server.listen();
const { chromium } = await import('playwright');
const browser = await chromium.launch({ headless: true, args: [...(process.platform === 'darwin' ? ['--use-angle=metal'] : ['--use-angle=vulkan', '--enable-features=Vulkan']), '--enable-gpu', '--ignore-gpu-blocklist'] });

async function open(query) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await context.newPage();
  page.errs = [];
  page.on('pageerror', (e) => page.errs.push(String(e?.message ?? e)));
  page.on('console', (m) => (m.type() === 'error' || /\[(save|quests)\]/.test(m.text())) && page.errs.push(`[console] ${m.text()}`));
  await page.goto(`http://127.0.0.1:${port}/?scene=rome&${query}`);
  await page.waitForFunction(() => window.__skyrome?.ready, null, { timeout: 180000, polling: 200 });
  await page.waitForTimeout(3000);
  return page;
}

const MAIN = ['mq-01-madida-capena', 'mq-02-tabella', 'mq-03-lemuria', 'mq-04-columna', 'mq-05-tabula', 'mq-06-sacculus', 'mq-07-aurum'];
/**
 * A stage set up so lacks what the player's choices before it would have left in the flags: no stage `start` is ever
 * saved in 6 and 7 (Pudens starts them at `lead`), and 6 `report` has no fate for Avitus, so nobody can report it.
 */
/** Quests the golden bot does not play, and the checkpoint their stages are set up from. */
const STAGED = { 'mq-05-tabula': 'camp', 'mq-06-sacculus': 'purse', 'mq-07-aurum': 'gold', 'misc-fur-balnearius': 'city', 'misc-tesserae-falsae': 'city', 'misc-lemuria-fabae': 'city', 'misc-insula-nutans': 'city' };

async function capture() {
  const out = resolve(here, String(args.out ?? '.cache/old-saves'));
  mkdirSync(out, { recursive: true });
  let n = 0;
  const write = (name, file) => writeFileSync(join(out, `${String(n++).padStart(3, '0')}-${name}.json`), JSON.stringify(file));
  if (!args.staged) {
    const page = await open('quick=1');
    await page.evaluate(() => {
      const game = window.__skyrome.game;
      const saves = (window.__saves = []);
      let want = null;
      let last = 0;
      const ask = (name) => (want = want && !want.startsWith('minute') ? want : name);
      game.events.on('quest:stage', (e) => e.questId.startsWith('mq-') && ask(`${e.questId}~${e.stage}`));
      game.events.on('quest:objective', (e) => e.questId.startsWith('mq-') && e.done && ask(`${e.questId}~${game.quests.status(e.questId)?.stage}~${e.objectiveId}`));
      setInterval(() => {
        if (performance.now() - last > 60000) ask('minute');
        if (!want || !game.save.canSave()) return;
        saves.push({ name: want, file: JSON.parse(JSON.stringify(game.save.snapshot())) });
        want = null;
        last = performance.now();
      }, 250);
    });
    await page.addScriptTag({ content: readFileSync(resolve(root, 'scripts/golden-bot.js'), 'utf8') });
    const t0 = Date.now();
    while (Date.now() - t0 < Number(args.minutes ?? 40) * 60000) {
      await page.waitForTimeout(4000);
      const s = await page.evaluate(() => ({ done: window.__gp.done, saves: window.__saves.splice(0) }));
      for (const x of s.saves) write(x.name, x.file), console.log(`${Math.round((Date.now() - t0) / 1000)} s  ${x.name}`);
      if (s.done) break;
    }
    await page.context().close();
  }
  for (const [id, part] of Object.entries(STAGED)) {
    if (args.only && !new RegExp(String(args.only)).test(id)) continue;
    const page = await open(`part=${part}`);
    const stages = await page.evaluate((q) => Object.keys(window.__skyrome.game.quests.def?.(q)?.stages ?? window.__skyrome.game.quests.defs.get(q).stages), id);
    for (const stage of stages) {
      const file = await page.evaluate(
        async ([q, s]) => {
          const g = window.__skyrome.game;
          if (!g.quests.status(q)?.running) g.quests.start(q, s);
          if (g.quests.status(q)?.stage !== s) g.quests.setStage(q, s);
          await new Promise((r) => setTimeout(r, 2500));
          for (let i = 0; i < 40 && g.dialogue?.active; i++) g.dialogue.end(), await new Promise((r) => setTimeout(r, 250));
          const st = g.quests.status(q);
          return st?.running && st.stage === s ? JSON.parse(JSON.stringify(g.save.snapshot())) : null;
        },
        [id, stage],
      );
      if (file) write(`staged~${id}~${stage}`, file);
      console.log(`staged ${id} ${stage}: ${file ? 'saved' : 'moved on by itself, no save'}`);
    }
    if (page.errs.length) console.log(`  ${[...new Set(page.errs)].slice(0, 5).join('\n  ')}`);
    await page.context().close();
  }
}

async function resume() {
  const dir = resolve(here, String(args.resume));
  const files = readdirSync(dir).filter((f) => f.endsWith('.json') && (!args.only || new RegExp(String(args.only)).test(f)));
  const golden = readFileSync(resolve(here, 'scripts/golden-bot.js'), 'utf8');
  const player = readFileSync(resolve(here, 'scripts/player-bot.js'), 'utf8');
  let bad = 0;
  for (const f of files) {
    const text = readFileSync(join(dir, f), 'utf8');
    const page = await open('quick=1');
    const r = await page.evaluate(async (t) => {
      const g = window.__skyrome.game;
      const imp = await g.save.importSave(t, 'manual-1');
      const res = imp.ok ? await g.save.load('manual-1') : imp;
      await new Promise((r) => setTimeout(r, 6000));
      const v = g.quests.list();
      const run = v.filter((q) => q.status === 'running');
      const main = run.find((q) => q.id.startsWith('mq-'));
      const saved = JSON.parse(t).data.player;
      return {
        ok: res.ok, error: res.error, warnings: res.warnings, running: run.map((q) => `${q.id}:${g.quests.status(q.id).stage}`), main: main?.id ?? null,
        objectives: (main?.objectives ?? []).filter((o) => o.active && !o.done).map((o) => o.short ?? o.text),
        moved: saved ? +Math.hypot(g.player.position.x - saved.position[0], g.player.position.z - saved.position[2]).toFixed(1) : null,
        y: g.player.position.y.toFixed(1), was: saved?.position?.[1]?.toFixed?.(1), cell: g.interiors?.current?.() ?? null, stuck: g.player.stuck ?? null,
      };
    }, text);
    // The bots know a stage by name; a side quest is only checked for loading.
    let end = 'loaded only';
    const target = r.main ?? null;
    if (r.ok && target && !args.loadonly) {
      const late = MAIN.indexOf(target) >= 5;
      if (late) await page.evaluate(() => (window.__pbOpts = { touch: false, style: 'a', seven: false, talk: '' }));
      await page.addScriptTag({ content: late ? player : golden });
      const t0 = Date.now();
      end = 'NOT FINISHED';
      while (Date.now() - t0 < Number(args.minutes ?? 12) * 60000) {
        await page.waitForTimeout(2000);
        const s = await page.evaluate((q) => ({ done: !!window.__skyrome.game.quests.status(q)?.completed, stage: window.__skyrome.game.quests.status(q)?.stage, snags: (window.__gp?.snags ?? window.__pb?.unclear ?? []).map((x) => `${x.kind}: ${x.detail}`), tele: window.__gp?.teleports ?? window.__pb?.teleports ?? 0 }), target);
        end = s.done ? `chapter finished in ${Math.round((Date.now() - t0) / 1000)} s` : `NOT FINISHED, at ${s.stage}`;
        end += `, ${s.tele} teleports${s.snags.length ? `, snags ${s.snags.slice(0, 6).join(' | ')}` : ''}`;
        if (s.done) break;
      }
    }
    const fail = !r.ok || r.warnings?.length || end.startsWith('NOT') || (r.main && !r.objectives.length);
    if (fail) bad++;
    console.log(`${fail ? 'BAD ' : 'ok  '} ${f}: ${r.ok ? 'loaded' : `REFUSED ${r.error}`}${r.warnings?.length ? ` WARN ${r.warnings}` : ''}; ${r.running.join(', ') || 'no quest running'}; next "${r.objectives.join('" / "')}"; stands ${r.moved} m from where it was saved (y ${r.was} to ${r.y}${r.cell ? `, in ${r.cell}` : ''}); ${end}`);
    const errs = [...new Set(page.errs)];
    if (errs.length) console.log(`       errors: ${errs.slice(0, 6).join('\n               ')}`);
    await page.context().close();
  }
  console.log(`\n${files.length} saves, ${bad} bad`);
  return bad;
}

const bad = args.capture ? (await capture(), 0) : await resume();
await browser.close();
await server.close();
process.exit(bad ? 1 : 0);
