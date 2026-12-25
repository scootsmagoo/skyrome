/**
 * The small quest mechanics (src/quests/play): the noticing formula against the examples in GDD
 * §14.2, the stealth system, following somebody, a chase, and the things and remarks in the street.
 * The world is a flat fake: people walk straight at their goal.
 */
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { stageTicker } from '../src/content/sequence';
import type { Game } from '../src/core/Game';
import { Chase, givesAway, placeThing, plain, remarks, removeThing, roomRound, stealthOf, Tail } from '../src/quests/play';
import { hearingRate, lightAt, noticeRate, visualRate, type NoticeInput } from '../src/quests/play/notice';
import { NavGrid } from '../src/ai/life/navgrid';
import { FakeWorld } from './npc-fakes';
import { fakeGame } from './rpg-fakes';

const base: NoticeInput = { distance: 5, angle: 0, sight: true, gait: 'still', light: 1, stealth: 10 };

describe('noticing: the examples of GDD §14.2', () => {
  it('standing still by day, he faces you at 5 m: 36.5 a second', () => {
    expect(visualRate(base)).toBeCloseTo(36.5, 1);
    expect(hearingRate(base)).toBe(0);
  });
  it('sneaking behind him at 2 m at night: about 7.4 a second', () => {
    expect(noticeRate({ ...base, distance: 2, angle: Math.PI, gait: 'walk', sneaking: true, light: 0.2, night: true })).toBeCloseTo(7.4, 1);
  });
  it('sprinting in armour and hobnails behind him at 5 m: about 65 a second', () => {
    expect(noticeRate({ ...base, angle: Math.PI, gait: 'sprint', hobnails: true, heavyArmor: true })).toBeCloseTo(65, 0);
  });
  it('past his back at 3 m in a crowd: about 14 a second', () => {
    expect(noticeRate({ ...base, distance: 3, angle: Math.PI, gait: 'walk', crowd: true })).toBeCloseTo(14, 0);
  });
  it('nothing seen and nothing heard: it drains away', () => {
    expect(noticeRate({ ...base, sight: false })).toBe(-15);
  });
});

describe('noticing in a street', () => {
  const street: NoticeInput = { ...base, street: true, distance: 14 };
  it('walking a dozen metres behind him is nothing special; running up behind him is', () => {
    expect(noticeRate({ ...street, distance: 12, angle: Math.PI, gait: 'walk' })).toBeLessThan(0);
    expect(noticeRate({ ...street, distance: 4, angle: Math.PI, gait: 'run' })).toBeGreaterThan(20);
  });
  it('when he looks round: standing still among people is safe, walking in the open is not', () => {
    expect(noticeRate({ ...street, gait: 'still', crowd: true })).toBeLessThan(0);
    expect(noticeRate({ ...street, gait: 'walk' })).toBeGreaterThan(15);
  });
  it('he does not look up, and a bundle of cloaks is looked at', () => {
    const seen = visualRate({ ...street, gait: 'walk' });
    expect(visualRate({ ...street, gait: 'walk', above: 6 })).toBeCloseTo(seen * 0.2, 5);
    expect(visualRate({ ...street, gait: 'walk', conspicuous: true })).toBeCloseTo(seen * 1.5, 5);
  });
  it('beside a man who looks at the street one may wait, and has some three seconds for his peg', () => {
    const beside: NoticeInput = { ...street, angle: 2, crowd: false };
    expect(noticeRate({ ...beside, distance: 5.5, gait: 'still' })).toBeLessThan(0);
    const reach = noticeRate({ ...beside, distance: 2.3, gait: 'walk', sneaking: true }) * 0.8;
    expect(reach * 3).toBeLessThan(35);
    expect(noticeRate({ ...beside, distance: 2.3, gait: 'walk', sneaking: true, angle: 0 }) * 0.8).toBeGreaterThan(30);
  });
  it('asleep he only hears', () => {
    expect(visualRate({ ...street, asleep: true })).toBe(0);
    expect(hearingRate({ ...street, distance: 3, gait: 'run', asleep: true })).toBeGreaterThan(0);
  });
  it('it is light by day and dark by night', () => {
    expect(lightAt(12)).toBe(1);
    expect(lightAt(23)).toBeCloseTo(0.2, 5);
    expect(lightAt(19.5)).toBeGreaterThan(0.3);
    expect(lightAt(19.5)).toBeLessThan(0.9);
  });
});

// ------------------------------------------------------------------ a flat world with one man in it

function flat() {
  const fg = fakeGame();
  const game = fg.game as Game;
  const man = {
    id: 'man',
    name: 'Man',
    dead: false,
    ambient: false,
    scripted: false,
    talking: false,
    isFighting: () => false,
    position: new Vector3(),
    heading: 0,
    mover: { active: false, speed: 0, goal: new Vector3(), arrive: 1 },
    brain: { arrived: false, loop: null as string | null, scriptStand(loop: string | null, face: number | null) {
      man.mover.active = false;
      man.brain.loop = loop;
      if (face !== null) man.heading = face;
    } },
    interactable: { enabled: () => true },
  };
  const others: { id: string; name: string; ambient: boolean; position: Vector3; isFighting(): boolean }[] = [];
  const pop = {
    get: (id: string) => (id === 'man' ? man : undefined),
    near: (p: Vector3, r: number, f?: (n: unknown) => boolean) => [...others, man].filter((o) => Math.hypot(o.position.x - p.x, o.position.z - p.z) <= r && (!f || f(o))),
    direct: (_n: unknown, x: number, z: number, speed: number, arrive = 1) => {
      Object.assign(man.mover, { active: true, speed, arrive });
      man.mover.goal.set(x, 0, z);
      man.brain.arrived = false;
      return true;
    },
    undirect: () => void (man.mover.active = false),
  };
  Object.assign(game, { population: pop });
  const player = game.player as unknown as { position: Vector3; velocity: Vector3; heading: number; id: string; sneaking: boolean };
  player.velocity = new Vector3();
  player.id = 'player';
  const walls = { blocked: false };
  Object.assign(game, { physics: { raycast: () => (walls.blocked ? {} : null), groundHeight: () => 0 } });
  /** Run for `s` seconds; `each` moves the player. */
  const run = (s: number, each?: (t: number) => void) => {
    for (let t = 0; t < s; t += 0.05) {
      each?.(t);
      const m = man.mover;
      if (m.active) {
        const dx = m.goal.x - man.position.x;
        const dz = m.goal.z - man.position.z;
        const d = Math.hypot(dx, dz);
        if (d <= m.arrive) (m.active = false), (man.brain.arrived = true);
        else {
          man.heading = Math.atan2(dx, dz);
          man.position.x += (dx / d) * Math.min(d, m.speed * 0.05);
          man.position.z += (dz / d) * Math.min(d, m.speed * 0.05);
        }
      }
      fg.step(1, 0.05);
      man.brain.arrived = false;
    }
  };
  return { ...fg, game, man, others, player, walls, run };
}

describe('stealth', () => {
  it('nobody is watching until somebody is asked to, and the HUD hears of it', () => {
    const w = flat();
    const s = stealthOf(w.game);
    expect(s.detection()).toBeNull();
    const calls: string[] = [];
    w.player.position.set(0, 0, 5);
    const off = s.watch({ npcId: 'man', onSuspicious: () => calls.push('wonders'), onNoticed: () => calls.push('noticed') });
    w.run(1.2);
    expect(calls).toEqual(['wonders']);
    w.run(2.5);
    expect(calls).toEqual(['wonders', 'noticed']);
    expect(s.detection()).toBe(1);
    w.run(2);
    expect(calls.length).toBe(2);
    off();
    expect(s.detection()).toBeNull();
  });

  it('a wall between you hides you, and it drains', () => {
    const w = flat();
    const s = stealthOf(w.game);
    w.player.position.set(0, 0, 5);
    s.watch({ npcId: 'man' });
    w.run(1.2);
    const before = s.detection()!;
    w.walls.blocked = true;
    w.run(1.2);
    expect(s.detection()!).toBeLessThan(before - 0.1);
  });
});

describe('following somebody', () => {
  const legs = [{ x: 0, z: 40, wait: 3, look: true }, { x: 0, z: 80 }];
  function tail(w: ReturnType<typeof flat>, from = 0) {
    const calls: string[] = [];
    const t = new Tail(w.game, {
      npcId: 'man', legs, from, speed: 2,
      onLeg: (i) => calls.push(`leg${i}`),
      onWonders: () => calls.push('wonders'),
      onNoticed: () => calls.push('noticed'),
      onLost: () => calls.push('lost'),
      onArrived: () => calls.push('arrived'),
    });
    return { calls, t };
  }
  /** Keep `d` metres behind him, standing still whenever he stands. */
  const behind = (w: ReturnType<typeof flat>, d: number) => () => {
    const z = Math.max(-d, w.man.position.z - d);
    const moving = w.man.mover.active;
    if (moving) w.player.position.set(0, 0, z);
    w.player.velocity.set(0, 0, moving ? 2 : 0);
  };

  it('a dozen metres behind and still when he looks round: he gets where he was going', () => {
    const w = flat();
    const { calls } = tail(w);
    w.others.push(...[1, 2, 3].map((i) => ({ id: `o${i}`, name: 'Citizen', ambient: true, position: w.player.position, isFighting: () => false })));
    w.run(60, behind(w, 16));
    expect(calls).toEqual(['leg1', 'arrived']);
    expect(stealthOf(w.game).detection()).toBeNull();
    expect(stageTicker(w.game).count).toBe(0);
  });

  it('somebody who only comes the other way is not looked at twice', () => {
    const w = flat();
    const { calls } = tail(w);
    w.run(18, (t) => {
      w.player.position.set(1.5, 0, 34 - 1.6 * t);
      w.player.velocity.set(0, 0, -1.6);
    });
    expect(calls).toEqual([]);
  });

  it('on his heels: he stops, looks round, and has seen you', () => {
    const w = flat();
    const { calls } = tail(w);
    w.run(30, () => {
      w.player.position.set(0, 0, w.man.position.z - 3);
      w.player.velocity.set(0, 0, 2);
    });
    expect(calls).toEqual(['wonders', 'noticed']);
  });

  it('left far behind out of sight, he is lost', () => {
    const w = flat();
    const { calls } = tail(w);
    w.walls.blocked = true;
    w.player.position.set(0, 0, -30);
    w.run(40);
    expect(calls).toContain('lost');
    expect(calls).not.toContain('arrived');
  });

  it('stopped a long way short, he is not taken to have arrived: he is sent on', () => {
    const w = flat();
    const { calls } = tail(w);
    let stops = 0;
    w.player.position.set(0, 0, -14);
    w.run(8, (t) => {
      if (t > 2 && stops < 2 && w.man.mover.active) (w.man.mover.active = false), stops++;
    });
    expect(calls).toEqual([]);
    expect(w.man.position.z).toBeGreaterThan(6);
    expect(w.man.mover.active).toBe(true);
  });

  it('he looks behind him now and then: walk on and he has seen you, stop with him and he has not', () => {
    const run = (stops: boolean) => {
      const w = flat();
      const calls: string[] = [];
      new Tail(w.game, { npcId: 'man', legs: [{ x: 0, z: 70 }], speed: 2, glance: [4, 6], onWonders: () => calls.push('wonders'), onNoticed: () => calls.push('noticed'), onLost: () => calls.push('lost'), onArrived: () => calls.push('arrived') });
      w.run(110, () => {
        const moving = w.man.mover.active;
        if (moving || !stops) w.player.position.set(0, 0, Math.max(-10, w.man.position.z - 10));
        w.player.velocity.set(0, 0, moving || !stops ? 2 : 0);
      });
      return calls;
    };
    expect(run(true).at(-1)).toBe('arrived');
    expect(run(false)).toContain('noticed');
  });

  it('by night as well: at a dozen metres it is no use to walk on when he looks round', () => {
    const run = (stops: boolean) => {
      const w = flat();
      w.game.time.advanceHours((22 - w.game.time.hour + 24) % 24);
      let wonders = 0;
      let noticed = false;
      new Tail(w.game, { npcId: 'man', legs: [{ x: 0, z: 70 }], speed: 2, glance: [4, 6], onWonders: () => wonders++, onNoticed: () => (noticed = true), onLost: () => {}, onArrived: () => {} });
      let d = 12;
      w.run(110, () => {
        const moving = w.man.mover.active;
        if (moving) d = 12;
        else if (!stops) d = Math.max(3, d - 2 * 0.05);
        w.player.position.set(0, 0, w.man.position.z - d);
        w.player.velocity.set(0, 0, moving || !stops ? 2 : 0);
      });
      return { wonders, noticed };
    };
    expect(run(true)).toEqual({ wonders: 0, noticed: false });
    const on = run(false);
    expect(on.wonders).toBeGreaterThan(0);
  });

  it('he comes back once some of the way he came, then goes on to where he was going', () => {
    const w = flat();
    const calls: string[] = [];
    const zs: number[] = [];
    new Tail(w.game, { npcId: 'man', legs: [{ x: 0, z: 10 }, { x: 0, z: 40 }, { x: 0, z: 60 }], speed: 2, doubleBack: 1, witness: 200, loseAt: 200, onDoubleBack: () => calls.push('back'), onLeg: (i) => calls.push(`leg${i}`), onNoticed: () => calls.push('noticed'), onLost: () => calls.push('lost'), onArrived: () => calls.push('arrived') });
    w.player.position.set(0, 0, -60);
    w.run(60, () => zs.push(w.man.position.z));
    expect(calls).toEqual(['leg1', 'back', 'leg2', 'arrived']);
    const top = zs.indexOf(Math.max(...zs.slice(0, zs.findIndex((z, i) => i > 5 && z < zs[i - 1]))));
    expect(Math.min(...zs.slice(top))).toBeLessThan(28);
  });

  it('a noise behind him: he stops and looks, and the third one is too many', () => {
    const w = flat();
    const { calls, t } = tail(w);
    w.run(2, behind(w, 16));
    t.startle(35);
    expect(calls).toEqual(['wonders']);
    w.run(1);
    t.startle(35);
    w.run(2);
    t.startle(90);
    expect(calls).toContain('noticed');
  });

  it('begins again from a saved leg, and says nothing after it is stopped', () => {
    const w = flat();
    w.man.position.set(0, 0, 40);
    const { calls, t } = tail(w, 1);
    w.run(1);
    expect(w.man.position.z).toBeGreaterThan(41);
    t.stop();
    w.run(60);
    expect(calls).toEqual([]);
  });
});

describe('a chase', () => {
  function chase(w: ReturnType<typeof flat>, o: Partial<ConstructorParameters<typeof Chase>[1]> = {}) {
    const calls: string[] = [];
    const c = new Chase(w.game, {
      npcId: 'man', route: [{ x: 0, z: 30 }, { x: 0, z: 90 }], pace: () => 5,
      onCaught: () => calls.push('caught'), onAway: () => calls.push('away'), ...o,
    });
    return { calls, c };
  }
  it('come close and he is caught', () => {
    const w = flat();
    w.player.position.set(0, 0, -5);
    const { calls } = chase(w, { grab: 1.7 });
    w.run(8, () => (w.player.position.z += 7.4 * 0.05));
    expect(calls).toEqual(['caught']);
    expect(w.man.interactable.enabled()).toBe(true); // his Talk prompt is back
  });
  it('with somewhere to get to, he gets there: no turning back, and no escape called', () => {
    const w = flat();
    const { calls } = chase(w, { onEnd: () => calls.push('end') });
    w.run(40, () => (w.player.position.z = w.man.position.z - 6));
    expect(calls).toEqual(['end']);
  });
  it('a swing that would land catches him; one the other way does not', () => {
    const w = flat();
    const { calls } = chase(w, { pace: () => 0 });
    w.player.position.set(0, 0, -2);
    w.player.heading = Math.PI;
    w.run(0.2);
    w.events.emit('combat:swing', { attackerId: 'player', power: false, hits: 0, reach: 1 });
    expect(calls).toEqual([]);
    w.player.heading = 0;
    w.events.emit('combat:swing', { attackerId: 'player', power: false, hits: 0, reach: 1 });
    expect(calls).toEqual([]); // pulled round first, so that he faces the player
    w.run(0.7);
    expect(calls).toEqual(['caught']);
  });
  it('left alone he gets away, dropping things as he goes', () => {
    const w = flat();
    const dropped: number[] = [];
    const { calls } = chase(w, { beats: [{ at: 2, run: (n) => dropped.push(n.position.z) }] });
    w.run(25);
    expect(dropped.length).toBe(1);
    expect(calls).toEqual(['away']);
  });
  it('his pace may change on the way', () => {
    const w = flat();
    chase(w, { pace: (t) => (t < 4 ? 1 : 4) });
    w.run(4);
    const slow = w.man.position.z;
    w.run(4);
    expect(w.man.position.z - slow).toBeGreaterThan(slow * 3);
  });
});

describe('things, dress and remarks', () => {
  it('a thing can be used until it is taken away', () => {
    const w = flat();
    const items: { id: string; interact(g: Game): void }[] = [];
    Object.assign(w.game, { interactions: { add: (i: never) => (items.push(i), () => items.splice(items.indexOf(i), 1)) } });
    let used = 0;
    placeThing(w.game, { id: 'x', at: { x: 1, z: 1 }, verb: 'Take', label: 'Thing', use: () => used++ });
    placeThing(w.game, { id: 'x', at: { x: 1, z: 1 }, verb: 'Take', label: 'Thing', use: () => used++ });
    expect(items.length).toBe(1);
    items[0].interact(w.game);
    expect(used).toBe(1);
    removeThing('x');
    expect(items.length).toBe(0);
  });
  it('a tunic is plain; a cloak, a sword or a hat is somebody', () => {
    const w = flat();
    const eq: Record<string, string> = { under: 'tunica', feet: 'soleae' };
    Object.assign(w.game.player!, { inventory: { equipped: (s: string) => eq[s], equipment: eq, count: () => 0 } });
    expect(plain(w.game)).toBe(true);
    eq.cloak = 'paenula';
    expect(givesAway(w.game)).toBe('cloak');
  });
  it('people remark on it while there is something to remark on', () => {
    const w = flat();
    const said: string[] = [];
    w.events.on('ui:subtitle', (e) => said.push(e.text));
    w.others.push({ id: 'o', name: 'Citizen', ambient: true, position: new Vector3(1, 0, 1), isFighting: () => false });
    let on = true;
    remarks(w.game, { when: () => on, lines: ['a', 'b'], every: 5 });
    w.run(16);
    expect(said.length).toBeGreaterThanOrEqual(2);
    expect(said[0]).not.toBe(said[1]);
    on = false;
    said.length = 0;
    w.run(12);
    expect(said).toEqual([]);
  });
});

describe('room for people round somebody', () => {
  it('in a pocket four metres wide they stand in it, apart, not in its walls or beyond them', () => {
    const w = new FakeWorld();
    w.wall(-20, -20, -2, 6);
    w.wall(2, -20, 20, 6);
    w.wall(-20, -8, 20, -4);
    const grid = new NavGrid(w, { radius: 40 });
    grid.setFocus(0, 0);
    grid.buildAll();
    const game = { population: { grid }, player: { position: { x: 0, y: 0, z: 1.5 } } } as unknown as Game;
    const room = roomRound(game, { x: 0, z: 0 }, 2)!;
    expect(room.length).toBe(2);
    for (const r of room) {
      expect(Math.hypot(r.x, r.z - 1.5)).toBeGreaterThan(1.5);
      expect(r.z).toBeGreaterThan(-4);
      if (r.z < 6) expect(Math.abs(r.x)).toBeLessThan(2);
    }
    expect(Math.hypot(room[0].x - room[1].x, room[0].z - room[1].z)).toBeGreaterThan(1.4);
    expect(roomRound({ population: {} } as unknown as Game, { x: 0, z: 0 }, 2)).toBeNull();
  });
});
