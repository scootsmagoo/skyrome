/**
 * The Leaning Insula, played (src/content/nutans-beam.ts): the tenants go in for their things, the beam slips, the
 * player stands under it, lets go too early, pushes it up for a man with a door, and gets out from under it.
 * (Without a street the house falls at dusk: content-quests.test.ts.)
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installRpg } from '../src/rpg/install';
import { MemoryStorage } from '../src/save/storage';
import { beamPhase, isInside, leaveBeam } from '../src/content/nutans-beam';
import { fakeGame } from './rpg-fakes';
import { street } from './street-fakes';

// The figures without names (the children, Abdes' wife, Gnaeus) walk without a body here.
vi.mock('../src/content/tableau', async (original) => {
  const mod = await original<typeof import('../src/content/tableau')>();
  const { Vector3 } = await import('three');
  const factory = {
    create: (def: { heading: number }, at: { x: number; y: number; z: number }) => {
      const a = {
        position: new Vector3(at.x, at.y, at.z), velocity: new Vector3(), heading: def.heading, avatar: null, disposed: false,
        locomote: (v: { x: number; z: number }, dt: number) => void a.position.set(a.position.x + v.x * dt, 0, a.position.z + v.z * dt),
      };
      return a as never;
    },
    destroy: () => {},
  };
  return { ...mod, Tableau: class extends mod.Tableau { constructor(g: never) { super(g, factory); } } };
});

const Q = 'misc-insula-nutans';
const TENANTS = ['npc-prima', 'npc-sutor-nutans', 'npc-senes-nutans', 'npc-syri-nutans'];

let errors: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  errors = vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'info').mockImplementation(() => {});
});
afterEach(() => {
  const logged = errors.mock.calls.map((c: unknown[]) => String(c[0]));
  leaveBeam();
  vi.restoreAllMocks();
  expect(logged.filter((m: string) => /^\[(quests|dialogue|content)\]/.test(m))).toEqual([]);
});

interface Prompt {
  id: string;
  enabled?(): boolean;
  verb(): string;
  interact(g: unknown): void;
}

function world() {
  const fg = fakeGame();
  const rpg = installRpg(fg.game, { storage: new MemoryStorage(), background: 'civis-suburanus' });
  rpg.quests.restore({});
  const prompts = new Map<string, Prompt>();
  Object.assign(fg.game, { interactions: { add: (i: Prompt) => (prompts.set(i.id, i), () => void prompts.delete(i.id)), items: [] } });
  const s = street(fg);
  s.game.time.advanceHours((14 - s.game.time.hour + 24) % 24);
  const door = rpg.locations.get('insula-nutans-scalae')!.position;
  s.player.position.set(door.x + 3, 0, door.z + 3);
  TENANTS.forEach((id, i) => s.make(id, door.x + i - 2, door.z + 3));
  s.run(0.5);
  rpg.quests.start(Q);
  rpg.quests.setStage(Q, 'evacuate');
  s.game.dialogue!.end?.();
  const st = () => rpg.quests.state(Q)!;
  const tell = (id: string) => {
    s.game.events.emit('dialogue:node', { dialogueId: id === 'npc-prima' ? 'npc-prima' : 'npc-nutans-tenants', nodeId: id === 'npc-prima' ? 'p-evacuate' : 'warned', npcId: id } as never);
    s.game.events.emit('dialogue:ended', { dialogueId: 'x', npcId: id } as never);
  };
  const beam = () => prompts.get('nutans-beam');
  const press = () => {
    const b = beam();
    if (!b?.enabled?.()) return false;
    b.interact(s.game);
    return true;
  };
  return { ...fg, ...s, rpg, st, tell, beam, press, door };
}

/** Told, all four, and the beam is down. */
function slipped() {
  const w = world();
  for (const id of TENANTS) w.tell(id);
  w.run(25, () => beamPhase(w.game) !== 'down');
  expect(beamPhase(w.game)).toBe('down');
  return w;
}

describe('The Leaning Insula: under the beam', () => {
  it('whoever is told goes in at the stair door; when all four are in, the beam slips', () => {
    const w = world();
    w.tell('npc-prima');
    w.run(15);
    expect(w.bodies.has('npc-prima')).toBe(false);
    expect(isInside('npc-prima')).toBe(true);
    expect(beamPhase(w.game)).toBe(null);
    for (const id of TENANTS.slice(1)) w.tell(id);
    w.run(25, () => beamPhase(w.game) !== 'down');
    expect(w.st()).toMatchObject({ stage: 'evacuate' });
    expect(w.st().objectives.hold).toMatchObject({ revealed: true, done: false });
    expect(w.beam()!.verb()).toBe('Get under');
    // Nobody comes out by themselves.
    w.run(20);
    expect(w.st().vars.out ?? 0).toBe(0);
  });

  it('stood under: four lots come out, the last wants it higher; then away from the wall, and it falls on nobody', () => {
    const w = slipped();
    expect(w.press()).toBe(true);
    let pushes = 0;
    w.run(90, () => {
      if (beamPhase(w.game) === 'free') return false;
      if (w.beam()!.enabled!() && w.press()) pushes++;
    });
    expect(pushes).toBe(2);
    expect(beamPhase(w.game)).toBe('free');
    expect(w.st().vars.out).toBe(4);
    for (const id of TENANTS) expect(w.bodies.get(id)!.position.distanceTo(w.player.position)).toBeGreaterThan(2);
    expect(w.said).toContain('It’s mine. I hung it.');
    expect(w.rpg.inventory.count('panis')).toBeGreaterThan(0);
    // It is held up as long as the player stands there, whatever the hour.
    w.game.events.emit('time:hour', {} as never);
    w.run(10);
    expect(w.st().stage).toBe('evacuate');
    w.player.position.set(w.door.x, 0, w.door.z + 7);
    w.run(10);
    expect(w.st()).toMatchObject({ status: 'completed', stage: 'done' });
    expect(w.said).toContain('There. It’s settled.');
  });

  it('let go too early: the beam comes down, the lot on the stair starts again, those who are out stay out', () => {
    const w = slipped();
    w.press();
    w.run(60, () => Number(w.st().vars.out ?? 0) < 1);
    expect(w.st().vars.out).toBe(1);
    const lines = w.said.filter((l) => l === 'Cats.').length;
    w.run(2);
    w.player.position.set(w.door.x + 3, 0, w.door.z + 4);
    w.run(1);
    expect(beamPhase(w.game)).toBe('down');
    expect(w.said).toContain('Back up! Everybody back up!');
    w.run(20);
    expect(w.st().vars.out).toBe(1);
    w.press();
    w.run(60, () => Number(w.st().vars.out) < 2);
    expect(w.st().vars.out).toBe(2);
    expect(w.said.filter((l) => l === 'Cats.').length).toBe(lines);
  });

  it('a save with two lots out is taken up there: the other two are indoors, and the beam is down', () => {
    const w = slipped();
    w.press();
    w.run(80, () => Number(w.st().vars.out ?? 0) < 2);
    w.game.events.emit('save:loaded', {} as never);
    expect(isInside('npc-prima')).toBe(false);
    expect(isInside('npc-senes-nutans')).toBe(true);
    w.player.position.set(w.door.x + 3, 0, w.door.z + 3);
    w.run(10, () => beamPhase(w.game) !== 'down');
    expect(beamPhase(w.game)).toBe('down');
    w.press();
    w.run(60, () => Number(w.st().vars.out) < 3);
    expect(w.st().vars.out).toBe(3);
  });

  it('nobody under it by dusk: the house comes down without them, as ever', () => {
    const w = slipped();
    w.game.time.advanceHours(5.5);
    w.game.events.emit('time:hour', {} as never);
    expect(w.st()).toMatchObject({ status: 'completed', stage: 'done' });
    expect(beamPhase(w.game)).toBe(null);
  });
});
