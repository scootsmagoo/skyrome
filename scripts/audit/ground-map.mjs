#!/usr/bin/env node
/**
 * A map of what the city's ground is made of (src/world/city/groundMap.ts), offline: one PPM picture
 * per place.
 *   node scripts/audit/ground-map.mjs --at "tuscus:15,130;subura:271,-165" [--r 60] [--s 0.25] [--px 2] [--out .shots/ground]
 *   node scripts/audit/ground-map.mjs --audit      (counts the bad meetings over the whole detail area: groundAudit.ts)
 */
import { createServer } from 'vite';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from './boot.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const args = parseArgs(process.argv.slice(2));
const out = resolve(root, args.out ?? '.shots/ground');
mkdirSync(out, { recursive: true });
const COL = { 0: 0x000000, 1: 0x7a3020, 2: 0xb0b0c8, 3: 0x3060a0, 10: 0x5f9a3a, 11: 0x8f6f48, 12: 0xb8a070, 13: 0x707050, 14: 0xd8c890, 15: 0xfff0a0, 16: 0x203040, 20: 0x505058, 21: 0x9098a0, 22: 0xf0e8d0, 23: 0xd0c8b8, 24: 0xa08050, 25: 0xffffff, 26: 0xe0a0e0 };
const server = await createServer({ root, logLevel: 'error', server: { middlewareMode: true, hmr: false }, appType: 'custom', optimizeDeps: { noDiscovery: true, include: [] } });
try {
  const { gameFixture } = await server.ssrLoadModule('/tests/city.fixture.ts');
  const { streetWork } = await server.ssrLoadModule('/src/world/city/roads.ts');
  const M = await server.ssrLoadModule('/src/world/city/groundMap.ts');
  const { hm, plan } = gameFixture();
  const rects = plan.detailRects.map((b) => ({ minX: b.minX - 60, minZ: b.minZ - 60, maxX: b.maxX + 60, maxZ: b.maxZ + 60 }));
  const work = streetWork(plan, (x, z) => hm.heightAt(x, z), rects, 128);
  const data = M.townTerrain(hm, plan);
  const r = Number(args.r ?? 60), s = Number(args.s ?? 0.25), px = Number(args.px ?? 1);
  if (args.audit) {
    const { auditGround } = await server.ssrLoadModule('/src/world/city/groundAudit.ts');
    const T = 192, sum = { edge: 0, cut: 0, lawn: 0, mats: 0, matsArea: 0, stray: 0 }, worst = [], done = new Set();
    for (const b of plan.detailRects)
      for (let ix = Math.floor(b.minX / T); ix * T < b.maxX; ix++)
        for (let iz = Math.floor(b.minZ / T); iz * T < b.maxZ; iz++) {
          if (done.has(`${ix},${iz}`)) continue;
          done.add(`${ix},${iz}`);
          const a = auditGround(M.groundMap(hm, plan, work, data, { minX: ix * T, maxX: (ix + 1) * T, minZ: iz * T, maxZ: (iz + 1) * T }, 0.5));
          for (const k of Object.keys(sum)) sum[k] += a[k];
          worst.push(...a.worst);
        }
    console.log(`${done.size} tiles`, Object.fromEntries(Object.entries(sum).map(([k, v]) => [k, Math.round(v)])));
    console.log(worst.sort((a, b) => b.m - a.m).slice(0, 25).map((w) => `${w.x},${w.z}: ${Math.round(w.m)} m`).join('\n'));
  }
  for (const spot of String(args.at ?? '').split(';').filter(Boolean)) {
    const [name, xz] = spot.split(':');
    const [x, z] = xz.split(',').map(Number);
    const m = M.groundMap(hm, plan, work, data, { minX: x - r, maxX: x + r, minZ: z - r, maxZ: z + r }, s);
    const W = m.nx * px, Hh = m.nz * px, buf = Buffer.alloc(W * Hh * 3);
    for (let j = 0; j < Hh; j++)
      for (let i = 0; i < W; i++) {
        const c = COL[m.surf[Math.floor(j / px) * m.nx + Math.floor(i / px)]] ?? 0xff00ff, o = (j * W + i) * 3;
        buf[o] = c >> 16;
        buf[o + 1] = (c >> 8) & 255;
        buf[o + 2] = c & 255;
      }
    writeFileSync(join(out, `${name}.ppm`), Buffer.concat([Buffer.from(`P6 ${W} ${Hh} 255\n`), buf]));
    console.log(name);
  }
} finally {
  await server.close();
}
