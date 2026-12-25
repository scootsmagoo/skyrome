/**
 * The quest route (src/nav): the street router, the polyline, the planner's legs through doors.
 */
import { describe, expect, it } from 'vitest';
import type { Game } from '../src/core/Game';
import { QuestRoute } from '../src/nav/QuestRoute';
import { NavGrid } from '../src/ai/life/navgrid';
import { FakeWorld } from './npc-fakes';
import { cellLeg, doorChain, doublesBack, planRoute, streetLeg, type DoorLink, type GridLike, type Leg, type PlanWorld } from '../src/nav/plan';
import { Polyline, closest } from '../src/nav/polyline';
import { StreetRouter } from '../src/nav/streetRouter';

/** A w×h street grid, `step` m apart, node i = z * w + x. */
function gridGraph(w: number, h: number, step = 20, skip?: (a: number, b: number) => boolean) {
  const nodes: { id: number; x: number; z: number }[] = [];
  const edges: [number, number, number][] = [];
  for (let z = 0; z < h; z++) for (let x = 0; x < w; x++) nodes.push({ id: z * w + x, x: x * step, z: z * step });
  for (let z = 0; z < h; z++)
    for (let x = 0; x < w; x++) {
      const i = z * w + x;
      if (x + 1 < w && !skip?.(i, i + 1)) edges.push([i, i + 1, 4]);
      if (z + 1 < h && !skip?.(i, i + w)) edges.push([i, i + w, 4]);
    }
  return { nodes, edges };
}

describe('StreetRouter', () => {
  it('finds the shortest way along the streets', () => {
    const r = new StreetRouter(gridGraph(10, 10));
    const path = r.route(0, 99)!;
    expect(path[0]).toBe(0);
    expect(path[path.length - 1]).toBe(99);
    // 18 blocks of 20 m: 19 nodes on a Manhattan path.
    expect(path.length).toBe(19);
    for (let i = 1; i < path.length; i++) expect(Math.abs(path[i] - path[i - 1]) === 1 || Math.abs(path[i] - path[i - 1]) === 10).toBe(true);
  });

  it('goes round a closed street', () => {
    // Cut every link across the middle row except at the far right.
    const r = new StreetRouter(gridGraph(6, 6, 20, (a, b) => b - a === 6 && Math.floor(a / 6) === 2 && a % 6 !== 5));
    const path = r.route(2 * 6 + 0, 3 * 6 + 0)!;
    expect(path).not.toBeNull();
    // Must pass the open link 17 → 23.
    expect(path.includes(17) && path.includes(23)).toBe(true);
  });

  it('labels components and keeps the nearest node to the route’s component', () => {
    const g = gridGraph(4, 1);
    g.nodes.push({ id: 100, x: 200, z: 0 }, { id: 101, x: 220, z: 0 });
    g.edges.push([100, 101, 4]);
    const r = new StreetRouter(g);
    expect(r.comp[0]).toBe(0);
    expect(r.comp[4]).toBe(1);
    expect(r.route(0, 4)).toBeNull();
    // Nearest to (205, 0) overall is the island; restricted to component 0 it is node 3.
    expect(r.nearest(205, 0, 300)).toBe(4);
    expect(r.nearest(205, 0, 300, 0)).toBe(3);
  });

  it('starts at the node on the way, not the nearest one behind you', () => {
    const r = new StreetRouter(gridGraph(10, 1));
    // Node 0 (x 0) is nearest to (9, 5), but node 1 (x 20) is on the way to x 180.
    expect(r.nearest(9, 5)).toBe(0);
    const p = r.routeBetween(9, 5, 180, 0)!;
    expect(p[0]).toBe(1);
    expect(p[p.length - 1]).toBe(9);
    // And it stops at the node nearest the goal from the right side: a goal at x 171 ends at 8 or 9.
    const q = r.routeBetween(9, 5, 171, 3)!;
    expect(q[q.length - 1]).toBeGreaterThanOrEqual(8);
  });

  it('routeBetween reaches across components only when it can, else uses the far nearest', () => {
    const g = gridGraph(4, 1);
    g.nodes.push({ id: 100, x: 400, z: 0 }, { id: 101, x: 420, z: 0 });
    g.edges.push([100, 101, 4]);
    const r = new StreetRouter(g);
    expect(r.routeBetween(0, 0, 410, 0)).toBeNull();
    expect(r.routeBetween(0, 0, 70, 0)).toEqual([0, 1, 2, 3]);
  });

  it('routes across a big graph quickly and repeatedly without drift', () => {
    const r = new StreetRouter(gridGraph(90, 90, 12));
    const t0 = performance.now();
    let len = 0;
    for (let i = 0; i < 20; i++) len = r.route(0, 90 * 90 - 1)!.length;
    expect(len).toBe(179);
    expect((performance.now() - t0) / 20).toBeLessThan(25);
  });
});

describe('StreetRouter ends (phase 4b)', () => {
  it('never starts or ends on a node with no link, or on a stray island, while the network is in reach', () => {
    const g = gridGraph(10, 10);
    // A lone node right by the start, and a two-node island right by the goal.
    const lone = g.nodes.length;
    g.nodes.push({ id: lone, x: 3, z: 3 });
    const i0 = g.nodes.length;
    g.nodes.push({ id: i0, x: 176, z: 176 }, { id: i0 + 1, x: 178, z: 172 });
    g.edges.push([i0, i0 + 1, 4]);
    const r = new StreetRouter(g);
    expect(r.deg[lone]).toBe(0);
    const path = r.routeBetween(2, 2, 177, 175, 45, 1.35, 220)!;
    expect(path).not.toBeNull();
    expect(path[0]).not.toBe(lone);
    expect(path[path.length - 1]).toBeLessThan(lone);
    expect(r.comp[path[0]]).toBe(0);
    expect(r.comp[path[path.length - 1]]).toBe(0);
    // Far from the network, an island is still an end (the nearest linked node).
    expect(r.ends(176, 176, 3, 1, [])).toEqual([i0]);
  });

  it('cuts a link for the session and puts it back', () => {
    const r = new StreetRouter(gridGraph(3, 1));
    expect(r.route(0, 2)).toEqual([0, 1, 2]);
    expect(r.cut(1, 2)).toBe(true);
    expect(r.linked(2, 1)).toBe(false);
    expect(r.route(0, 2)).toBeNull();
    expect(r.uncut(2, 1)).toBe(true);
    expect(r.route(0, 2)).toEqual([0, 1, 2]);
  });
});

describe('Polyline', () => {
  it('merges near points, measures and finds the closest point', () => {
    const l = new Polyline(2);
    l.push(0, 0, 0).push(0.1, 0, 0).push(10, 0, 0).push(10, 0, 10);
    expect(l.n).toBe(3);
    expect(l.length).toBeCloseTo(20);
    const c = l.closest(4, 3, closest());
    expect(c.seg).toBe(0);
    expect(c.d).toBeCloseTo(3);
    expect(c.along).toBeCloseTo(4);
    const p = l.pointAt(15, { x: 0, y: 0, z: 0, dx: 0, dz: 0 });
    expect(p.x).toBeCloseTo(10);
    expect(p.z).toBeCloseTo(5);
    expect(p.dz).toBeCloseTo(1);
  });

  it('tells the turns of a spiral stair apart by height', () => {
    // Two turns of a 1.5 m stair, 3 m apart in height: every point of the plan is on both.
    const l = new Polyline();
    for (let i = 0; i <= 36; i++) {
      const a = (i / 18) * Math.PI * 2;
      l.push(Math.sin(a) * 1.5, (i / 18) * 3, Math.cos(a) * 1.5, 0.05);
    }
    const c = closest();
    // Standing on the upper turn: with the feet height it is found there, not on the lower one.
    l.closest(0, 1.5, c, 0, l.n - 1, 3.1);
    expect(c.along).toBeGreaterThan(l.length / 2 - 1);
    expect(c.d).toBeLessThan(0.1);
    l.closest(0, 1.5, c, 0, l.n - 1, 0.1);
    expect(c.along).toBeLessThan(1);
  });

  it('interpolates known heights and passes over unknown ones', () => {
    const l = new Polyline();
    l.push(0, 2, 0).push(10, NaN, 0).push(20, 4, 0);
    const p = { x: 0, y: 0, z: 0, dx: 0, dz: 0 };
    expect(l.pointAt(5, p).y).toBe(2);
    expect(l.pointAt(15, p).y).toBe(4);
  });
});

describe('planner', () => {
  const noDoors: PlanWorld = { router: null, grid: null, cellRoute: () => [], doors: () => [] };
  const door = (id: string, from: string | null, to: string | null, at: [number, number, number], exit: [number, number, number]): DoorLink => ({
    id,
    from,
    to,
    at: { x: at[0], y: at[1], z: at[2] },
    exit: { x: exit[0], y: exit[1], z: exit[2] },
  });
  const doors = [
    door('stair:in', null, 'stair', [100, 10, 0], [100, -110, 1]),
    door('stair:out', 'stair', null, [100, -110, 1.5], [100, 10, -2]),
    door('stair:up', 'stair', 'top', [100, -80, 0], [100, 40, 0]),
    door('top:down', 'top', 'stair', [100, 40, 0.5], [100, -80, 0.5]),
  ];

  it('chains doors between places', () => {
    expect(doorChain(doors, null, null)).toEqual([]);
    expect(doorChain(doors, null, 'top')!.map((d) => d.id)).toEqual(['stair:in', 'stair:up']);
    expect(doorChain(doors, 'top', null)!.map((d) => d.id)).toEqual(['top:down', 'stair:out']);
    expect(doorChain(doors, null, 'nowhere')).toBeNull();
  });

  it('plans a leg per place, ending at each door', () => {
    const stair = [
      { x: 100, y: -110, z: 1 },
      { x: 101, y: -100, z: 0 },
      { x: 100, y: -90, z: -1 },
      { x: 100, y: -80, z: 0 },
    ];
    const world: PlanWorld = { router: null, grid: null, cellRoute: (c) => (c === 'stair' ? stair : []), doors: () => doors };
    const legs: Leg[] = [];
    const s = planRoute(world, { x: 0, y: 10, z: 0, cell: null }, { x: 100, y: 40, z: 1, cell: 'top' }, legs);
    expect(legs.map((l) => [l.cell, l.door])).toEqual([
      [null, 'stair:in'],
      ['stair', 'stair:up'],
      ['top', null],
    ]);
    // No street graph outside: that leg is a straight line, and says so.
    expect(s).toBe('direct');
    // The stair leg follows the cell's route up.
    const mid = legs[1].line;
    expect(mid.n).toBeGreaterThanOrEqual(4);
    expect(mid.y(mid.n - 1)).toBeCloseTo(-80);
  });

  it('fails when the places are not joined', () => {
    const legs: Leg[] = [];
    expect(planRoute(noDoors, { x: 0, y: 0, z: 0, cell: null }, { x: 0, y: 0, z: 0, cell: 'stair' }, legs)).toBe('failed');
    expect(legs.length).toBe(0);
  });

  it('walks a cell route in either direction', () => {
    const route = [0, 1, 2, 3, 4].map((i) => ({ x: i, y: i * 2, z: 0 }));
    const world: PlanWorld = { ...noDoors, cellRoute: () => route };
    const down = new Polyline();
    cellLeg(world, 'c', { x: 4, y: 8, z: 0 }, { x: 0, y: 0, z: 0 }, down);
    expect(down.x(0)).toBe(4);
    expect(down.x(down.n - 1)).toBe(0);
  });

  it('follows the streets from the player to the objective', () => {
    const router = new StreetRouter(gridGraph(10, 10));
    const line = new Polyline();
    const s = streetLeg({ ...noDoors, router }, { x: 3, y: 0, z: 2 }, { x: 178, y: 0, z: 181 }, line);
    expect(s).toBe('streets');
    expect(line.x(0)).toBe(3);
    expect(line.x(line.n - 1)).toBe(178);
    // About the Manhattan distance, not the straight line.
    expect(line.length).toBeGreaterThan(330);
    expect(line.length).toBeLessThan(380);
  });

  it('cuts straight to a far node when the nav grid says the line is clear', () => {
    const router = new StreetRouter(gridGraph(10, 10));
    // A grid that is built everywhere and open: lines are clear, so the lead skips nodes.
    const open: GridLike = { ready: () => true, lineWalkable: () => true, findPath: (_ax, _az, bx, bz) => [{ x: bx, z: bz }] };
    const line = new Polyline();
    streetLeg({ ...noDoors, router, grid: open }, { x: 0, y: 0, z: 0 }, { x: 60, y: 0, z: 0 }, line);
    // A short hop on an open grid is one straight line.
    expect(line.n).toBe(2);
  });

  it('to a court with its gate on the far side: by the street the gate is on, not the one behind the wall', () => {
    const w = new FakeWorld();
    // A court (x 40..80, z 12..44) with a gate in its north wall at x 58..62; a street either side.
    w.wall(40, 12, 80, 13);
    w.wall(40, 12, 41, 44);
    w.wall(79, 12, 80, 44);
    w.wall(40, 43, 58, 44);
    w.wall(62, 43, 80, 44);
    const grid = new NavGrid(w, { radius: 80 });
    grid.setFocus(60, 30);
    grid.buildAll();
    const nodes: { id: number; x: number; z: number }[] = [];
    const edges: [number, number, number][] = [];
    for (const z of [0, 60]) for (let x = -120; x <= 120; x += 20) nodes.push({ id: nodes.length, x, z });
    for (let i = 0; i < 12; i++) edges.push([i, i + 1, 4], [i + 13, i + 14, 4]);
    edges.push([0, 13, 4], [12, 25, 4]);
    const router = new StreetRouter({ nodes, edges });
    const goal = { x: 60, y: 0, z: 18 };
    const walk = grid.walks(goal.x, goal.z, 6000);
    expect(walk(60, 60)).toBeGreaterThan(41);
    expect(walk(60, 60)).toBeLessThan(48);
    expect(walk(60, 0)).toBeGreaterThan(90);
    const line = new Polyline();
    const way: number[] = [];
    streetLeg({ ...noDoors, router, grid }, { x: -118, y: 0, z: 1 }, goal, line, way);
    expect(nodes[way[way.length - 1]].z).toBe(60);
    // The last stretch goes in by the gate.
    let gate = false;
    for (let i = 1; i < line.n; i++) {
      const [z0, z1] = [line.z(i - 1), line.z(i)];
      if (z0 >= 43.5 && z1 < 43.5) gate = Math.abs(line.x(i - 1) + ((line.x(i) - line.x(i - 1)) * (z0 - 43.5)) / (z0 - z1) - 60) < 2;
    }
    expect(gate).toBe(true);
  });

  it('out of a court with its gate on the far side: starts from the street the gate is on when the near one cannot be walked to', () => {
    const w = new FakeWorld();
    // The same court, but the street behind it is walled off for the whole of the built grid.
    w.wall(-60, 12, 180, 13);
    w.wall(40, 12, 41, 44);
    w.wall(79, 12, 80, 44);
    w.wall(40, 43, 58, 44);
    w.wall(62, 43, 80, 44);
    const grid = new NavGrid(w, { radius: 80 });
    grid.setFocus(60, 30);
    grid.buildAll();
    grid.flood(60, 18, 1e6);
    const nodes: { id: number; x: number; z: number }[] = [];
    const edges: [number, number, number][] = [];
    for (const z of [0, 60]) for (let x = -120; x <= 120; x += 20) nodes.push({ id: nodes.length, x, z });
    for (let i = 0; i < 12; i++) edges.push([i, i + 1, 4], [i + 13, i + 14, 4]);
    edges.push([0, 13, 4], [12, 25, 4]);
    const router = new StreetRouter({ nodes, edges });
    const line = new Polyline();
    const way: number[] = [];
    streetLeg({ ...noDoors, router, grid }, { x: 60, y: 0, z: 18 }, { x: -118, y: 0, z: 1 }, line, way);
    expect(nodes[way[0]].z).toBe(60);
    // The first stretch goes out by the gate, not through the wall at z = 12.
    for (let i = 1; i < line.n && line.z(i - 1) < 59; i++) expect(line.z(i)).toBeGreaterThan(12.9);
  });

  it('draws a blocked link round on the grid, and cuts a walled one for another way', () => {
    // A 6 x 2 street grid 20 m apart; the link 2-3 (z = 0, x 40..60) is blocked on the grid.
    const router = new StreetRouter(gridGraph(6, 2));
    const blocked = (ax: number, az: number, bx: number, bz: number) => Math.max(az, bz) < 1 && Math.min(ax, bx) < 55 && Math.max(ax, bx) > 45;
    let round: { x: number; z: number }[] | null = [{ x: 50, z: 6 }, { x: 60, z: 0 }];
    const grid: GridLike = {
      ready: () => true,
      lineWalkable: (ax, az, bx, bz) => !blocked(ax, az, bx, bz),
      findPath: (ax, az, bx, bz) => (blocked(ax, az, bx, bz) ? round : [{ x: bx, z: bz }]),
    };
    const world: PlanWorld = { ...noDoors, router, grid };
    const a = { x: -0.5, y: 0, z: 0.4 };
    const b = { x: 100.5, y: 0, z: 0.4 };
    const line = new Polyline();
    streetLeg(world, a, b, line, []);
    // The way round (50, 6) is drawn between the nodes.
    const pts = Array.from({ length: line.n }, (_, i) => [line.x(i), line.z(i)]);
    expect(pts.some(([x, z]) => x === 50 && z === 6)).toBe(true);
    expect(router.cuts).toBe(0);
    // With no way round on the grid the link is cut and the route goes by the other street.
    round = null;
    const nodes: number[] = [];
    streetLeg(world, a, b, new Polyline(), nodes);
    expect(router.cuts).toBe(1);
    expect(router.linked(2, 3)).toBe(false);
    expect(nodes.some((n) => n >= 6)).toBe(true);
  });

  it('does not start at a node behind the wall of the court the player stands in', () => {
    // The street z = 0 is nearer than z = 20 and leads to the goal, but a wall runs along z = 4 as far as x = 50.
    const router = new StreetRouter(gridGraph(6, 2));
    const over = (ax: number, az: number, bx: number, bz: number) => (az - 4) * (bz - 4) < 0 && Math.min(ax, bx) < 50;
    const grid: GridLike = {
      ready: () => true,
      lineWalkable: (ax, az, bx, bz) => !over(ax, az, bx, bz),
      findPath: (ax, az, bx, bz) => (over(ax, az, bx, bz) ? null : [{ x: bx, z: bz }]),
      reachable: (x, z) => z > 4 || x > 50,
      settled: () => true,
    };
    const first = (g: GridLike) => {
      const nodes: number[] = [];
      streetLeg({ ...noDoors, router: new StreetRouter(gridGraph(6, 2)), grid: g }, { x: 21, y: 0, z: 9 }, { x: 100, y: 0, z: 0 }, new Polyline(), nodes);
      return nodes[0];
    };
    const open = (n: number) => grid.reachable!(router.x[n], router.z[n]);
    expect(open(first(grid))).toBe(true);
    // Labels that are not settled yet say nothing.
    expect(open(first({ ...grid, settled: () => false }))).toBe(false);
  });

  it('goes the long way round a wall rather than start behind it (the Argiletum, walled from the Forum)', () => {
    // As above, but the wall runs as far as x = 390: 660 m round, for a goal 80 m away on its other side.
    const g = gridGraph(21, 2);
    const at = (id: number) => g.nodes.find((n) => n.id === id)!;
    const walled = { ...g, edges: g.edges.filter(([p, q]) => at(p).z === at(q).z || at(p).x > 390) } as typeof g;
    const over = (ax: number, az: number, bx: number, bz: number) => (az - 4) * (bz - 4) < 0 && Math.min(ax, bx) < 390;
    const grid: GridLike = {
      ready: () => true,
      lineWalkable: (ax, az, bx, bz) => !over(ax, az, bx, bz),
      findPath: (ax, az, bx, bz) => (over(ax, az, bx, bz) ? null : [{ x: bx, z: bz }]),
      reachable: (x, z) => z > 4 || x > 390,
      settled: () => true,
    };
    const nodes: number[] = [];
    const router = new StreetRouter(walled);
    streetLeg({ ...noDoors, router, grid }, { x: 21, y: 0, z: 9 }, { x: 100, y: 0, z: -10 }, new Polyline(), nodes);
    expect(router.z[nodes[0]]).toBe(20);
    expect(Math.max(...nodes.map((n) => router.x[n]))).toBe(400);
  });

  it('does not double back to a node behind the player', () => {
    // Node at 0, next at 20; a player standing at 12 on that street goes on, not back to 0.
    expect(doublesBack(12, 0, 0, 0, 20, 0)).toBe(true);
    expect(doublesBack(-5, 0, 0, 0, 20, 0)).toBe(false);
    // Far off to the side of that street: no shortcut through the block.
    expect(doublesBack(12, 60, 0, 0, 20, 0)).toBe(false);
  });
});

describe('QuestRoute (replanning and back-off)', () => {
  function fakeGame(streets: unknown) {
    const player = { position: { x: 3, y: 0, z: 2 } };
    const data: Record<string, unknown> = {};
    const game = { settings: { data }, player, streets, population: undefined, interiors: undefined } as unknown as Game;
    return { game, player, data };
  }
  const goalAt = (x: number, z: number, key = 'q:a:b') => ({ key, x, y: 0, z });
  const run = (r: QuestRoute, seconds: number) => {
    for (let t = 0; t < seconds; t += 0.05) r.update(0.05);
  };

  it('plans once, follows progress, and replans only after straying (throttled)', () => {
    const { game, player } = fakeGame(gridGraph(10, 10));
    const r = new QuestRoute(game, () => goalAt(178, 181));
    run(r, 1);
    expect(r.status).toBe('streets');
    expect(r.stats.plans).toBe(1);
    // Walk along the first stretch: no replan, progress grows.
    const l = r.legs[0].line;
    player.position.x = l.x(2);
    player.position.z = l.z(2);
    run(r, 2);
    expect(r.stats.plans).toBe(1);
    expect(r.along).toBeGreaterThan(5);
    // Wander 60 m off: one replan, not one per check.
    player.position.x = 100;
    player.position.z = 20;
    run(r, 0.5);
    expect(r.stats.plans).toBe(2);
    run(r, 3);
    expect(r.stats.plans).toBe(2);
  });

  it('backs off when there is no street route', () => {
    const { game, player } = fakeGame(null);
    const r = new QuestRoute(game, () => goalAt(300, 0));
    run(r, 0.3);
    expect(r.status).toBe('direct');
    expect(r.stats.plans).toBe(1);
    // Keep straying: plans at 2, 4, 8 … s, not every second.
    let x = 0;
    for (let i = 0; i < 300; i++) {
      x += 1.3;
      player.position.x = x % 50;
      player.position.z = 40 + ((i * 7) % 30);
      r.update(0.1);
    }
    // 30 s of straying: about 1 + log2 steps (2, 4, 8, 16 → 4 retries), far below 30.
    expect(r.stats.plans).toBeLessThanOrEqual(6);
  });

  it('replans at once for a new objective and hides on arrival', () => {
    const { game, player } = fakeGame(gridGraph(10, 10));
    let goal = goalAt(178, 181, 'q:a:1');
    const r = new QuestRoute(game, () => goal);
    run(r, 0.5);
    expect(r.stats.plans).toBe(1);
    goal = goalAt(20, 160, 'q:a:2');
    run(r, 0.25);
    expect(r.stats.plans).toBe(2);
    player.position.x = 21;
    player.position.z = 159;
    run(r, 0.5);
    expect(r.status).toBe('arrived');
    expect(r.legs.length).toBe(0);
  });

  it('replans once when the nav grid round the objective is first built', () => {
    const { game } = fakeGame(gridGraph(10, 10));
    let built = false;
    const grid: GridLike = { ready: (x) => built || x < 40, lineWalkable: () => false, findPath: () => null };
    (game as unknown as { population: unknown }).population = { grid };
    const r = new QuestRoute(game, () => goalAt(178, 181));
    run(r, 1);
    expect(r.stats.plans).toBe(1);
    run(r, 3);
    expect(r.stats.plans).toBe(1);
    built = true;
    run(r, 0.5);
    expect(r.stats.plans).toBe(2);
    expect(r.stats.gridReplans).toBe(1);
    run(r, 5);
    expect(r.stats.plans).toBe(2);
  });

  it('goes round a house whose walls came in after the route was drawn', () => {
    const { game, player } = fakeGame(gridGraph(10, 10));
    const w = new FakeWorld();
    const grid = new NavGrid(w, { radius: 80 });
    grid.setFocus(50, 50);
    grid.buildAll();
    (game as unknown as { population: unknown }).population = { grid };
    player.position.x = 50;
    player.position.z = 30;
    const r = new QuestRoute(game, () => goalAt(50, 75));
    run(r, 3);
    expect(r.stats.plans).toBe(1);
    expect(r.legs[0].line.n).toBe(2); // straight there, over open ground
    // The block streams in: until the grid is told, it is open ground still.
    w.wall(40, 48, 60, 56);
    run(r, 3);
    expect(r.stats.plans).toBe(1);
    grid.changed(38, 46, 62, 58);
    for (let i = 0; i < 4; i++) grid.build(1); // (looked at a few frames on)
    grid.buildAll();
    run(r, 1.5);
    expect(r.stats.linkReplans).toBe(1);
    const l = r.legs[0].line;
    // Round the end of the house (x 40..60), not through it.
    for (let i = 0; i < l.n; i++) if (l.z(i) > 40 && l.z(i) < 60) expect(l.x(i) < 40 || l.x(i) > 60).toBe(true);
    expect(l.n).toBeGreaterThan(3);
    run(r, 5);
    expect(r.stats.linkReplans).toBe(1);
  });

  it('to a man boxed in behind his desk: up to the desk, round by the door of his room, not through its wall', () => {
    const w = new FakeWorld();
    // A room 12 × 12 m open to the south; in it a desk and a chest shut in the corner where he stands.
    w.wall(44, 44, 56, 45);
    w.wall(44, 44, 45, 56);
    w.wall(55, 44, 56, 56);
    w.wall(50, 47, 55, 48);
    w.wall(50, 45, 51, 48);
    const grid = new NavGrid(w, { radius: 80 });
    grid.setFocus(50, 50);
    grid.buildAll();
    grid.flood(50, 30, 1e6);
    const b = { x: 52.5, y: 0, z: 46.5, cell: null };
    expect(grid.findPath(50, 30, b.x, b.z, 7000)).toBeNull();
    const legs: Leg[] = [];
    const s = planRoute({ router: new StreetRouter(gridGraph(10, 10)), grid, cellRoute: () => [], doors: () => [] }, { x: 50, y: 0, z: 30, cell: null }, b, legs);
    expect(s).toBe('streets');
    const l = legs[0].line;
    expect([l.x(l.n - 1), l.z(l.n - 1)]).toEqual([b.x, b.z]);
    expect(l.z(l.n - 2)).toBeGreaterThan(48);
    expect(l.length).toBeGreaterThan(30);
  });

  it('to a man between a deep desk and the back wall of his room: before the desk, though the street behind him is nearer', () => {
    const w = new FakeWorld();
    w.wall(44, 44, 56, 45);
    w.wall(44, 44, 45, 56);
    w.wall(55, 44, 56, 56);
    // The desk, 1.6 m deep, right across the corner he stands in; the street behind is 1.5 m from him.
    w.wall(50, 46.2, 55, 47.8);
    w.wall(50, 45, 51, 47.8);
    const grid = new NavGrid(w, { radius: 80 });
    grid.setFocus(50, 50);
    grid.buildAll();
    grid.flood(50, 30, 1e6);
    const b = { x: 53, y: 0, z: 45.5, cell: null };
    const world = { router: new StreetRouter(gridGraph(10, 10)), grid, cellRoute: () => [], doors: () => [] };
    const last = (faces?: (x: number, z: number) => boolean) => {
      const legs: Leg[] = [];
      planRoute({ ...world, faces }, { x: 50, y: 0, z: 30, cell: null }, b, legs);
      return legs[0].line.z(legs[0].line.n - 2);
    };
    expect(last()).toBeLessThan(44); // (outside, behind his back)
    // The desk is low, the wall (z 44..45) is not.
    expect(last((_x, z) => z > 45)).toBeGreaterThan(47.8);
  });

  it('replans once when the grid knows which streets can be walked to from here', () => {
    const { game } = fakeGame(gridGraph(10, 10));
    let settled = false;
    const grid: GridLike = { ready: () => true, lineWalkable: () => true, findPath: () => null, reachable: () => true, settled: () => settled };
    (game as unknown as { population: unknown }).population = { grid };
    const r = new QuestRoute(game, () => goalAt(178, 181));
    run(r, 4);
    expect(r.stats.plans).toBe(1);
    settled = true;
    run(r, 5);
    expect(r.stats.plans).toBe(2);
  });

  it('replans when the player pushes for 3 s without gaining, and cuts the link they are stuck on', () => {
    const { game, player } = fakeGame(gridGraph(10, 10));
    (game as unknown as { input: unknown }).input = { moveAxes: () => ({ x: 0, z: -0.7 }) };
    const r = new QuestRoute(game, () => goalAt(178, 181));
    run(r, 0.3);
    const l = r.legs[0].line;
    player.position.x = l.x(1) + 0.4;
    player.position.z = l.z(1);
    run(r, 1.2);
    expect(r.stats.stallReplans).toBe(0);
    run(r, 3.2);
    expect(r.stats.stallReplans).toBeGreaterThanOrEqual(1);
    expect(r.stats.cuts).toBe(1);
    // A minute later it is tried again: that may have been somebody standing in the way.
    const cut = (r as unknown as { stallCuts: unknown[] }).stallCuts;
    expect(cut.length).toBe(1);
    (game as unknown as { input: unknown }).input = { moveAxes: () => ({ x: 0, z: 0 }) };
    run(r, 61);
    player.position.x += 30;
    run(r, 2);
    expect(cut.length).toBe(0);
  });

  it('leads to a room whose street door is hung on its front: the way in is the way out, backwards', () => {
    const { game } = fakeGame(gridGraph(10, 10));
    const door = { x: 100, y: 0, z: 101 };
    const room = { id: 'shop', doors: [{ id: 'shop:out', from: 'shop', at: { x: 0, y: 0, z: 1 }, to: { interior: null, position: () => door } }] };
    (game as unknown as { interiors: unknown }).interiors = {
      current: () => null,
      cellAt: () => null,
      all: () => [room],
      toWorld: (_: string, v: { x: number; y: number; z: number }) => ({ x: v.x + 100, y: v.y - 100, z: v.z + 90 }),
      routeWorld: () => [],
    };
    const r = new QuestRoute(game, () => ({ ...goalAt(100, 92), y: -100, target: { kind: 'location', id: 'interior:shop:table' } }));
    run(r, 1);
    expect(r.status).toBe('direct'); // (the room has no walking lines)
    expect(r.legs.map((l) => [l.cell, l.door])).toEqual([[null, 'into:shop'], ['shop', null]]);
    expect(r.legs[0].line.x(r.legs[0].line.n - 1)).toBeCloseTo(100);
    expect(r.legs[0].line.z(r.legs[0].line.n - 1)).toBeCloseTo(101);
    // The door is hung when the player is near enough for its wall to stand: the route's end goes to it.
    const grid: GridLike = { ready: () => true, lineWalkable: () => true, findPath: () => null };
    (game as unknown as { population: unknown }).population = { grid };
    door.x = 104;
    run(r, 1.5);
    expect(r.stats.doorReplans).toBe(1);
    expect(r.legs[0].line.x(r.legs[0].line.n - 1)).toBeCloseTo(104);
    run(r, 5);
    expect(r.stats.doorReplans).toBe(1);
  });

  it('does not take the street out for a passer-by who stands in it', () => {
    const { game, player } = fakeGame(gridGraph(10, 10));
    Object.assign(game, { input: { moveAxes: () => ({ x: 0, z: -1 }) }, physics: { overlapSphere: () => [{}] } });
    const r = new QuestRoute(game, () => goalAt(178, 181));
    run(r, 0.3);
    const l = r.legs[0].line;
    player.position.x = l.x(1) + 0.4;
    player.position.z = l.z(1);
    run(r, 4.4);
    expect(r.stats.stallReplans).toBeGreaterThanOrEqual(1);
    expect(r.stats.cuts).toBe(0);
  });

  it('replans when a stretch ahead that was open is walled later, once', () => {
    const { game } = fakeGame(gridGraph(10, 10));
    let wall = false;
    const grid: GridLike = { ready: () => true, lineWalkable: (ax, az, bx, bz) => !wall || Math.max(ax, bx) < 50 || Math.max(az, bz) > 90, findPath: () => null };
    (game as unknown as { population: unknown }).population = { grid };
    const r = new QuestRoute(game, () => goalAt(178, 181));
    run(r, 3);
    expect(r.stats.linkReplans).toBe(0);
    wall = true;
    run(r, 1.5);
    expect(r.stats.linkReplans).toBe(1);
    run(r, 6);
    expect(r.stats.linkReplans).toBeLessThanOrEqual(2);
  });

  it('works out only the doors while every route display is off', () => {
    const { game, data } = fakeGame(gridGraph(10, 10));
    data.routeOnMaps = false;
    const r = new QuestRoute(game, () => goalAt(178, 181));
    run(r, 1);
    // A straight leg, no street search.
    expect(r.legs[0].line.n).toBe(2);
    expect(r.wanted).toBe(false);
  });
});
