#!/usr/bin/env node
/**
 * Prints the block audit (src/world/city/blockAudit.ts) by quarter, without a browser.
 *
 *   node scripts/audit/blocks.mjs [--all] [--list]
 *
 * --all: the whole city, not only the detail area. --list: the places too (openings, loose wall ends, askew fronts, overlaps).
 */
import { createServer } from 'vite';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const flag = (f) => process.argv.includes(f);
const server = await createServer({ root, logLevel: 'error', server: { middlewareMode: true, hmr: false }, appType: 'custom', optimizeDeps: { noDiscovery: true, include: [] } });
try {
  const { gameFixture } = await server.ssrLoadModule('/tests/city.fixture.ts');
  const { layoutBlock } = await server.ssrLoadModule('/src/world/city/massing.ts');
  const { auditBlocks } = await server.ssrLoadModule('/src/world/city/blockAudit.ts');
  const { hm, plan } = gameFixture();
  const H = (x, z) => hm.heightAt(x, z);
  const t = performance.now();
  const blocks = plan.blocks.map((blk) => ({ blk, layout: blk.kind === 'built' || blk.walled ? layoutBlock(blk, H) : null }));
  const ms = performance.now() - t;
  const a = auditBlocks(plan, blocks, flag('--all') ? undefined : (x, z) => plan.inDetail(x, z));
  const pc = (n, d) => `${((100 * n) / Math.max(1, d)).toFixed(1)}%`.padStart(7);
  const row = (id, q) => console.log(`${id.padEnd(20)} ${String(Math.round(q.metres)).padStart(7)} m  house ${pc(q.house, q.metres)}  wall ${pc(q.wall, q.metres)}  open ${pc(q.open, q.metres)}`);
  for (const [id, q] of Object.entries(a.quarters).sort()) row(id, q);
  row('ALL', a.all);
  row('gardens', a.gardens);
  console.log(`openings > 3 m: ${a.openings.length}; walls ${a.walls}, loose ends ${a.looseEnds.length}; fronts ${a.fronts}, askew ${a.askew.length}; overlapping ${a.overlaps.length}; in landmarks ${a.inLandmarks.length}; buildings ${a.buildings}; layout ${ms.toFixed(0)} ms`);
  if (flag('--list')) console.log(JSON.stringify({ openings: a.openings, looseEnds: a.looseEnds, askew: a.askew, overlaps: a.overlaps, inLandmarks: a.inLandmarks }, null, 1));
} finally {
  await server.close();
}
