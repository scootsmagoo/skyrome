/**
 * The quest route (`game.questRoute`): the way from the player to the tracked quest's next
 * objective, kept up to date for the minimap, the big map and the in-world guide.
 *
 * - The objective comes from the HUD (the same one the compass and the world chevron show).
 * - It plans with src/nav/plan.ts: streets outside, the nav grid near the player, cell routes
 *   inside interiors, and doors between them.
 * - It replans when the objective changes or moves (a person walking), when the player uses a
 *   door, or when the player strays from the route; at most once a second. A plan that finds no
 *   street route (a straight line) or no way at all backs off: 2, 4, 8 … 30 s before the next try.
 * - It corrects itself: it replans once when the nav grid round the objective is first built (the
 *   lead-out is then drawn round the walls on the grid instead of straight), and when the player
 *   has pushed along it for 3 s without gaining (a street link found walled is cut first).
 * - Nothing runs while every route display is off (Settings → Interface).
 */
import type { Game, System } from '../core/Game';
import type { MarkerTarget } from '../quests/types';
import { judged, lineOk, planRoute, type DoorLink, type Endpoint, type GridLike, type Leg, type P3, type PlanStatus, type PlanWorld } from './plan';
import { closest } from './polyline';
import { StreetRouter } from './streetRouter';

declare module '../core/Game' {
  interface Game {
    questRoute?: QuestRoute;
  }
}

/** What the route leads to (the HUD's objective). */
export interface RouteGoal {
  /** Identity of the objective: a new key replans at once. */
  key: string;
  x: number;
  y: number;
  z: number;
  target?: MarkerTarget;
}

export type RouteStatus = 'none' | 'streets' | 'direct' | 'failed' | 'arrived';

/** Tuning (game metres and seconds). */
export const ROUTE = {
  every: 0.2,
  /** Off the route by more than this (outside / in a cell) replans. */
  offRoute: 9,
  offRouteCell: 3,
  /** The objective moved this far from the route's end: replan (a person walking). */
  goalMoved: 12,
  /** Within this of the objective: arrived (the route hides). */
  arrive: 4,
  /** Least time between two plans. */
  minGap: 1,
  minGapMoving: 2.5,
  backoffMax: 30,
  /** Pushing along the route this long (s) without gaining `stallGain` m of it: the way is blocked, replan. */
  stall: 3,
  stallGain: 0.75,
  /** A street link within this (m) of where the player stalled is the one cut… */
  stallLink: 4,
  /** …and only when the player moved less than this (m) over the stall (stuck, not wandering beside the route). */
  stallStuck: 1.5,
  /** A link cut so is tried again after this long (s): it may have been a person standing in a gateway. */
  cutFor: 60,
  /** The route's links are looked at again this often (s) as the grid builds round them (a blocked one replans). */
  linkCheck: 1,
  /** …and the line drawn for the next this many metres (a block's walls come in 30 m off, the grid is built to 80). */
  ahead: 45,
};

export class QuestRoute implements System {
  readonly name = 'questRoute';
  readonly priority = 905;
  /** The legs from the player to the objective: legs[0] is walked in the player's place. */
  readonly legs: Leg[] = [];
  /** Bumped whenever the legs change (displays cache on it). */
  version = 0;
  status: RouteStatus = 'none';
  /** How far along legs[0] the player stands (m): the displays draw from here on. */
  along = 0;
  /** Where the player is (null = outside, else the cell id), as of the last check. */
  place: string | null = null;
  readonly stats = { plans: 0, failures: 0, lastMs: 0, maxMs: 0, gridReplans: 0, stallReplans: 0, linkReplans: 0, doorReplans: 0, cuts: 0 };

  /** Street routes wanted (else doors only). */
  private full = true;
  private router: StreetRouter | null = null;
  private routerSource: unknown = null;
  private timer = 0;
  private clock = 0;
  private nextPlanAt = 0;
  private failures = 0;
  private goalKey = '';
  private goal: Endpoint = { x: 0, y: 0, z: 0, cell: null };
  private seg = 0;
  /** Was the objective's nav grid built when the route was planned? (Its first build replans once.) */
  private goalGridAtPlan = true;
  /** …and the player's (the same). */
  private startGridAtPlan = true;
  private lastPlanAt = -Infinity;
  /** Pushing without gaining: since when (s of pushing), and how far along the route it started. */
  private stallT = 0;
  private stallAlong = 0;
  private readonly stallAt = { x: 0, z: 0 };
  /** The links of legs[0] the grid could judge when it was planned (by index), and when they were last looked at. */
  private judgedAtPlan: boolean[] = [];
  /** The line ahead was open when it was planned (one that was not is the best there is: no use asking again). */
  private aheadAtPlan = true;
  /** `grid.changes` at the last look: the line is tested again only when something came in. */
  private gridSeen = 0;
  private lastLinkCheck = -Infinity;
  private readonly stallCuts: { a: number; b: number; until: number }[] = [];
  private readonly c = closest();
  private readonly world: PlanWorld;

  constructor(
    private readonly game: Game,
    private readonly source: () => RouteGoal | null,
  ) {
    this.world = {
      router: null,
      grid: null,
      cellRoute: (cell) => this.game.interiors?.routeWorld(cell) ?? [],
      doors: () => this.doors(),
    };
  }

  /**
   * Any display wants the street route (the maps, the minimap or the trail on the ground). When
   * none does, only the doors are worked out (straight legs, no searches): the compass and the
   * chevron still lead to the door of an interior first.
   */
  get wanted(): boolean {
    const s = this.game.settings.data;
    return s.routeOnMaps !== false || s.routeInWorld === true;
  }

  /** Forget the route (it is planned again on the next check). */
  invalidate() {
    this.goalKey = '';
    this.nextPlanAt = 0;
    this.failures = 0;
  }

  update(dt: number) {
    this.clock += dt;
    this.timer += dt;
    if (this.timer < ROUTE.every) return;
    this.timer = 0;
    // The nav grid learns the bare ground's height (the terrain), so steep bare ground is never taken for a flight of
    // steps (NavGrid.canStep, NAV_FLIGHT_MAX_DEG): the routes and the crowd both walk on it.
    const navGrid = this.game.population?.grid;
    if (navGrid && navGrid.ground === null && this.game.heightmap) {
      const hm = this.game.heightmap;
      navGrid.ground = (x, z) => hm.heightAt(x, z);
    }
    const full = this.wanted;
    if (full !== this.full) {
      this.full = full;
      this.invalidate();
    }
    const g = this.source();
    const p = this.game.player?.position;
    if (!g || !p) {
      this.clear('none');
      return;
    }
    const interiors = this.game.interiors;
    const place = interiors?.current() ?? null;
    const placeChanged = place !== this.place;
    this.place = place;
    // Through a door: the old legs are behind you, plan at once (even mid back-off).
    if (placeChanged) this.nextPlanAt = 0;
    const goalChanged = g.key !== this.goalKey;
    if (goalChanged) {
      this.goalKey = g.key;
      this.failures = 0;
      this.nextPlanAt = 0;
      this.goal.cell = goalCell(g.target) ?? interiors?.cellAt(g) ?? null;
    }
    const moved = Math.hypot(g.x - this.goal.x, g.z - this.goal.z) > ROUTE.goalMoved;
    if (goalChanged || moved) {
      this.goal.x = g.x;
      this.goal.y = g.y;
      this.goal.z = g.z;
    }
    // There: nothing left to show (the chevron fades out too).
    if (place === this.goal.cell && Math.hypot(g.x - p.x, g.z - p.z) < ROUTE.arrive && Math.abs(g.y - p.y) < 3) {
      this.clear('arrived');
      return;
    }
    // Where the player stands on the route, searching near the last spot (a route can loop back).
    let off = Infinity;
    const leg = this.legs[0];
    if (leg && leg.cell === place && leg.line.n) {
      // Feet height counts in a cell (a stair's turns share their plan); street legs have no heights.
      const y = place === null ? NaN : p.y;
      const c = leg.line.closest(p.x, p.z, this.c, this.seg - 2, this.seg + 40, y);
      if (c.d > 6) leg.line.closest(p.x, p.z, c, 0, leg.line.n - 1, y);
      this.seg = c.seg;
      this.along = c.along;
      off = c.d;
    }
    const strayed = full && off > (place === null ? ROUTE.offRoute : ROUTE.offRouteCell);
    const need = goalChanged || placeChanged || moved || strayed || !this.legs.length;
    if (need && this.clock >= this.nextPlanAt) {
      this.plan(p, place, moved && !goalChanged);
      return;
    }
    // Self-correction (outside, on the streets): never more than once a second, but past a back-off.
    if (!full || place !== null || !this.legs.length || this.clock - this.lastPlanAt < ROUTE.minGap) return;
    const grid = this.game.population?.grid;
    if (!this.startGridAtPlan && grid?.ready(p.x, p.z)) {
      // Planned before the grid round the player was built (just after a teleport, the game's first route): the
      // lead-in and the first links can be judged now.
      this.stats.gridReplans++;
      this.plan(p, place, false);
      return;
    }
    if (!this.goalGridAtPlan && this.goal.cell === null && grid?.ready(this.goal.x, this.goal.z)) {
      // The objective's grid is built now: the lead-out can be drawn round the walls.
      this.stats.gridReplans++;
      this.plan(p, place, false);
      return;
    }
    if (grid && this.clock - this.lastLinkCheck >= ROUTE.linkCheck) {
      this.lastLinkCheck = this.clock;
      if (this.doorMoved()) {
        // A named room's door is hung on the wall behind its place when the player is near enough for the wall to
        // stand: until then the route ends at the place, and the door may be a house further along.
        this.stats.doorReplans++;
        this.plan(p, place, false);
        return;
      }
      if (this.linkNowBlocked(grid)) {
        // The city's colliders came in round a link ahead: the grid now finds it blocked (drawn round, or cut).
        this.stats.linkReplans++;
        this.plan(p, place, false);
        return;
      }
      const seen = this.gridSeen;
      this.gridSeen = grid.changes ?? 0;
      if (this.aheadAtPlan && this.gridSeen !== seen && !this.aheadOpen(grid, p)) {
        // The same for the line drawn on the grid (out of a door, round a corner): it was open ground until the
        // block's walls stood there.
        this.stats.linkReplans++;
        this.plan(p, place, false);
        return;
      }
    }
    if (this.stalled(off, p)) {
      // Stuck against something (barely moved): the street link there is walled; else just a better plan from here.
      if (Math.hypot(p.x - this.stallAt.x, p.z - this.stallAt.z) < ROUTE.stallStuck) this.cutAt(p.x, p.z);
      this.stats.stallReplans++;
      this.plan(p, place, false);
    }
  }

  /** Is the door the first leg ends at somewhere else than when it was planned? */
  private doorMoved(): boolean {
    const leg = this.legs[0];
    if (!leg?.door?.startsWith('into:') || !leg.line.n) return false;
    const at = this.doors().find((d) => d.id === leg.door)?.at;
    const n = leg.line.n - 1;
    return !!at && Math.hypot(at.x - leg.line.x(n), at.z - leg.line.z(n)) > 0.7;
  }

  /** Can the next `ROUTE.ahead` m of the line be walked, as far as the grid knows? */
  private aheadOpen(grid: GridLike, p: P3): boolean {
    const line = this.legs[0]?.line;
    if (!line || this.legs[0].cell !== null) return true;
    // (cell to cell, as the grid's own path is drawn: a player half a cell to one side grazes every corner)
    const mid = (v: number) => Math.floor(v) + 0.5;
    let [x, z, far] = [p.x, p.z, 0];
    for (let i = this.seg + 1; i < line.n && far < ROUTE.ahead; i++) {
      const [bx, bz] = [line.x(i), line.z(i)];
      if (!grid.ready(x, z) || !grid.ready(bx, bz)) return true;
      if (!grid.lineWalkable(x, z, bx, bz) && !grid.lineWalkable(mid(x), mid(z), mid(bx), mid(bz))) return false;
      far += Math.hypot(bx - x, bz - z);
      (x = bx), (z = bz);
    }
    return true;
  }

  /** A street link of the route the grid could not judge when it was planned, built now and blocked. */
  private linkNowBlocked(grid: GridLike): boolean {
    const ns = this.legs[0]?.nodes;
    const r = this.router;
    if (!ns || !r || this.legs[0].cell !== null) return false;
    for (let k = 0; k + 1 < ns.length; k++) {
      if (this.judgedAtPlan[k]) continue;
      const ax = r.x[ns[k]], az = r.z[ns[k]], bx = r.x[ns[k + 1]], bz = r.z[ns[k + 1]];
      if (!judged(grid, ax, az, bx, bz)) continue;
      this.judgedAtPlan[k] = true;
      if (!lineOk(grid, ax, az, bx, bz)) return true;
    }
    return false;
  }

  /** Has the player pushed along the route for `ROUTE.stall` s without gaining on it? (Checked every `ROUTE.every`.) */
  private stalled(off: number, p: P3): boolean {
    // (the axes, not the keys: a thumbstick pushes too)
    const m = this.game.input?.moveAxes();
    const pushing = !!m && Math.hypot(m.x, m.z) > 0.2;
    if (!pushing || off > ROUTE.offRoute || this.along > this.stallAlong + ROUTE.stallGain) {
      this.stallT = 0;
      this.stallAlong = this.along;
      this.stallAt.x = p.x;
      this.stallAt.z = p.z;
      return false;
    }
    this.stallT += ROUTE.every;
    if (this.stallT < ROUTE.stall) return false;
    this.stallT = 0;
    return true;
  }

  /** Cut the street link of the route's first leg that the player stalled on (if the stall is on one). */
  private cutAt(x: number, z: number) {
    const leg = this.legs[0];
    const r = this.router;
    const ns = leg?.nodes;
    if (!r || !ns || ns.length < 2) return;
    let best = -1;
    let bd = ROUTE.stallLink;
    for (let k = 0; k + 1 < ns.length; k++) {
      const d = segDist(x, z, r.x[ns[k]], r.z[ns[k]], r.x[ns[k + 1]], r.z[ns[k + 1]]);
      if (d < bd) ((bd = d), (best = k));
    }
    if (best >= 0 && r.cut(ns[best], ns[best + 1])) {
      this.stats.cuts++;
      this.stallCuts.push({ a: ns[best], b: ns[best + 1], until: this.clock + ROUTE.cutFor });
    }
  }

  private plan(p: P3, place: string | null, moving: boolean) {
    const t0 = performance.now();
    this.world.router = this.full ? this.streets() : null;
    while (this.stallCuts.length && this.stallCuts[0].until <= this.clock) {
      const c = this.stallCuts.shift()!;
      this.router?.uncut(c.a, c.b);
    }
    this.world.grid = this.full ? (this.game.population?.grid ?? null) : null;
    let status: PlanStatus;
    try {
      status = planRoute(this.world, { x: p.x, y: p.y, z: p.z, cell: place }, this.goal, this.legs);
    } catch (err) {
      console.warn('[questRoute] plan failed', err);
      this.legs.length = 0;
      status = 'failed';
    }
    const ms = performance.now() - t0;
    this.stats.plans++;
    this.stats.lastMs = ms;
    this.stats.maxMs = Math.max(this.stats.maxMs, ms);
    this.seg = 0;
    this.along = 0;
    this.status = status;
    this.version++;
    this.lastPlanAt = this.clock;
    this.stallT = 0;
    this.stallAlong = 0;
    this.stallAt.x = p.x;
    this.stallAt.z = p.z;
    const grid = this.world.grid;
    this.goalGridAtPlan = !grid || this.goal.cell !== null || grid.ready(this.goal.x, this.goal.z);
    this.startGridAtPlan = !grid || place !== null || grid.ready(p.x, p.z);
    this.judgedAtPlan.length = 0;
    const ns = this.legs[0]?.nodes;
    const r = this.world.router;
    if (grid && r && ns) for (let k = 0; k + 1 < ns.length; k++) this.judgedAtPlan.push(judged(grid, r.x[ns[k]], r.z[ns[k]], r.x[ns[k + 1]], r.z[ns[k + 1]]));
    this.aheadAtPlan = !!grid && this.aheadOpen(grid, p);
    this.gridSeen = grid?.changes ?? 0;
    this.lastLinkCheck = this.clock;
    if (status === 'streets' || (!this.full && status === 'direct')) {
      this.failures = 0;
      this.nextPlanAt = this.clock + (moving ? ROUTE.minGapMoving : ROUTE.minGap);
    } else {
      // No street route (a straight line) or no way at all: back off before trying again.
      this.failures++;
      this.stats.failures++;
      this.nextPlanAt = this.clock + Math.min(ROUTE.backoffMax, 2 ** this.failures);
    }
  }

  private clear(status: RouteStatus) {
    if (this.status === status && !this.legs.length) return;
    this.legs.length = 0;
    this.status = status;
    this.along = 0;
    this.seg = 0;
    this.version++;
    if (status === 'none') this.goalKey = '';
  }

  /** The street router over game.streets, rebuilt if the graph object changes. */
  private streets(): StreetRouter | null {
    const g = this.game.streets;
    if (!g) return null;
    if (g !== this.routerSource) {
      this.routerSource = g;
      this.router = new StreetRouter(g);
      this.stallCuts.length = 0;
    }
    return this.router;
  }

  /** Every interior door as a link between places, in world coordinates. */
  private doors(): DoorLink[] {
    const it = this.game.interiors;
    if (!it) return [];
    const out: DoorLink[] = [];
    for (const def of it.all()) {
      const doors = def.doors ?? [];
      // A named room's street door is hung on the front of its house, not listed here: the way in is the way out, backwards.
      const hung = !doors.some((d) => d.from === null && d.to.interior === def.id);
      for (const d of doors) {
        const at = typeof d.at === 'function' ? d.at(this.game) : d.at;
        const to = typeof d.to.position === 'function' ? d.to.position(this.game) : d.to.position;
        if (!at || !to) continue;
        const atW = d.from === null ? at : it.toWorld(d.from, at);
        const exitW = d.to.interior === null ? to : it.toWorld(d.to.interior, to);
        if (!atW || !exitW) continue;
        // A locked door is still the way (the quest opens it); the route leads to it.
        out.push({ id: d.id, from: d.from, to: d.to.interior, at: { x: atW.x, y: atW.y, z: atW.z }, exit: { x: exitW.x, y: exitW.y, z: exitW.z } });
        if (hung && d.from === def.id && d.to.interior === null) out.push({ id: `into:${def.id}`, from: null, to: def.id, at: { x: exitW.x, y: exitW.y, z: exitW.z }, exit: { x: atW.x, y: atW.y, z: atW.z } });
      }
    }
    return out;
  }
}

/** Distance from (x, z) to the segment a–b (plan). */
function segDist(x: number, z: number, ax: number, az: number, bx: number, bz: number): number {
  const ex = bx - ax;
  const ez = bz - az;
  const l2 = ex * ex + ez * ez;
  const t = l2 > 1e-9 ? Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / l2)) : 0;
  return Math.hypot(ax + ex * t - x, az + ez * t - z);
}

/** The cell a marker names (`interior:<cell>:<spot>`), if any. */
export function goalCell(t: MarkerTarget | undefined): string | null {
  if (!t || t.kind !== 'location') return null;
  const m = /^interior:([^:]+):/.exec(t.id);
  return m ? m[1] : null;
}
