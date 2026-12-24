/** One owner of the ground: which surface lies where, and how they meet (roads.ts townGround, groundAudit.ts). */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { EARTH_K, buildStreet, type StreetSpec } from '../src/arch/fabric/streets';
import { MeshBuilder } from '../src/gfx/MeshBuilder';
import { auditGround } from '../src/world/city/groundAudit';
import { groundMap, townTerrain } from '../src/world/city/groundMap';
import { pavedLines, piazzaShape, streetWork } from '../src/world/city/roads';
import { K } from '../src/world/city/raster';
import { decodeSdf, encodeSdf, sampleChannel, stampRoads } from '../src/world/terrain/terrainData';
import { gameFixture } from './city.fixture';

describe('the ground of the city', () => {
  const { hm, plan } = gameFixture();
  const H = (x: number, z: number) => hm.heightAt(x, z);

  it('has no bad meetings to speak of where strangers saw them', () => {
    const places = [[15, 130], [271, -165], [120, 410], [-100, 610], [260, -420], [-520, 300], [480, -330]];
    const R = 48;
    const work = streetWork(plan, H, places.map(([x, z]) => ({ minX: x - 130, maxX: x + 130, minZ: z - 130, maxZ: z + 130 })), 128);
    const data = townTerrain(hm, plan);
    const sum = { edge: 0, cut: 0, lawn: 0, mats: 0, stray: 0 };
    for (const [x, z] of places) {
      const a = auditGround(groundMap(hm, plan, work, data, { minX: x - R, maxX: x + R, minZ: z - R, maxZ: z + R }, 0.5));
      for (const k of Object.keys(sum) as (keyof typeof sum)[]) sum[k] += a[k];
    }
    expect(sum.edge).toBeGreaterThan(2000);
    // (Before one owner had the ground: cut 78 %, lawn 11 %, 6 mats.)
    expect(sum.cut / sum.edge, `cut ${sum.cut} m of ${sum.edge}`).toBeLessThan(0.14);
    expect(sum.lawn / sum.edge, `lawn ${sum.lawn} m`).toBeLessThan(0.05);
    expect(sum.mats).toBeLessThanOrEqual(1);
    expect(sum.stray, 'basalt painted where no road is').toBeLessThan(20);
  });

  it('gives no yard a sheet of its own', () => {
    expect(new Set(plan.blocks.map((b) => b.yard))).toEqual(new Set(['dirt']));
  });

  it('lays a square in the stone of its street, up to its paving, and none on an alley', () => {
    let laid = 0, bare = 0;
    for (const pz of plan.piazzas) {
      const s = piazzaShape(plan, pz);
      if (!s) { bare++; continue; }
      laid++;
      for (let i = 0, turn = 0; i < s.poly.length; i++) {
        const [a, b, c] = [0, 1, 2].map((k) => s.poly[(i + k) % s.poly.length]);
        const t = Math.sign((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]));
        if (turn) expect(t, `${pz.id} convex`).toBe(turn);
        turn = t;
      }
    }
    expect(laid).toBeGreaterThan(50);
    expect(bare).toBeGreaterThan(0);
  });

  it('paints the basalt and sinks the drawn ground where the city has its roads, not on the atlas lines', () => {
    const a = new Uint8Array(hm.nx * hm.nz * 4).fill(encodeSdf(-2));
    stampRoads(a, hm, pavedLines(plan));
    const sd = (x: number, z: number) => decodeSdf(sampleChannel(hm, a, 2, x, z) * 255);
    let on = 0;
    for (const r of plan.roads) {
      if (r.style !== 'paved') continue;
      const [x, z] = r.points[Math.floor(r.points.length / 2)];
      if (plan.grid.at(x, z) !== K.ROAD) continue;
      on++;
      expect(sd(x, z), r.id).toBeLessThan(0);
      expect(plan.drop!(x, z), r.id).toBeGreaterThan(0.05);
    }
    expect(on).toBeGreaterThan(20);
    // The old lines are gone with whatever was painted before.
    expect(plan.roadDetours.length).toBeGreaterThan(0);
    expect(a.filter((v, i) => i % 4 === 2 && v === encodeSdf(8)).length).toBeGreaterThan(a.length / 8);
  });

  it('writes the earth over a street\'s edges into its normals: all at the foot, none in the middle, a thinning end', () => {
    const b = new MeshBuilder();
    const spec: StreetSpec = { points: [[0, 0], [0, 40]], kind: 'lane', roadWidth: 3, roadMaterial: 'cobbles', lift: 0.055, capStart: true, capEnd: true, apronEnd: true, conform: {}, collide: false };
    buildStreet(b, spec, () => 0);
    let foot = 0, middle = 0, end = 0;
    b.build('t').traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const p = m.geometry.getAttribute('position'), n = m.geometry.getAttribute('normal');
      for (let i = 0; i < p.count; i++) {
        if (p.getY(i) < 0) continue; // a skirt, under the ground
        const e = (1 - Math.hypot(n.getX(i), n.getY(i), n.getZ(i))) / EARTH_K;
        const x = Math.abs(p.getX(i)), z = p.getZ(i);
        if (n.getY(i) < 0.1) continue; // (or a skirt's top)
        if (z > 40.5) { end++; expect(e).toBeCloseTo(1, 2); }
        else if (x > 2) { foot++; expect(e).toBeCloseTo(1, 2); }
        else if (x < 0.01 && z > 5 && z < 35) { middle++; expect(e).toBeCloseTo(0, 2); }
      }
    });
    expect(Math.min(foot, middle, end)).toBeGreaterThan(3);
  });

  it('lets an earth edge down onto the drawn ground, its face as earthy as itself: no black line along a street', () => {
    const b = new MeshBuilder();
    const DROP = 0.05;
    buildStreet(b, { points: [[0, 0], [0, 40]], kind: 'lane', roadWidth: 3, roadMaterial: 'cobbles', lift: 0.055, capStart: true, capEnd: true, conform: { drop: () => DROP }, collide: false }, () => 0);
    let rim = 0, face = 0;
    b.build('t').traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const p = m.geometry.getAttribute('position'), n = m.geometry.getAttribute('normal');
      for (let i = 0; i < p.count; i++) {
        if (Math.abs(p.getX(i)) < 2.05 || p.getZ(i) < 1 || p.getZ(i) > 39) continue;
        if (Math.abs(n.getY(i)) < 0.05) { face++; expect((1 - Math.hypot(n.getX(i), n.getY(i), n.getZ(i))) / EARTH_K).toBeCloseTo(1, 1); }
        else { rim++; expect(p.getY(i) + DROP).toBeGreaterThan(0); expect(p.getY(i) + DROP).toBeLessThan(0.01); }
      }
    });
    expect(Math.min(rim, face)).toBeGreaterThan(3);
  });
});
