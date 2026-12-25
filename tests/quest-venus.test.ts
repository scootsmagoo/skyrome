/**
 * What Venus Hides (src/quests/content/misc-venus-cloacina.ts) at the river: Ianuarius' key opens the grating, the gang is
 * up on the quay, and the King holds court before he fights. A load in the middle puts back whoever was still standing.
 */
import { Vector3 } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { installRpg } from '../src/rpg/install';
import { MemoryStorage } from '../src/save/storage';
import { fakeGame } from './rpg-fakes';
import { street } from './street-fakes';

vi.spyOn(console, 'warn').mockImplementation(() => {});
vi.spyOn(console, 'info').mockImplementation(() => {});

const Q = 'misc-venus-cloacina';
const REX = 'npc-rex-cloacae';

function world() {
  const fg = fakeGame();
  const rpg = installRpg(fg.game, { storage: new MemoryStorage(), background: 'civis-suburanus' });
  rpg.quests.restore({});
  const s = street(fg);
  const quay = rpg.locations.get('cloaca-maxima-outlet')!.position;
  const spawned: string[] = [];
  const things = new Map<string, { interact(g: unknown): void }>();
  Object.assign(s.game, {
    combat: { spawnEnemy: (_a: string, _p: Vector3, o: { id: string }) => (spawned.push(o.id), { id: o.id }), get: () => undefined, core: { playerInCombat: false } },
    landmarks: { get: () => undefined, values: () => [{ spots: [{ id: 'cloaca-maxima-outlet:grate', position: new Vector3(quay.x, -3, quay.z - 9) }] }] },
    interactions: { add: (i: { id: string; interact(g: unknown): void }) => (things.set(i.id, i), () => things.delete(i.id)), items: [], only: null },
  });
  s.player.position.set(quay.x, 0, quay.z);
  rpg.quests.start(Q);
  rpg.quests.setStage(Q, 'descend');
  const stage = () => rpg.quests.state(Q)!.stage;
  const down = (id: string) => s.game.events.emit('actor:yielded', { actorId: id } as never);
  return { ...s, rpg, quay, spawned, things, stage, down };
}

describe('What Venus Hides, at the river', () => {
  it('the key opens the grating at the foot of the steps, and they are up on the quay', () => {
    const w = world();
    w.game.events.emit('location:entered', { locationId: 'cloaca-maxima-outlet' } as never);
    expect(w.stage()).toBe('descend');
    w.things.get('thing:cloaca-grating')!.interact(w.game);
    w.run(3);
    expect(w.said.join()).toContain('We’re up here!');
    expect(w.stage()).toBe('rex');
    expect(w.spawned).toEqual(['cloaca-gang-a', 'cloaca-gang-b', 'cloaca-gang-c']);
  });

  it('the King receives before he fights: the talk opens when the player comes up to him, and no is a fight', () => {
    const w = world();
    w.rpg.quests.setStage(Q, 'rex');
    for (const id of ['cloaca-gang-a', 'cloaca-gang-b', 'cloaca-gang-c']) w.down(id);
    w.run(1);
    expect(w.spawned).not.toContain(REX);
    expect(w.rpg.dialogue.active).toBe(false);
    w.player.position.set(w.quay.x + 2.4, 0, w.quay.z + 6);
    w.run(1);
    expect(w.rpg.dialogue.view?.npcId).toBe(REX);
    w.rpg.dialogue.choose(2);
    w.rpg.dialogue.advance();
    expect(w.rpg.dialogue.active).toBe(false);
    expect(w.spawned.at(-1)).toBe(REX);
    w.down(REX);
    expect(w.stage()).toBe('cache');
  });

  it('struck down before the audience, he does not hold it dead', () => {
    const w = world();
    w.rpg.quests.setStage(Q, 'rex');
    for (const id of ['cloaca-gang-a', 'cloaca-gang-b', 'cloaca-gang-c']) w.down(id);
    w.run(1);
    w.down(REX);
    expect(w.stage()).toBe('cache');
    w.player.position.set(w.quay.x + 2.4, 0, w.quay.z + 6);
    w.run(1);
    expect(w.rpg.dialogue.active).toBe(false);
  });

  it('loaded in the middle, whoever was still standing is there again', () => {
    const w = world();
    w.rpg.quests.setStage(Q, 'rex');
    w.down('cloaca-gang-a');
    w.spawned.length = 0;
    w.game.events.emit('save:loaded', { slot: 'test' } as never);
    expect(w.spawned).toHaveLength(2);
    for (const id of w.spawned.slice()) w.down(id);
    w.game.events.emit('save:loaded', { slot: 'test' } as never);
    w.player.position.set(w.quay.x + 2.4, 0, w.quay.z + 6);
    w.run(1);
    expect(w.rpg.dialogue.view?.npcId).toBe(REX);
  });
});
