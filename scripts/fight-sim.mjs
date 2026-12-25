#!/usr/bin/env node
/**
 * Win rates and fight lengths for scripted players (scripts/fight-sim.ts), no browser.
 *
 *   node scripts/fight-sim.mjs [--n 60] [--lineups opening,mugging,…] [--difficulties tiro,normalis,difficilis]
 *                              [--bots masher,good,passive] [--weapon gladius] [--shield scutum-ovale] [--json out.json] [--trace seed]
 *   --lineups quests: every fight of the side quests and jobs, with a new character's gear (QUEST_FIGHTS).
 */
import { writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = Object.fromEntries(process.argv.slice(2).reduce((a, x, i, all) => (x.startsWith('--') ? [...a, [x.slice(2), all[i + 1]]] : a), []));
const server = await createServer({ root, logLevel: 'error', server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', optimizeDeps: { noDiscovery: true, include: [] } });
try {
  const m = await server.ssrLoadModule('/scripts/fight-sim.ts');
  const list = (k, d) => (args[k] ? args[k].split(',').flatMap((x) => (x === 'quests' ? Object.keys(m.QUEST_FIGHTS) : [x])) : d);
  if (args.trace) {
    // One fight, blow by blow: --trace <seed> with one line-up, difficulty and bot.
    m.simulate({ lineup: list('lineups', ['grassator'])[0], difficulty: list('difficulties', ['normalis'])[0], bot: list('bots', ['masher'])[0], seed: Number(args.trace), weapon: args.weapon, shield: args.shield, trace: (l) => console.log(l) });
    process.exit(0);
  }
  const rows = m.table({ lineups: list('lineups', Object.keys(m.LINEUPS)), difficulties: list('difficulties', ['tiro', 'normalis', 'difficilis']), bots: list('bots', ['masher', 'good', 'passive']), n: Number(args.n ?? 60), weapon: args.weapon, shield: args.shield });
  const keys = Object.keys(rows[0]);
  const w = keys.map((k) => Math.max(k.length, ...rows.map((r) => String(r[k]).length)));
  console.log(keys.map((k, i) => k.padEnd(w[i])).join('  '));
  for (const r of rows) console.log(keys.map((k, i) => String(r[k]).padEnd(w[i])).join('  '));
  if (args.json) writeFileSync(args.json, JSON.stringify(rows, null, 1));
} finally {
  await server.close();
}
