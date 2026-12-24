/**
 * Brawl at the Fountain, the water and the lamb (src/content/fountain-fight.ts): hit toward the basin beside it a
 * man is in it and out of the fight; at two down she comes for her oil, and the last one gives up.
 */
import { Vector3 } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { installRpg } from '../src/rpg/install';
import { MemoryStorage } from '../src/save/storage';
import { inBasin, leaveFountain } from '../src/content/fountain-fight';
import { WORLD_SCALE } from '../src/world/coords';
import { fakeGame } from './rpg-fakes';
import { street, type Body } from './street-fakes';

vi.mock('../src/content/tableau', async (original) => {
  const mod = await original<typeof import('../src/content/tableau')>();
  const { stubFigures } = await import('./street-fakes');
  return { ...mod, Tableau: class extends mod.Tableau { constructor(g: never) { super(g, stubFigures); } } };
});
vi.spyOn(console, 'warn').mockImplementation(() => {});
vi.spyOn(console, 'info').mockImplementation(() => {});

const Q = 'misc-meta-sudans-rixa';
const RIM = 8 * WORLD_SCALE;
afterEach(leaveFountain);

function world(sword = false) {
  const fg = fakeGame();
  const rpg = installRpg(fg.game, { storage: new MemoryStorage(), background: 'civis-suburanus' });
  rpg.quests.restore({});
  const s = street(fg);
  const c = rpg.locations.get('meta-sudans')!.position;
  const centre = new Vector3(c.x, 0, c.z);
  const spawned: string[] = [];
  const released: string[] = [];
  const combat = {
    get: (id: string) => (s.bodies.has(id) ? { id, status: 'active' } : undefined),
    spawnEnemy: (_a: string, p: Vector3, o: { id: string }) => {
      spawned.push(o.id);
      const b = s.bodies.get(o.id) ?? s.make(o.id, p.x, p.z);
      return b;
    },
    engage: (id: string) => (spawned.push(id), true),
    despawn: (x: { id: string }) => void s.bodies.delete(x.id),
    core: {
      setHostile() {}, remove() {}, releaseYielded: (x: { id: string }) => void released.push(x.id),
      yieldNpc: (x: { id: string }) => s.game.events.emit('actor:yielded', { actorId: x.id } as never),
    },
  };
  Object.assign(s.game, {
    combat,
    landmarks: { get: (id: string) => (id === 'meta-sudans' ? { position: centre, rotationY: 0, spots: [] } : undefined), values: () => [] },
    actors: { get: (id: string) => s.bodies.get(id), near: () => [] },
  });
  s.player.position.set(centre.x, 0, centre.z + RIM + 4);
  s.make('npc-bassulus', centre.x + 6, centre.z + RIM + 4);
  s.make('npc-anicetus', centre.x - 6, centre.z + RIM + 4);
  if (sword) s.game.player!.inventory!.add('gladius', 1), s.game.player!.inventory!.equip('gladius');
  rpg.quests.start(Q);
  rpg.quests.setStage(Q, 'rixa');
  /** The player hits him; he stands `out` metres from the rim, the player on the far side of him or (`along`) beside him. */
  const hit = (id: string, out: number, along = false) => {
    const b = s.bodies.get(id) as Body;
    b.position.set(centre.x, 0, centre.z + RIM + out);
    s.player.position.set(centre.x + (along ? 1.3 : 0), 0, centre.z + RIM + out + (along ? 0 : 1.3));
    s.game.events.emit('combat:hit', { attackerId: 'player', targetId: id, damage: 5, blocked: false, power: false, stagger: 'none' } as never);
  };
  const st = () => rpg.quests.state(Q)!;
  return { ...fg, ...s, rpg, st, hit, spawned, released, centre };
}

describe('Brawl at the Fountain: the water and the lamb', () => {
  it('struck with the basin behind him he is in it, and counts as down; struck along it, or further off, he is not', () => {
    const w = world();
    const [a] = w.spawned.filter((id) => id.startsWith('rixa-parm'));
    w.hit(a, 0.6, true);
    w.hit(a, 3);
    expect(inBasin(a)).toBe(false);
    expect(w.st().objectives.ko.count).toBe(0);
    w.hit(a, 0.6);
    expect(inBasin(a)).toBe(true);
    expect(w.st().objectives.ko.count).toBe(1);
    w.run(1);
    expect(w.said).toContain('Oh, that’s lovely.');
    // His own side is not thrown in, nor is one who has been.
    const [ally] = w.spawned.filter((id) => id.startsWith('rixa-scut'));
    w.hit(ally, 0.6);
    expect(inBasin(ally)).toBe(false);
  });

  it('at two down she comes for her oil, and the third gives up', () => {
    const w = world();
    w.hit('rixa-parm-a', 0.5);
    w.hit('rixa-parm-b', 0.5);
    expect(w.st()).toMatchObject({ stage: 'rixa' });
    w.run(12, () => w.st().stage === 'rixa');
    expect(w.said).toContain('Where’s my oil?');
    expect(w.st().stage).toBe('after');
    w.run(20);
    expect(w.said).toContain('He had the money.');
    expect(w.said).toContain('Big.');
  });

  it('the watch does turn up, once she has finished', () => {
    const w = world();
    const talks: string[] = [];
    Object.assign(w.game, { dialogue: { active: false, start: (id: string) => talks.push(id) } });
    w.hit('rixa-parm-a', 0.5);
    w.hit('rixa-parm-b', 0.5);
    w.run(12, () => w.st().stage === 'rixa');
    w.run(15);
    expect(w.said).not.toContain('Break it up! …Oh. You have.');
    w.run(25, () => !w.said.includes('Break it up! …Oh. You have.'));
    expect(w.said).toContain('Break it up! …Oh. You have.');
    w.run(12, () => !talks.length);
    expect(talks).toEqual(['npc-verecundus']);
  });

  it('who yields says so and gets up by himself, before combat’s choice (rob him, kill him) comes up', () => {
    const w = world();
    w.game.events.emit('actor:yielded', { actorId: 'npc-anicetus', byId: 'player' } as never);
    expect(w.said).toContain('All right, big! Big ones! They’re lovely!');
    expect(w.st().objectives.ko.count).toBe(1);
    w.run(1.1);
    expect(w.released).toEqual(['npc-anicetus']);
  });

  it('a save made round the corner: those who were down stay down, the rest are there again', () => {
    const w = world();
    w.hit('rixa-parm-a', 0.5);
    w.spawned.length = 0;
    w.game.events.emit('save:loaded', {} as never);
    expect(w.spawned).toContain('rixa-parm-b');
    expect(w.spawned).toContain('npc-anicetus');
    expect(w.spawned).not.toContain('rixa-parm-a');
    w.hit('rixa-parm-b', 0.5);
    expect(w.st().objectives.ko.count).toBe(2);
  });

  it('the player’s sword comes off for it, also over a load, and goes on again when it is over', () => {
    const w = world(true);
    const hand = () => w.game.player!.inventory!.equipped('mainHand');
    expect(hand()).toBeUndefined();
    w.game.events.emit('save:loaded', {} as never);
    expect(hand()).toBeUndefined();
    w.hit('rixa-parm-a', 0.5);
    w.hit('rixa-parm-b', 0.5);
    w.run(12, () => w.st().stage === 'rixa');
    expect(w.st().stage).toBe('after');
    expect(hand()).toBe('gladius');
  });
});
