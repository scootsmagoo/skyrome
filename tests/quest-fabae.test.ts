/**
 * misc-lemuria-fabae "Black Beans", the play: the rite with the player where the ghost should be, the beans
 * gathered, the way to the shrine unseen, seen, and lost; a load in the middle. (The words and the
 * endings without a street are in content-quests.test.ts.)
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installRpg } from '../src/rpg/install';
import { MemoryStorage } from '../src/save/storage';
import { thingPlaced } from '../src/quests/play';
import { fakeGame } from './rpg-fakes';
import { street } from './street-fakes';

const Q = 'misc-lemuria-fabae';
const FLO = 'npc-florus';
const THA = 'npc-thallusa';

let errors: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  errors = vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'info').mockImplementation(() => {});
});
afterEach(() => {
  const logged = errors.mock.calls.map((c: unknown[]) => String(c[0]));
  vi.restoreAllMocks();
  expect(logged.filter((m: string) => /^\[(quests|dialogue|content)\]/.test(m))).toEqual([]);
});

function world() {
  const fg = fakeGame();
  const rpg = installRpg(fg.game, { storage: new MemoryStorage(), background: 'civis-suburanus' });
  rpg.quests.restore({});
  const s = street(fg);
  const at = (id: string) => rpg.locations.get(id)!.position;
  const hour = (h: number) => s.game.time.advanceHours((h - s.game.time.hour + 24) % 24);
  const stage = () => rpg.quests.state(Q)!;
  const pick = (t: string) => {
    let v = rpg.dialogue.view;
    while (v && !v.choices.length && v.canContinue) v = rpg.dialogue.advance();
    const i = v?.choices.findIndex((c) => c.text.includes(t)) ?? -1;
    if (i < 0) throw new Error(`no "${t}" in ${JSON.stringify(v?.choices.map((c) => c.text))}`);
    rpg.dialogue.choose(i);
  };
  const close = () => {
    let v = rpg.dialogue.view;
    while (v && !v.choices.length && v.canContinue) v = rpg.dialogue.advance();
    rpg.dialogue.end();
  };
  return { ...fg, ...s, rpg, at, hour, stage, pick, close };
}
type World = ReturnType<typeof world>;

/** Accepted, and at his door after midnight: the beans thrown, and a word with him. */
function rite(w: World, ...words: string[]) {
  w.rpg.quests.start(Q);
  w.hour(0.2);
  const d = w.at('insula-tuccii');
  w.player.position.set(d.x + 5, 0, d.z);
  w.run(14, () => !w.rpg.dialogue.active);
  expect(w.rpg.dialogue.view?.npcId).toBe(FLO);
  for (const t of words) w.pick(t);
  w.close();
  w.run(1);
  expect(w.stage().stage).toBe('watch');
}

/** Off from the door, and wait there until she has gathered the beans. */
function wait(w: World, d: number) {
  const p = w.at('insula-tuccii');
  const s = w.at('compitum-velabri');
  const far = Math.hypot(p.x - s.x, p.z - s.z);
  w.player.position.set(p.x + ((p.x - s.x) / far) * d, 0, p.z + ((p.z - s.z) / far) * d);
  w.player.velocity.set(0, 0, 0);
  w.run(90, () => w.stage().vars.leg === undefined && !w.rpg.dialogue.active);
}

describe('Black Beans, played', () => {
  it('he throws them at the player, who may be his father; then he goes in', () => {
    const w = world();
    rite(w, 'Ow.', 'Yes.', 'The good hammer?');
    expect(w.bodies.get(FLO)!.played.filter((c) => c === 'throw')).toHaveLength(3);
    expect(w.rpg.quests.flags.get('fabae-father')).toBe(true);
    w.run(4);
    expect(w.bodies.has(FLO)).toBe(false);
  });

  it('out of the way she gathers them all, and is followed to the shrine unseen; the beans lie where she went', () => {
    const w = world();
    rite(w, 'It’s only me');
    expect(thingPlaced('fabae-heap-0')).toBe(true);
    wait(w, 16);
    expect(w.rpg.quests.isObjectiveDone(Q, 'see')).toBe(true);
    expect(thingPlaced('fabae-heap-0')).toBe(false);
    w.player.sneaking = true; // over the beans on tiptoe
    w.run(260, () => (w.behind(THA, 17)(), w.stage().stage === 'watch' && !w.rpg.dialogue.active));
    expect(w.stage().stage).toBe('choice');
    expect(w.stage().vars.met).toBeUndefined();
    expect(Number(w.stage().vars.dropped)).toBeGreaterThan(5);
  });

  it('seen, he gets the lot in the face, and they walk on together', () => {
    const w = world();
    rite(w, '(Say nothing.)');
    wait(w, 3);
    w.run(8, () => !w.rpg.dialogue.active);
    expect(w.said).toContain('Get out! Get out! Go home, you’re dead!');
    expect(w.rpg.dialogue.view?.npcId).toBe(THA);
    w.pick('No.');
    w.pick('I’ll pick them up.');
    w.close();
    w.run(200, () => (w.behind(THA, 3)(), w.stage().stage === 'watch'));
    expect(w.stage().stage).toBe('choice');
    expect(w.stage().vars.met).toBe(true);
  });

  it('lost, there are beans all the way; a load in the middle takes nothing away', () => {
    const w = world();
    rite(w, '(Say nothing.)');
    wait(w, 16);
    const d = w.at('insula-tuccii');
    w.player.position.set(d.x + 60, 0, d.z + 60);
    w.walls.blocked = true;
    w.run(20);
    expect(w.stage().vars.lost).toBe(true);
    w.walls.blocked = false;
    w.events.emit('save:loaded', { slot: 't' } as never);
    w.run(1);
    expect(thingPlaced('fabae-bean-3')).toBe(true);
    const s = w.at('compitum-velabri');
    w.player.position.set(s.x + 2, 0, s.z + 2);
    w.run(1);
    expect(w.stage().stage).toBe('choice');
  });

  it('treading on a bean, he is heard', () => {
    const w = world();
    rite(w, '(Say nothing.)');
    wait(w, 16);
    let heard = 0;
    w.events.on('rpg:notify', (e) => (heard += /trod on a bean/.test(e.text) ? 1 : 0));
    // In her steps, six seconds behind her.
    const track: { x: number; z: number }[] = [];
    const inHerSteps = () => {
      const p = w.bodies.get(THA)!.position;
      track.push({ x: p.x, z: p.z });
      const at = track[Math.max(0, track.length - 120)];
      w.player.velocity.set((at.x - w.player.position.x) * 20, 0, (at.z - w.player.position.z) * 20);
      w.player.position.set(at.x, 0, at.z);
      return !heard;
    };
    w.player.sneaking = true;
    w.run(16, inHerSteps);
    expect(heard).toBe(0);
    w.player.sneaking = false;
    w.run(30, inHerSteps);
    expect(heard).toBe(1);
  });
});
