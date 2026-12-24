/**
 * The city looks built, not scattered (src/world/city/blockAudit.ts): houses stand wall to wall along
 * the streets, whatever they leave open is walled, no wall ends in the air, and the houses follow
 * their streets. Before the ring planner (arch/fabric/ring.ts) the same audit read: 63 % house and
 * 36 % open yard along the streets, 151 loose wall ends, a third of the houses off their street's line, 433 pairs in one another.
 */
import { describe, expect, it } from 'vitest';
import { lotPoly, pointInLot } from '../src/arch/fabric/quad';
import { auditBlocks } from '../src/world/city/blockAudit';
import { layoutBlock } from '../src/world/city/massing';
import { signedDistPoly, K } from '../src/world/city/raster';
import { WORLD_SCALE } from '../src/world/coords';
import { MARKER_GROUND, PINNED_OPEN } from '../src/world/city/data';
import * as atlas from '../src/data/atlas';
import { gameFixture } from './city.fixture';

const { hm, plan } = gameFixture();
const H = (x: number, z: number) => hm.heightAt(x, z);
const blocks = plan.blocks.map((blk) => ({ blk, layout: blk.kind === 'built' || blk.walled ? layoutBlock(blk, H) : null }));
const a = auditBlocks(plan, blocks);

describe('the blocks along the streets', () => {
  it('stand wall to wall: a house, or a wall that closes the yard', () => {
    expect(a.all.metres).toBeGreaterThan(150_000);
    expect(a.all.house / a.all.metres).toBeGreaterThan(0.85);
    expect(a.all.open / a.all.metres).toBeLessThan(0.03);
    for (const [id, q] of Object.entries(a.quarters)) {
      if (q.metres < 500) continue;
      expect(q.open / q.metres, id).toBeLessThan(0.06);
      expect(q.house / q.metres, id).toBeGreaterThan(0.7);
    }
    expect(a.gardens.open / a.gardens.metres).toBeLessThan(0.45); // (open hillside and groves)
  });

  it('leaves no wall that ends in the air', () => {
    expect(a.walls).toBeGreaterThan(1000);
    expect(a.looseEnds).toEqual([]);
  });

  it('turns the houses to their streets', () => {
    expect(a.fronts).toBeGreaterThan(9000);
    expect(a.askew.length / a.fronts).toBeLessThan(0.05);
  });

  it('stands no house in another or in a monument', () => {
    expect(a.overlaps).toEqual([]);
    expect(a.inLandmarks).toEqual([]);
  });

  it('makes walls that meet at a corner of one make', () => {
    let joined = 0;
    for (const { blk, layout } of blocks)
      for (const w of layout?.walls ?? []) for (const o of layout!.walls) {
        if (o === w || Math.hypot(o.a[0] - w.b[0], o.a[1] - w.b[1]) > 0.6) continue;
        joined++;
        expect(o.run, blk.id).toBe(w.run);
      }
    expect(joined).toBeGreaterThan(300);
  });

  it('leaves a far house wall out only where a neighbour as high covers all of it', () => {
    let hidden = 0;
    const holes: string[] = [];
    for (const { blk, layout } of blocks) {
      if (!layout) continue;
      layout.lots.forEach((lot, i) => {
        const m = layout.masses[i], q = lotPoly(lot);
        m.hidden?.forEach((h, e) => {
          if (!h) return;
          hidden++;
          const p0 = q[e], p1 = q[(e + 1) % 4], L = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
          for (let s = 0.3; s < L - 0.3; s += 0.5) {
            const x = p0[0] + ((p1[0] - p0[0]) * s + (p1[1] - p0[1]) * 0.3) / L, z = p0[1] + ((p1[1] - p0[1]) * s - (p1[0] - p0[0]) * 0.3) / L;
            if (!layout.lots.some((o, j) => j !== i && layout.masses[j].eave >= m.eave - 0.1 && pointInLot([x, z], o))) return void holes.push(`${blk.id} ${x.toFixed(1)},${z.toFixed(1)}`);
          }
        });
      });
    }
    expect(hidden).toBeGreaterThan(2000);
    expect(holes).toEqual([]);
  });

  it('packs the Subura and leaves the Caelian and the Aventine their gardens', () => {
    const share = (id: string) => {
      const q = plan.blocks.filter((b) => b.quarter === id && b.detailed);
      return q.filter((b) => b.kind === 'garden').length / q.length;
    };
    expect(share('subura')).toBe(0);
    expect(share('caelian')).toBeGreaterThan(0.05);
    expect(a.quarters.subura.house / a.quarters.subura.metres).toBeGreaterThan(0.85);
  });

  it('walls no place of the story in: from each, open ground leads to a street', () => {
    const g = plan.grid;
    const at = (p: readonly [number, number]) => [p[0] * WORLD_SCALE, p[1] * WORLD_SCALE] as const;
    const places = [...PINNED_OPEN.map((p) => ({ id: p.id, at: at(p.at) })), ...atlas.LANDMARKS.filter((l) => MARKER_GROUND[l.id]).map((l) => ({ id: l.id, at: at(l.center as [number, number]) }))];
    expect(places.length).toBe(4);
    for (const p of places) {
      expect(plan.blocks.some((b) => signedDistPoly(p.at[0], p.at[1], b.outline) < -1), `${p.id} in a block`).toBe(false);
      // Flood over ground outside the blocks.
      const seen = new Set([g.index(p.at[0], p.at[1])]), q = [...seen];
      let street = false;
      for (let k = 0; k < q.length && k < 4000 && !street; k++) for (const n of [q[k] - 1, q[k] + 1, q[k] - g.nx, q[k] + g.nx]) {
        if (seen.has(n) || g.owner[n] >= 2_000_000 || g.cls[n] === K.LANDMARK) continue;
        if (g.cls[n] === K.STREET || g.cls[n] === K.ROAD) street = true;
        seen.add(n);
        q.push(n);
      }
      expect(street, p.id).toBe(true);
    }
  });
});
