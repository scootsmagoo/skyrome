/**
 * NavGrid sampler backed by the Rapier world: one downward ray finds the floor, one capsule
 * overlap test between knee and head height says whether a person fits. Only `Layer.World`
 * colliders count (characters, triggers and projectiles are ignored).
 *
 * The ray starts a few metres above the reference ground (the heightmap when there is one), so
 * podia and steps are found but roofs, upper floors and arcade vaults above are not. The crowd
 * lives at street level: a raised floor with walkable ground under it (an arena's seating over
 * its gate tunnels, a gallery over a portico) is sampled at the ground beneath.
 */
import { ALL_LAYERS, groups, Layer, RAPIER, type Physics } from '../../core/Physics';
import { NAV_MAX_SLOPE_DEG, NAV_MAX_STEP } from '../../core/traversal';
import type { CellSample, CellSampler } from './navgrid';

export interface PhysicsSamplerOptions {
  /** Reference ground height under a point (default: `fallbackY`). */
  refHeight?: (x: number, z: number) => number | null | undefined;
  fallbackY?: number;
  /** Ray starts this far above the reference ground (default 5.5 m). */
  above?: number;
  /** And searches this far down (default 14 m). */
  depth?: number;
  /** Person radius for the clearance test (default 0.28 m). */
  radius?: number;
  /**
   * The floor of a bridge over this point, if there is one. The ground under a bridge is the river bed, far
   * below and open: without this the crowd's way across, and the player's route, was along the bottom of the Tiber.
   */
  deck?: (x: number, z: number) => number | null;
}

/** A floor this far above the street (m) is checked for walkable ground beneath it. */
const UPPER = 1.8;
/** Off-centre clearance probes (m) for cells a passage only partly covers. */
const SUB_OFFSET = 0.3;
/** A cast this short started inside a shape. */
const INSIDE = 1e-4;
/**
 * The person-shaped clearance test starts this far above the floor (m) and ends at head height.
 * Anything taller than the step-up assist climbs (NAV_MAX_STEP) is a wall to an NPC: it used to
 * start at 0.5 m, so a 0.3 to 0.5 m barrier (a low wall, a trough, a stall counter, a fountain
 * rim) read as open floor and the crowd walked into it. `?navlow=0` restores 0.5 for A/B runs.
 */
const CLEAR_FROM = typeof location !== 'undefined' && new URLSearchParams(location.search).get('navlow') === '0' ? 0.5 : NAV_MAX_STEP + 0.05;
/** Link rays: heights above the floor (knee, chest) and offsets across the link (centre line, then either side). */
const LINK_HEIGHTS = [CLEAR_FROM === 0.5 ? 0.7 : NAV_MAX_STEP + 0.15, 1.4];
const LINK_SIDES = [0, SUB_OFFSET, -SUB_OFFSET];
const CLEAR_TO = 1.75;
/** `?navlinks=0` leaves every link open (the NavGrid before the thin-wall test, for A/B runs). */
const LINKS_ON = typeof location === 'undefined' || new URLSearchParams(location.search).get('navlinks') !== '0';
/**
 * Terrain steeper than NAV_MAX_SLOPE_DEG is no floor for the planner: a bank (the Palatine's above the Via Nova at
 * about (148, 118) runs at 45 to 60 degrees) reads as cells with rises a flight of steps also has, and paths ran along
 * its foot, where the body catches on ground too steep to climb. Only bare terrain counts (the floor found is the
 * reference ground itself): stairs and ramps are colliders of their own, their treads level. The slope comes from the
 * reference heights 0.5 m either side (four lookups: it agrees with the heightfield's own normal in 97 % of the cells
 * of that bank, and a ray that returns the normal costs half as much again as the floor ray).
 * `?navslope=0` turns it off for A/B runs.
 */
const STEEP_RISE = Math.tan((NAV_MAX_SLOPE_DEG * Math.PI) / 180);
const SLOPE_ON = typeof location === 'undefined' || new URLSearchParams(location.search).get('navslope') !== '0';
/** The floor is the reference ground itself (bare terrain) within this (m). */
const ON_GROUND = 0.05;

export class PhysicsCellSampler implements CellSampler {
  private readonly ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
  private readonly capsule: InstanceType<typeof RAPIER.Capsule>;
  private readonly rot = { x: 0, y: 0, z: 0, w: 1 };
  private readonly pos = { x: 0, y: 0, z: 0 };
  private readonly filter = groups(ALL_LAYERS, Layer.World);
  /** Overrides `fallbackY` for the reference height (e.g. the player's feet). */
  fallbackY: number;
  private readonly above: number;
  private readonly depth: number;

  constructor(
    private readonly physics: Physics,
    private readonly opts: PhysicsSamplerOptions = {},
  ) {
    const r = opts.radius ?? 0.28;
    // Spans CLEAR_FROM (just above what the step-up assist climbs) to 1.75 m above the floor.
    this.capsule = new RAPIER.Capsule((CLEAR_TO - CLEAR_FROM - 2 * r) / 2, r);
    this.fallbackY = opts.fallbackY ?? 0;
    this.above = opts.above ?? 5.5;
    this.depth = opts.depth ?? 14;
  }

  sample(x: number, z: number, out: CellSample): void {
    const ref = this.opts.refHeight?.(x, z) ?? this.fallbackY;
    const deck = this.opts.deck?.(x, z) ?? null;
    // A bridge is its deck and nothing under it (where a ramp has run into the bank, the bank is the floor).
    if (deck !== null && deck > ref - 0.3) {
      const on = this.floorBelow(x, z, deck + 1.2);
      const fit = on && !on.inside && on.h > deck - 1 ? this.clear(x, on.h, z) : -1;
      out.h = fit >= 0 ? on!.h : deck;
      out.walkable = fit >= 0;
      out.off = fit > 0 ? fit : 0;
      return;
    }
    const top = this.floorBelow(x, z, ref + this.above);
    if (!top) {
      out.h = NaN;
      out.walkable = false;
      return;
    }
    out.h = top.h;
    const fit = top.inside || this.steep(x, z, top.h) ? -1 : this.clear(x, top.h, z);
    out.walkable = fit >= 0;
    out.off = fit > 0 ? fit : 0;
    // A floor well above the street (seating, a gallery, a deck): when there is open, walkable
    // street-level ground beneath it (a tunnel under the seats, a street under a gallery), the
    // crowd walks there. A solid podium or terrace fails the clearance test and keeps its top.
    if (!top.inside && top.h - ref > UPPER) {
      // Down through whatever lies between (a tunnel's vault under the seats) to street level.
      let y = top.h - 0.05;
      for (let k = 0; k < 4; k++) {
        const low = this.floorBelow(x, z, y);
        if (!low || low.inside || low.h < ref - 1) break;
        const lowFit = low.h - ref <= UPPER && top.h - low.h > 1.9 ? this.clear(x, low.h, z) : -1;
        if (lowFit >= 0) {
          out.h = low.h;
          out.walkable = true;
          out.off = lowFit;
          break;
        }
        y = low.h - 0.05;
      }
    }
  }

  private readonly linkRay = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 });

  /**
   * Is the way from one cell centre to the next free of a wall? Rays at knee and chest height along
   * the link (following the floor), on the centre line and 0.3 m to either side (a doorway that does
   * not line up with the grid must not read as a wall): the way is open when any one of the three
   * lines is clear at both heights. A wall thinner than a cell between two centres blocks all three.
   */
  link(x0: number, z0: number, h0: number, x1: number, z1: number, h1: number): boolean {
    if (!LINKS_ON) return true;
    const dx = x1 - x0, dz = z1 - z0;
    const L = Math.hypot(dx, dz);
    const ux = dx / L, uz = dz / L;
    const world = this.physics.world;
    const ray = this.linkRay;
    for (const side of LINK_SIDES) {
      let clearLine = true;
      for (const hh of LINK_HEIGHTS) {
        const ox = x0 - uz * side, oz = z0 + ux * side;
        const vx = x1 - uz * side - ox, vy = h1 - h0, vz = z1 + ux * side - oz;
        const len = Math.hypot(vx, vy, vz);
        ray.origin.x = ox;
        ray.origin.y = h0 + hh;
        ray.origin.z = oz;
        ray.dir.x = vx / len;
        ray.dir.y = vy / len;
        ray.dir.z = vz / len;
        if (world.castRay(ray, len, false, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, this.filter)) {
          clearLine = false;
          break;
        }
      }
      if (clearLine) return true;
    }
    return false;
  }

  /** Is the floor at (x, h, z) bare terrain steeper than NAV_MAX_SLOPE_DEG? */
  private steep(x: number, z: number, h: number): boolean {
    const ref = this.opts.refHeight;
    if (!SLOPE_ON || !ref) return false;
    const g = ref(x, z);
    if (g === null || g === undefined || Math.abs(h - g) > ON_GROUND) return false;
    const e = 0.5;
    const hx = (ref(x + e, z) ?? g) - (ref(x - e, z) ?? g);
    const hz = (ref(x, z + e) ?? g) - (ref(x, z - e) ?? g);
    return hx * hx + hz * hz > (2 * e * STEEP_RISE) ** 2;
  }

  /**
   * The first floor below `y` (searching `depth` down). A ray that starts inside something (an
   * overhead beam, a floor slab, a gallery, a massing box) continues from where it leaves it;
   * `inside` is set when it never got out (a wall, solid to the floor).
   */
  private floorBelow(x: number, z: number, y: number): { h: number; inside: boolean } | null {
    const world = this.physics.world;
    const o = this.ray.origin;
    o.x = x;
    o.y = y;
    o.z = z;
    // A solid ray cast reports exactly 0 when it starts inside a shape.
    let hit = world.castRay(this.ray, this.depth, true, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, this.filter);
    for (let i = 0; i < 4 && hit && hit.timeOfImpact < INSIDE; i++) {
      const exit = world.castRay(this.ray, this.depth, false, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, this.filter);
      // Out through the far side (or, starting on a boundary between stacked blocks, a nudge).
      o.y -= exit && exit.timeOfImpact > 1e-3 ? exit.timeOfImpact + 0.02 : 0.03;
      hit = world.castRay(this.ray, this.depth, true, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, this.filter);
    }
    if (!hit) return null;
    return { h: o.y - hit.timeOfImpact, inside: hit.timeOfImpact < INSIDE };
  }

  /**
   * Room for a person standing on a floor at `h` (knee to head height clear) at the cell centre,
   * or failing that at one of four points a little off it: a gate or doorway that doesn't line up
   * with the grid (a rotated building) must not read as a wall because its jamb grazes a centre.
   * Returns 0 for the centre, 1 to 4 for the offset that fits (CellSample.off: paths pass through
   * that point, not the tight centre), -1 when nothing fits.
   */
  private clear(x: number, h: number, z: number): number {
    if (this.fits(x, h, z)) return 0;
    const d = SUB_OFFSET;
    if (this.fits(x + d, h, z)) return 1;
    if (this.fits(x - d, h, z)) return 2;
    if (this.fits(x, h, z + d)) return 3;
    if (this.fits(x, h, z - d)) return 4;
    return -1;
  }

  private fits(x: number, h: number, z: number): boolean {
    this.pos.x = x;
    this.pos.y = h + CLEAR_FROM + (CLEAR_TO - CLEAR_FROM) / 2;
    this.pos.z = z;
    return !this.physics.world.intersectionWithShape(this.pos, this.rot, this.capsule, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, this.filter);
  }
}
