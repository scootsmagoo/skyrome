#!/usr/bin/env node
/**
 * Writes src/world/city/outworks.ts: the ground outside each landmark's footprint and margin that its
 * builder still stands things on (stairs, exedrae, precinct walls, the pillars of a street, door
 * spots), as rectangles along the landmark's own axes. The plan keeps the houses off it.
 *
 *   node scripts/audit/outworks.mjs            (after a change to a landmark's builder; tests/city.buried.test.ts says when)
 */
import { writeFileSync } from 'node:fs';
import { createServer } from 'vite';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const server = await createServer({ root, logLevel: 'error', server: { middlewareMode: true, hmr: false }, appType: 'custom', optimizeDeps: { noDiscovery: true, include: [] } });
const load = (p) => server.ssrLoadModule(p);
try {
  const THREE = await load('three');
  const atlas = await load('/src/data/atlas.ts');
  const { Rng } = await load('/src/core/Rng.ts');
  const { MeshBuilder } = await load('/src/gfx/MeshBuilder.ts');
  const { bearingToRotationY } = await load('/src/core/math.ts');
  const { toGame, WORLD_SCALE } = await load('/src/world/coords.ts');
  const { builderFor } = await load('/src/world/landmarks/registry.ts');
  const { gameFixture } = await load('/tests/city.fixture.ts');
  const { planCity, scaleBounds } = await load('/src/world/city/plan.ts');
  const { K } = await load('/src/world/city/raster.ts');
  const { hm } = gameFixture();
  const plan = planCity(atlas, hm, { detailBounds: scaleBounds(atlas.CORE_BOUNDS, 150), corridorDetail: 150, outworks: false });
  const H = (x, z) => hm.heightAt(x, z);
  const GAME = new Proxy(function () {}, { get: (_t, k) => (k === 'heightmap' ? hm : k === Symbol.toPrimitive ? () => 0 : k === Symbol.iterator ? function* () {} : GAME), apply: () => GAME, set: () => true });
  const onBlock = (x, z) => {
    const i = plan.grid.index(x, z), c = i >= 0 ? plan.grid.cls[i] : -1;
    return c === K.FREE || c === K.SCRAP || (c === K.GARDEN && plan.blocks.some((b) => b.walled && Math.hypot(x - b.centroid[0], z - b.centroid[1]) < b.radius + 3));
  };

  // Only ground that something would be built on without it: a house, or the wall that closes a block.
  const { layoutBlock } = await load('/src/world/city/massing.ts');
  const { quadMeets, lotPoly } = await load('/src/arch/fabric/quad.ts');
  const layouts = plan.blocks.filter((b) => b.kind === 'built' || b.walled).map((b) => ({ b, l: layoutBlock(b, H) }));
  const taken = (poly) => layouts.some(({ b, l }) => Math.hypot(poly[0][0] - b.centroid[0], poly[0][1] - b.centroid[1]) < b.radius + 60
    && (l.lots.some((f) => quadMeets(lotPoly(f), poly)) || l.back.some((f) => quadMeets(lotPoly(f), poly))
      || l.walls.some((w) => quadMeets([w.a, w.b, [w.b[0] + 0.01, w.b[1] + 0.01], [w.a[0] + 0.01, w.a[1] + 0.01]], poly))));
  const out = {};
  let rects = 0;
  for (const lm of atlas.LANDMARKS) {
    const B = builderFor(lm);
    if (!B) continue;
    const [gx, gz] = toGame(lm.center[0], lm.center[1]);
    const baseY = H(gx, gz), rotY = bearingToRotationY(lm.rotation), cos = Math.cos(rotY), sin = Math.sin(rotY);
    const groundAt = (x, z) => H(gx + x * cos + z * sin, gz - x * sin + z * cos) - baseY;
    const r = B.build({ game: GAME, lm, S: WORLD_SCALE, rng: new Rng(`landmark:${lm.id}`), detail: 'low', builder: () => Object.assign(new MeshBuilder(), { ground: groundAt }), groundAt });
    const m = new THREE.Matrix4().makeRotationY(rotY).setPosition(gx, baseY, gz);
    const cells = new Map(), v = new THREE.Vector3();
    const mark = (lx, ly, lz, spot) => {
      v.set(lx, ly, lz).applyMatrix4(m);
      if (!(onBlock(v.x, v.z) || (spot && [[2, 0], [-2, 0], [0, 2], [0, -2]].some(([a, b]) => onBlock(v.x + a, v.z + b)))) || (!spot && v.y - H(v.x, v.z) < 0.4)) return;
      cells.set(`${Math.floor(lx)},${Math.floor(lz)}`, [Math.floor(lx), Math.floor(lz)]);
    };
    for (const c of r.colliders) {
      if (c.kind === 'trimesh') continue;
      if (c.kind !== 'box') { mark(c.center.x, c.center.y + c.halfHeight, c.center.z, false); continue; }
      const nx = Math.max(1, Math.ceil(c.half.x)), nz = Math.max(1, Math.ceil(c.half.z));
      for (let i = -nx; i <= nx; i++) for (let j = -nz; j <= nz; j++) {
        const o = new THREE.Vector3((c.half.x * i) / nx, c.half.y, (c.half.z * j) / nz);
        if (c.rotation) o.applyQuaternion(c.rotation);
        mark(c.center.x + o.x, c.center.y + o.y, c.center.z + o.z, false);
      }
    }
    for (const s of r.spots ?? []) mark(s.position.x, s.position.y, s.position.z, true);
    if (!cells.size) continue;
    const at = (x, z) => [gx + x * cos + z * sin, gz - x * sin + z * cos];
    const keep = clusters([...cells.values()]).flatMap(cover).filter(([x0, z0, x1, z1]) => taken([at(x0, z0), at(x1, z0), at(x1, z1), at(x0, z1)]));
    if (!keep.length) continue;
    out[lm.id] = keep;
    rects += out[lm.id].length;
  }
  const body = Object.entries(out).map(([id, rs]) => `  '${id}': [${rs.map((r) => `[${r.join(', ')}]`).join(', ')}],`).join('\n');
  writeFileSync(resolve(root, 'src/world/city/outworks.ts'), `/**
 * GENERATED by scripts/audit/outworks.mjs: do not edit.
 *
 * Ground beyond a landmark's footprint and margin on which its builder stands something: rectangles
 * [x0, z0, x1, z1] along the landmark's own axes, game m. The plan keeps the blocks off it (plan.ts).
 */
export const OUTWORKS: Readonly<Record<string, readonly (readonly [number, number, number, number])[]>> = {
${body}
};
`);
  console.log(`${Object.keys(out).length} landmarks, ${rects} rectangles`);
} finally {
  await server.close();
}

/** Cells within 4 m of each other belong to one thing. */
function clusters(pts) {
  const left = new Set(pts), out = [];
  for (const p of pts) {
    if (!left.delete(p)) continue;
    const g = [p];
    for (let k = 0; k < g.length; k++) for (const q of left) if (Math.abs(q[0] - g[k][0]) <= 4 && Math.abs(q[1] - g[k][1]) <= 4) { left.delete(q); g.push(q); }
    out.push(g);
  }
  return out;
}

/** Cover 1 m cells with few rectangles that hold little else: split where the two halves cover the least. */
function cover(pts) {
  const box = (p) => [Math.min(...p.map((q) => q[0])), Math.min(...p.map((q) => q[1])), Math.max(...p.map((q) => q[0])) + 1, Math.max(...p.map((q) => q[1])) + 1];
  const grown = (b) => (b[2] - b[0] + 3) * (b[3] - b[1] + 3);
  const b = box(pts);
  let best = null;
  for (const ax of [0, 1]) {
    const s = [...pts].sort((p, q) => p[ax] - q[ax]);
    for (let k = 1; k < s.length; k++) {
      if (s[k][ax] === s[k - 1][ax]) continue;
      const area = grown(box(s.slice(0, k))) + grown(box(s.slice(k)));
      if (!best || area < best.area) best = { area, a: s.slice(0, k), b: s.slice(k) };
    }
  }
  if (best && best.area < grown(b) * 0.72) return [...cover(best.a), ...cover(best.b)];
  return [[b[0] - 1.5, b[1] - 1.5, b[2] + 1.5, b[3] + 1.5].map((x) => Math.round(x * 2) / 2)];
}
