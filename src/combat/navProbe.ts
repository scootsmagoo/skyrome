/**
 * The world for the NPCs' steering (src/ai/combat/pathing.ts): rays against the world at knee and chest height (and
 * at the shoulders) for "is the way blocked"; ways round from the NPC crew's paths (`game.population.nav`, read
 * structurally: built in parallel) when they exist, and inside a cell from the cell's own walking line, up and down its stairs.
 */
import * as THREE from 'three';
import type { NavPoint, NavProbe } from '../ai/combat/pathing';
import { climbs, type Feeler } from '../ai/combat/treads';
import type { Game } from '../core/Game';
import { Layer } from '../core/Physics';
import type { Combatant } from './Combatant';

/** A walking line's ends further than this from the two men (m, height counted double) are of no use to them. */
const OFF_LINE = 3;

/** On one floor (m of height) a walking line drawn for the feet of guests is no way round a table. */
const FLAT = 0.35;

interface Point3 {
  x: number;
  y: number;
  z: number;
}

/**
 * Along a walking line from the point nearest `a` to the one nearest `b` (`a` excluded, `b` last); null when either
 * stands off it. Height counts double: on a spiral the next turn is straight overhead.
 */
export function alongLine(line: readonly Point3[], a: Point3, b: Point3): NavPoint[] | null {
  const nearest = (p: Point3) => {
    let k = -1;
    let bd = OFF_LINE;
    for (let i = 0; i < line.length; i++) {
      const q = line[i];
      const d = Math.hypot(q.x - p.x, q.z - p.z, (q.y - p.y) * 2);
      if (d < bd) (bd = d), (k = i);
    }
    return k;
  };
  const i = nearest(a);
  const j = nearest(b);
  if (i < 0 || j < 0) return null;
  const out: NavPoint[] = [];
  for (let k = i, s = Math.sign(j - i); s && k !== j; ) out.push({ x: line[(k += s)].x, z: line[k].z });
  out.push({ x: b.x, z: b.z });
  return out;
}

const eye = new THREE.Vector3();
const look = new THREE.Vector3();

/** Nothing of the world between two fighters' eyes. */
export function lineOfSight(g: Game, a: Combatant, b: Combatant): boolean {
  const pa = a.position;
  const pb = b.position;
  eye.set(pa.x, pa.y + a.body.height * 0.8, pa.z);
  look.set(pb.x, pb.y + b.body.height * 0.8, pb.z).sub(eye);
  const d = look.length();
  if (d < 0.5) return true;
  look.multiplyScalar(1 / d);
  const hit = g.physics.raycast(eye, look, d, Layer.World);
  return !hit || hit.distance > d - 0.35;
}

type Cells = { current?(): string | null; routeWorld?(id: string): Point3[] };

export function navProbe(g: Game): NavProbe {
  const o = new THREE.Vector3();
  const d = new THREE.Vector3();
  const ray = (x: number, y: number, z: number, len: number) => {
    o.set(x, y, z);
    return !!g.physics.raycast(o, d, len, Layer.World);
  };
  const cells = () => (g as { interiors?: Cells }).interiors;
  let lineOf: string | null = null;
  let line: Point3[] = [];
  const feeler: Feeler = {
    ahead: (x, y, z, dx, dz, len) => {
      d.set(dx, 0, dz);
      return ray(x, y, z, len);
    },
    below: (x, y, z, len) => g.physics.raycast(o.set(x, y, z), d.set(0, -1, 0), len, Layer.World)?.point.y ?? null,
  };
  return {
    blocked: (ax, az, bx, bz, y, r) => {
      let dx = bx - ax;
      let dz = bz - az;
      const L = Math.hypot(dx, dz);
      if (L < 0.05) return false;
      dx /= L;
      dz /= L;
      // Follow the lie of the land so a slope isn't a wall.
      const hm = (g as { heightmap?: { heightAt(x: number, z: number): number } }).heightmap;
      const rise = hm ? hm.heightAt(bx, bz) - hm.heightAt(ax, az) : 0;
      const k = Math.hypot(L, rise);
      d.set((dx * L) / k, rise / k, (dz * L) / k);
      const sx = -dz * r * 0.9;
      const sz = dx * r * 0.9;
      const flat = ray(ax, y + 0.55, az, k) || ray(ax, y + 1.25, az, k) || ray(ax + sx, y + 0.9, az + sz, k) || ray(ax - sx, y + 0.9, az - sz, k);
      // Indoors the ground doesn't say where the stairs are: feel the way, a tread at a time.
      return flat && !(cells()?.current?.() && climbs(feeler, ax, az, dx, dz, L, y));
    },
    findPath: (ax, az, bx, bz, ay, by) => {
      const cell = cells()?.current?.();
      if (cell) {
        // (the streets above are no way across a room)
        if (ay === undefined || by === undefined || Math.abs(ay - by) < FLAT) return null;
        if (cell !== lineOf) (lineOf = cell), (line = cells()?.routeWorld?.(cell) ?? []);
        return line.length > 1 ? alongLine(line, { x: ax, y: ay, z: az }, { x: bx, y: by, z: bz }) : null;
      }
      const nav = (g as unknown as { population?: { nav?: { findPath?(ax: number, az: number, bx: number, bz: number): NavPoint[] | null | 'busy' } } }).population?.nav;
      if (!nav?.findPath) return null;
      try {
        const p = nav.findPath(ax, az, bx, bz);
        // A lone point at the goal is the service's "unknown ground, go straight": no help here.
        if (p && p !== 'busy' && p.length === 1 && Math.hypot(p[0].x - bx, p[0].z - bz) < 0.5) return null;
        return p;
      } catch {
        return null;
      }
    },
  };
}
