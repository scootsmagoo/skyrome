#!/usr/bin/env node
/**
 * Which open grounds of the city show the most bare earth to somebody walking (src/world/city/bareGround.ts), offline.
 *   node scripts/audit/bare-ground.mjs [--top 40] [--home] [--json .shots/bare.json] [--root <checkout>] [--at x,z]
 * Every spot of every street looks all round; what it sees of earth goes to the ground it belongs to (stretches of earth between
 * the streets), more near the story's and the jobs' places and the monuments. Then the walk: a frame every 25 m along the
 * roads and vici, looking along them and to both hands; how many show more than a third of their ground bare.
 */
import { createServer } from 'vite';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from './boot.mjs';

const args = parseArgs(process.argv.slice(2));
const root = args.root ? resolve(args.root) : resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const server = await createServer({ root, configFile: false, logLevel: 'error', server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', optimizeDeps: { noDiscovery: true, include: [] } });
const L = (p) => server.ssrLoadModule(p);
try {
  const { gameFixture } = await L('/tests/city.fixture.ts');
  const { streetWork } = await L('/src/world/city/roads.ts');
  const B = await L('/src/world/city/bareGround.ts');
  const { rankGrounds, walkFrames } = B;
  const { CONTENT_LOCATIONS } = await L('/src/content/places.ts');
  const { hm, plan } = gameFixture();
  const com = await L('/src/world/city/commons.ts');
  if (com.planOpenGround) com.planOpenGround(plan, (await L('/src/world/rome/buildRome.ts')).storyPlaces());
  else plan.commons ??= com.planCommons(plan);
  const work = streetWork(plan, (x, z) => hm.heightAt(x, z), plan.detailRects, 128);
  const b = plan.detailBounds;
  const map = B.sightMap(hm, plan, work, b);
  const places = CONTENT_LOCATIONS.map((l) => [l.position.x, l.position.z]);
  const grounds = rankGrounds(map, plan, places);
  const total = grounds.reduce((s, g) => s + g.seen, 0);
  const top = grounds.slice(0, Number(args.top ?? 40));
  console.log(`${grounds.length} stretches of earth over 100 m2; the ${top.length} below hold ${Math.round((100 * top.reduce((s, g) => s + g.seen, 0)) / total)} % of the bare earth seen (${total.toFixed(0)})`);
  console.log('rank       x      z   earth m2  seen  nearest place            on it');
  top.forEach((g, i) => console.log(`${String(i + 1).padStart(4)} ${g.x.toFixed(0).padStart(7)} ${g.z.toFixed(0).padStart(6)} ${g.area.toFixed(0).padStart(9)} ${g.seen.toFixed(1).padStart(6)}  ${(CONTENT_LOCATIONS[g.place]?.id ?? '').slice(0, 24).padEnd(24)} ${g.what}`));
  const frames = walkFrames(map, plan);
  for (const [name, f] of [['whole city', () => true], ['core', (x, z) => x > -432 && x < 576 && z > -288 && z < 588]]) for (const [way, side] of [['ahead', [0]], ['to the sides', [-1, 1]]]) {
    const fr = frames.filter((w) => side.includes(w.side) && f(w.x, w.z)), bad = fr.filter((w) => w.bare > 1 / 3).length;
    console.log(`walk, ${name}, looking ${way}: ${fr.length} frames, ${bad} with more than a third of the ground bare (${((100 * bad) / fr.length).toFixed(1)} %), mean ${(100 * fr.reduce((s, w) => s + w.bare, 0) / fr.length).toFixed(1)} %`);
  }
  if (args.json) { mkdirSync(dirname(resolve(args.json)), { recursive: true }); writeFileSync(args.json, JSON.stringify({ grounds, frames: frames })); }
} finally {
  await server.close();
}
