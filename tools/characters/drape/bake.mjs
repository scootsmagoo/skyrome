#!/usr/bin/env node
/**
 * Bakes the wardrobe:  node tools/characters/drape/bake.mjs [male|female] [--only=top,paenula] [--relod] [--preview]
 *
 * 1. every garment is settled on the reference body (patterns.mjs, solver.mjs), garments worn over others on top of
 *    their settled cloth; the result is kept in .cache/garments/<sex>_<id>.json, so --only rebuilds one and
 *    --relod only redoes step 2;
 * 2. grid noise is smoothed away, occlusion is ray-traced, three levels of detail are simplified from the settled
 *    cloth (keeping its own normals), hems get a turned rim, and each sex goes into public/models/garments/<sex>.glb
 *    with packed attributes (docs/modules/avatar-real.md, "The wardrobe as cloth").
 * No Blender: plain Node, about a second per garment and simulated second. Same input, same bytes.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'vite';
import { Body, ROOT } from './body.mjs';
import { simulate } from './solver.mjs';
import { WARDROBE } from './wardrobe.mjs';
import { finish, writeGlb } from './finish.mjs';

const argv = process.argv.slice(2);
const only = argv.find((a) => a.startsWith('--only='))?.slice(7).split(',');
const sexes = ['male', 'female'].filter((x) => argv.includes(x));
const relod = argv.includes('--relod');
const work = join(ROOT, '.cache', 'garments');
mkdirSync(work, { recursive: true });

const vite = await createServer({ root: ROOT, logLevel: 'silent', server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom', optimizeDeps: { noDiscovery: true } });
const { TriGrid } = await vite.ssrLoadModule('/src/actors/avatar/real/garments/bind.ts');
await vite.close();

const load = (f) => {
  const m = JSON.parse(readFileSync(f, 'utf8'));
  return { ...m, position: Float32Array.from(m.position), normal: Float32Array.from(m.normal), index: Uint32Array.from(m.index) };
};
const round = (a, k) => Array.from(a, (v) => Math.round(v * k) / k);

for (const sex of sexes.length ? sexes : ['male', 'female']) {
  const body = new Body(sex, TriGrid);
  const out = [];
  const settled = {};
  for (const [id, g] of Object.entries(WARDROBE[sex])) {
    const file = join(work, `${sex}_${id}.json`);
    const fresh = !relod && (!only || only.includes(id));
    if (fresh) {
      const t0 = Date.now();
      let layers = body.trunk();
      if (g.over) {
        layers = body.field(body.trunkIndex);
        for (const u of g.over) {
          settled[u] ??= load(join(work, `${sex}_${u}.json`));
          layers.add(TriGrid, settled[u].position, settled[u].normal, g.overParts ? settled[u].index.filter((_, q) => g.overParts.includes(settled[u].part[settled[u].index[q - (q % 3)]])) : settled[u].index, { sheet: true, thick: 0.003 });
        }
      }
      const { cloth, opt, unpose = 0 } = g.make(body, layers);
      const x = simulate(cloth, opt);
      const m = finish.settle(cloth, x, g, layers, body, unpose, TriGrid);
      writeFileSync(file, JSON.stringify({ ...m, position: round(m.position, 1e5), normal: round(m.normal, 1e4), index: Array.from(m.index) }));
      settled[id] = m;
      console.log(`${sex} ${id}: ${cloth.x.length} particles, ${cloth.con.length / 4} springs, ${((Date.now() - t0) / 1000).toFixed(1)} s`);
    }
    if (argv.includes('--no-export')) continue;
    if (!existsSync(file)) {
      console.log(`${sex} ${id}: not settled yet, left out`);
      continue;
    }
    settled[id] ??= load(file);
    if (g.aside) continue;
    out.push(...(await finish.lods(id, g.with ? finish.join((settled[g.with] ??= load(join(work, `${sex}_${g.with}.json`))), settled[id]) : settled[id], g, body, g.over?.map((u) => (settled[u] ??= load(join(work, `${sex}_${u}.json`)))) ?? [], TriGrid)));
  }
  if (!argv.includes('--no-export')) writeGlb(join(ROOT, 'public', 'models', 'garments', `${sex}.glb`), out);
}
