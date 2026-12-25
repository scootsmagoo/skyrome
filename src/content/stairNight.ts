/**
 * The night on the lamp shop's stairs (mq-05, docs/STORY.md chapter 5). The stair is an interior cell of
 * the 'insula-stair' kit (world/interiors/generic.ts) behind a door of its own beside the shop: a passage,
 * seventeen steps, a landing, and the room with Festus's bed. The player sets it (lamps on a step, beans
 * on the landing, the bronze pot in the doorway), puts out the light and waits. The man from Brundisium
 * comes up first and finds whatever was set; the player has a moment to put it back; then the man with
 * the knife comes up.
 *
 * What has happened is kept in the quest's vars, so the conversations can read it:
 *   nightPhase  'set' | 'first' | 'meet' | 'second' | 'killer' | 'over'
 *   setLamps, setBeans, setPot   standing ready now
 *   hitLodger   the first man fell into something;  hitLamps  the second one went down on the lamps
 *
 * Without a world (tests) the timeline still runs: nobody is seen on the stairs, and the beats come by the clock.
 */
import * as THREE from 'three';
import { Draw } from '../arch/fabric/draw';
import { placeProp } from '../arch/props';
import type { Game } from '../core/Game';
import { MeshBuilder } from '../gfx/MeshBuilder';
import type { Appearance } from '../actors/appearance';
import { setTalkMark } from '../dialogue/cast';
import type { QuestContext } from '../quests/types';
import { skipTime } from '../rpg/clock';
import { cellLamps, enterThroughDoor } from '../world/interiors/generic';
import { leaveResidents } from '../world/interiors/residents/system';
import { hint, hourOf, placePosition, say, spawnEnemyAt, stage, streetPoint } from './director';
import { SICARIUS_PROFILE } from './profiles';
import { stageTicker } from './sequence';
import { Tableau } from './tableau';

/** The door's id gives the cell's: `gen:<door>`. */
const DOOR = 'scala-mariorum';
export const STAIR_CELL = `gen:${DOOR}`;
/** This seed's rooms: the flat on the right of the landing, its door never locked. */
const SEED = 5;
const WEALTH = 0.3;

export const SICARIUS = 'npc-sicarius-caelius';
export const LODGER = 'npc-brundisinus';

type P = { x: number; y: number; z: number };
/** Places on the stair, local to the cell (kits/insulaStair.ts for the seed above). */
const AT = {
  foot: { x: 0, y: 0.05, z: 1.2 },
  lamps: { x: 0, y: 1.52, z: 5.2 },
  landing: { x: 0, y: 3.23, z: 8.5 },
  doorway: { x: 1.25, y: 3.23, z: 9.09 },
  // the last of the landing, in line with the doorway; and inside, clear of the open door leaf (it hid half his face)
  corner: { x: 0, y: 3.23, z: 9.09 },
  threshold: { x: 2.75, y: 3.23, z: 9.09 },
  room: { x: 2.9, y: 3.23, z: 9.3 },
  bedside: { x: 5.0, y: 3.23, z: 9.5 },
  bed: { x: 5.97, y: 3.85, z: 10.6 },
  helpis: { x: 2.4, y: 3.23, z: 8.2 },
  // (in the room, not on the landing: nobody could see him round the jamb)
  fuscus: { x: 2.5, y: 3.23, z: 10.4 },
  florus: { x: 1.8, y: 3.23, z: 9.1 },
} as const satisfies Record<string, P>;

/** Who comes up afterwards, and which way they face. */
export const HOUSEHOLD = {
  helpis: { id: 'npc-helpis', heading: 0.9 },
  fuscus: { id: 'npc-marius-fuscus', heading: 2.2 },
  florus: { id: 'npc-florus', heading: Math.PI / 2 },
} as const;

type Trap = 'lamps' | 'beans' | 'pot';
const TRAPS: { id: Trap; varName: 'setLamps' | 'setBeans' | 'setPot'; at: P; up: number; verb: string; label: string; again: string }[] = [
  { id: 'lamps', varName: 'setLamps', at: AT.lamps, up: 0.3, verb: 'Stand on the stairs', label: 'Six of Fuscus’s lamps', again: 'Stand up again' },
  { id: 'beans', varName: 'setBeans', at: AT.landing, up: 0.5, verb: 'Tip out', label: 'What’s left of the beans', again: 'Spread out again' },
  { id: 'pot', varName: 'setPot', at: AT.doorway, up: 1.6, verb: 'Hang in the doorway', label: 'The bronze pot', again: 'Hang up again' },
];
export const LIGHT = 'mq05-light';
export const trapId = (t: Trap) => `mq05-${t}`;

/** Seconds between the first man going to bed (or wherever you put him) and Capito's voice again. */
const RESET_S = 16;

/** The man from Brundisium, as he is on the stairs and (his boots) in Chapter 6. */
export const LODGER_LOOK: Appearance = {
  sex: 'male', age: 'middle', build: 'heavy', height: 1.76, skin: '#a87650',
  hair: { style: 'cropped', color: '#4a4038' }, beard: 'full',
  garments: [{ kind: 'tunica', color: '#7a6248' }, { kind: 'paenula', color: '#5e5040' }],
  footwear: 'caligae',
} as Appearance;

// ------------------------------------------------------------------ the door in the street

/** Where the stair's door stands, on the street beside the shop. */
export function stairFoot(g: Game): THREE.Vector3 | null {
  const shop = placePosition(g, 'insula-mariorum');
  return shop ? streetPoint(g, { x: shop.x - 2.6, y: shop.y, z: shop.z + 1.4 }) : null;
}

/** Go up: the cell is built the first time. */
export function goUp(g: Game) {
  const foot = stairFoot(g);
  if (!foot) return;
  // The door's frame: the way out comes 0.9 m in front of it, which is the stair's foot.
  const matrix = new THREE.Matrix4().makeTranslation(foot.x, foot.y - 0.05, foot.z + 0.9);
  enterThroughDoor(g, { id: DOOR, label: 'The stairs', matrix, width: 1, height: 2.2 }, 'insula-stair', { seed: SEED, wealth: WEALTH });
}

// ------------------------------------------------------------------ the night

type Phase = 'set' | 'first' | 'meet' | 'second' | 'killer' | 'over';

interface CombatantLike {
  position: { x: number; y: number; z: number };
  status?: string;
  target?: unknown;
  march?: { x: number; z: number; speed: number } | null;
}
interface CombatLike {
  get?(id: string): CombatantLike | undefined;
  engage?(id: string, o?: object): boolean;
  core?: { knockdown?(c: unknown, by: null): void; stagger?(c: unknown, s: number, by: null): void; dealDamage?(att: unknown, c: unknown, n: number): unknown };
  playerC?: unknown;
}

const nights = new WeakMap<Game, StairNight>();

/** The night now being played in this game, if there is one. */
export function currentNight(g: Game): StairNight | undefined {
  return nights.get(g);
}

export class StairNight {
  private readonly offs = new Map<string, () => void>();
  private readonly props = new Map<Trap, THREE.Object3D>();
  private readonly untick: () => void;
  private figures: Tableau | null = null;
  private offMark: (() => void) | null = null;
  private offDead: (() => void) | null = null;
  /** Seconds in this phase, and the beats of it that have run. */
  private t = 0;
  private readonly done = new Set<string>();
  /** The first man sits where he fell until this time in the phase. */
  private downUntil = 0;
  private emptied = false;

  constructor(private readonly q: QuestContext) {
    nights.get(q.game)?.dispose();
    nights.set(q.game, this);
    if (!q.vars.nightPhase || q.vars.nightPhase !== 'over') this.enterPhase('set');
    this.untick = stageTicker(q.game).add({ update: (dt) => !q.game.paused && this.update(dt) });
  }

  get phase(): Phase {
    return this.q.vars.nightPhase as Phase;
  }

  /** The light is out and somebody is on his way: no going back to the setting of the stairs. */
  get dark(): boolean {
    return this.phase !== 'set' && this.phase !== 'over';
  }

  dispose() {
    this.untick();
    for (const off of this.offs.values()) off();
    this.offs.clear();
    for (const o of this.props.values()) o.removeFromParent();
    this.props.clear();
    this.offMark?.();
    this.offDead?.();
    this.figures?.dispose();
    this.figures = null;
    this.lights(true);
    if (nights.get(this.q.game) === this) nights.delete(this.q.game);
  }

  /** The knife-man is dead (or gone): the lamps come back on, the prompts go. */
  over() {
    this.enterPhase('over');
    this.lights(true);
  }

  // ---------------------------------------------------------------- what the player does

  /** One of the night's prompts was used. True when it was one of them. */
  use(id: string): boolean {
    const trap = TRAPS.find((t) => trapId(t.id) === id);
    if (trap) {
      this.arm(trap.id);
      return true;
    }
    if (id === LIGHT && this.phase === 'set') {
      this.putOut();
      return true;
    }
    return false;
  }

  private arm(id: Trap) {
    const t = TRAPS.find((x) => x.id === id)!;
    this.q.vars[t.varName] = true;
    this.q.vars[`${t.varName}Ever`] = true;
    this.showProp(id);
    this.sound(id === 'pot' ? 'clash.metal' : 'cloth.rustle', t.at, 0.4);
    this.prompts();
    this.q.completeObjective('stairs');
  }

  private putOut() {
    const g = this.q.game;
    this.q.completeObjective('light');
    this.lights(false);
    // Whatever time it was, he comes when the house is asleep.
    const h = hourOf(g);
    if (h >= 4 && h < 22.5) skipTime(g.time, g.events, 22.5 - h);
    this.enterPhase('first');
  }

  /** The first man has been spoken to: `where` he went. */
  settle() {
    if (this.phase !== 'meet') return;
    const where = this.q.flag('mq05-lodger');
    if (where === 'bed') {
      this.figures?.remove('lodger');
      this.addFigure('lodger', AT.bed, -Math.PI / 2, 'sleep');
    } else if (where === 'under') this.figures?.remove('lodger');
    else {
      const to = this.world(AT.corner);
      if (to) this.figures?.walk('lodger', to, 1.6);
    }
    this.enterPhase('second');
    if (TRAPS.some((t) => this.q.vars[`${t.varName}Ever`] && !this.q.vars[t.varName])) hint(this.q.game, 'He’s been through what you set. You have a moment to put it back.');
  }

  // ---------------------------------------------------------------- phases

  private enterPhase(p: Phase) {
    this.q.vars.nightPhase = p;
    this.t = 0;
    this.done.clear();
    this.prompts();
  }

  private once(key: string, at: number, fn: () => void) {
    if (this.t < at || this.done.has(key)) return;
    this.done.add(key);
    fn();
  }

  private update(dt: number) {
    const g = this.q.game;
    if (this.phase === 'over') return;
    // The kit's own tenant is not at home: this is Festus's room.
    if (g.interiors?.current?.() === STAIR_CELL && !this.emptied) {
      this.emptied = true;
      leaveResidents(g, STAIR_CELL);
      g.doors?.open(`${STAIR_CELL}:flat`);
      this.prompts();
      for (const t of TRAPS) if (this.q.vars[t.varName]) this.showProp(t.id);
    }
    if (g.dialogue?.active) return;
    this.t += dt;
    if (this.phase === 'first') this.first();
    else if (this.phase === 'second') this.second();
    else if (this.phase === 'killer') this.killer();
  }

  /** The man from Brundisium. */
  private first() {
    const g = this.q.game;
    this.once('kiln', 1, () => say(g, '', 'Down in the shop Fuscus stops walking about. Then for a long time there is nothing.', 4.5));
    this.once('coin', 7, () => {
      this.sound('coin.clink', AT.foot);
      say(g, 'Capito', 'That’s an as.', 2.5);
    });
    this.once('room', 9.8, () => say(g, 'Man on the stairs', 'Festus said there was room.', 3));
    this.once('still', 13, () => say(g, 'Capito', 'It’s still an as.', 2.5));
    this.once('walk', 15.5, () => {
      this.sound('coin.clink', AT.foot);
      if (this.addFigure('lodger', AT.foot, 0, 'stand')) this.walkLodger();
    });
    const a = this.figures?.get('lodger');
    const z = a ? this.local(a.position)?.z : null;
    // Without a body on the stairs the clock says where he is.
    const at = z ?? (this.t > 15.5 ? 1.2 + (this.t - 15.5) * 1.1 : 0);
    if (this.downUntil > this.t) return;
    if (this.downUntil) {
      this.downUntil = 0;
      this.figures?.loop('lodger', 'stand');
      this.walkLodger();
    }
    if (at > AT.lamps.z - 0.4) this.lodgerMeets('lamps', 'Sorry! Sorry. …That’s oil.');
    if (at > AT.landing.z - 0.7) this.lodgerMeets('beans', this.q.vars.hitLodger ? 'And beans! Sorry!' : 'Sorry! It’s beans! I’m all right!');
    if (this.downUntil > this.t) return;
    const p = g.player?.position;
    const close = !!a && !!p && Math.hypot(p.x - a.position.x, p.z - a.position.z) < 1.5 && Math.abs(p.y - a.position.y) < 1.2;
    // Up: on through the doorway into the room (on the landing the jamb hides him).
    const up = at > AT.landing.z - 0.35;
    const x = a ? this.local(a.position)?.x ?? 0 : Infinity;
    if (up && a && at > AT.corner.z - 0.25) this.once('in', 0, () => this.walkLodger());
    if (up && x > AT.doorway.x - 0.45) this.lodgerMeets('pot', 'Sorry.');
    if (this.downUntil > this.t) return;
    if ((up && x > AT.threshold.x - 0.3) || close || this.t > 45) {
      this.enterPhase('meet');
      const v = g.dialogue?.start(LODGER, { dialogueId: 'mq05-lodger' });
      if (!v) this.settle();
    }
  }

  private walkLodger() {
    const to = this.world(this.done.has('in') ? AT.threshold : AT.corner);
    if (to) this.figures?.walk('lodger', to, 1.1, 'stand');
  }

  private lodgerMeets(trap: Trap, line: string) {
    const t = TRAPS.find((x) => x.id === trap)!;
    if (!this.q.vars[t.varName] || this.done.has(`hit:${trap}`)) return;
    this.done.add(`hit:${trap}`);
    this.spend(trap);
    this.q.vars.hitLodger = true;
    this.downUntil = this.t + (trap === 'pot' ? 1.6 : 3);
    const a = this.figures?.get('lodger');
    if (a && trap !== 'pot') {
      this.figures?.walk('lodger', { x: a.position.x, z: a.position.z }, 0.5);
      this.figures?.loop('lodger', 'sitGround');
    }
    say(this.q.game, 'Man on the stairs', line, 2.6);
  }

  /** The trap is used up: it makes its noise and lies about. */
  private spend(trap: Trap) {
    const t = TRAPS.find((x) => x.id === trap)!;
    this.q.vars[t.varName] = false;
    this.props.get(trap)?.removeFromParent();
    this.props.delete(trap);
    if (trap === 'pot') this.sound('clash.metal', t.at);
    else {
      this.sound('body.fall', t.at);
      if (trap === 'lamps') this.sound('pot.break', t.at);
    }
  }

  /** A moment to put things back; then Capito again. */
  private second() {
    const g = this.q.game;
    const capito = this.q.flag('mq05-capito');
    const down = this.q.flag('mq05-lodger') === 'down';
    // Out of the door first, then down.
    this.once('down', 1.4, () => {
      const to = this.world(AT.foot);
      if (down && to) this.figures?.walk('lodger', to, 1.6);
    });
    this.once('gone', 7, () => down && this.figures?.remove('lodger'));
    this.once('coin', RESET_S, () => {
      this.sound('coin.clink', AT.foot);
      if (capito === 'shout') say(g, 'Capito', 'THAT’S AN AS! ONE AS!', 3);
      else if (capito !== 'dish') say(g, 'Capito', 'That’s an as.', 2.5);
      this.prompts();
    });
    this.once('mind', RESET_S + 3, () => {
      if (down) say(g, 'Man on the stairs', 'No, after you. You’ve paid.', 3);
      // He heard the first man go down, and he says it to everybody.
      else if (this.warns()) say(g, 'Capito', 'Mind the stairs. There’s oil on them.', 3);
    });
    this.once('knife', RESET_S + (down ? 6 : 4.5), () => {
      this.spawnKiller();
      this.enterPhase('killer');
    });
  }

  /** Does Capito give away the lamps? Not if he was told not to, or is shouting, or asleep; and not if nobody has fallen on them. */
  private warns(): boolean {
    return this.q.vars.setLampsEver === true && this.q.flag('mq05-capito') !== 'quiet' && this.q.flag('mq05-capito') !== 'shout' && this.q.flag('mq05-capito') !== 'dish';
  }

  private spawnKiller() {
    const g = this.q.game;
    const at = this.world(AT.foot) ?? g.player?.position;
    if (!at) return;
    // Hostile, but he has not seen anybody yet (no aggro): he is going to the bed.
    spawnEnemyAt(g, 'sicarius', at, { id: SICARIUS, npc: SICARIUS, name: 'Man in a dark cloak', profile: SICARIUS_PROFILE, quest: 'mq-05-tabula', tags: ['mq-05-tabula', 'sicarius'], aggro: 0 });
    this.march(AT.landing);
  }

  private march(to: P) {
    const c = this.combat()?.get?.(SICARIUS);
    const p = this.world(to);
    if (c && p) c.march = { x: p.x, z: p.z, speed: this.q.flag('mq05-capito') === 'shout' ? 2.6 : 1.15 };
  }

  private killer() {
    const g = this.q.game;
    const c = this.combat()?.get?.(SICARIUS);
    if (!c || c.status !== 'active') return;
    const at = this.local(c.position);
    if (!at) return;
    if (at.z > AT.lamps.z - 0.4) this.killerMeets('lamps', c);
    if (at.z > AT.landing.z - 0.5) this.killerMeets('beans', c);
    if (at.x > AT.doorway.x - 0.45) this.killerMeets('pot', c);
    if (c.target || this.done.has('found')) return;
    const p = g.player?.position;
    // He finds you by walking into you; and a pot on the head tells him somebody is up.
    if (p && Math.hypot(p.x - c.position.x, p.z - c.position.z) < 1.5 && Math.abs(p.y - c.position.y) < 1.4) return this.found();
    if (this.done.has('hit:pot')) return this.found();
    // Across the landing, square to the door (cut across, he stood three seconds against the jamb), in, to the bed.
    if (!c.march) {
      if (at.x < 1 && at.z < AT.landing.z - 0.8) this.march(AT.landing);
      else if (at.x < 1 && Math.abs(at.z - AT.doorway.z) > 0.25) this.march({ ...AT.doorway, x: 0.35 });
      else if (at.x < 1) this.march({ ...AT.room, z: AT.doorway.z });
      else if (at.x < 4.4) this.march(AT.bedside);
      else this.atTheBed();
    }
    if (this.t > 40) this.found();
  }

  /** He stands over the bed. What he finds there depends on where you put the first man. */
  private atTheBed() {
    const g = this.q.game;
    const where = this.q.flag('mq05-lodger');
    if (!this.done.has('bed')) {
      this.done.add('bed');
      this.t = 0;
    }
    if (this.t < 2.4) return;
    if (where === 'bed') say(g, 'Man from Brundisium', 'Sorry. This one’s taken.', 3);
    else if (where === 'under') say(g, 'Under the bed', 'Has he been?', 3);
    this.found();
  }

  private found() {
    this.done.add('found');
    this.combat()?.engage?.(SICARIUS, { hostile: true, quest: 'mq-05-tabula', tags: ['mq-05-tabula', 'sicarius'] });
  }

  private killerMeets(trap: Trap, c: CombatantLike) {
    const t = TRAPS.find((x) => x.id === trap)!;
    if (!this.q.vars[t.varName] || this.done.has(`hit:${trap}`)) return;
    this.done.add(`hit:${trap}`);
    const g = this.q.game;
    if (trap === 'lamps' && this.warns()) {
      say(g, '', 'He steps over the lamps.', 2.5);
      return;
    }
    this.spend(trap);
    const core = this.combat()?.core;
    if (trap === 'pot') core?.stagger?.(c, 1.8, null);
    else core?.knockdown?.(c, null);
    core?.dealDamage?.(null, c, trap === 'lamps' ? 24 : trap === 'beans' ? 12 : 5);
    if (trap === 'lamps') {
      this.q.vars.hitLamps = true;
      say(g, 'Fuscus', 'You! Get off my lamps!', 3);
    }
  }

  /** The household comes up, when it is over: Helpis and Fuscus; and Florus, when he is heard on the stairs. */
  gather(who: readonly ('helpis' | 'fuscus' | 'florus')[] = ['helpis', 'fuscus']) {
    // The man on the floor is shown as a thing is, from across the room: over his face the lens was in his cloak.
    const g = this.q.game;
    this.offDead ??= setTalkMark(g, SICARIUS, {
      at: () => {
        const p = g.actors?.get?.(SICARIUS)?.position;
        return p ? { x: p.x, y: p.y + 0.45, z: p.z } : null;
      },
      size: 1.3,
    });
    for (const k of who) {
      const p = this.world(AT[k]);
      if (p) stage(this.q.game, HOUSEHOLD[k].id, p, HOUSEHOLD[k].heading, 'stand');
    }
  }

  // ---------------------------------------------------------------- the place

  /** The prompts this phase has: what is not set yet, and the light. */
  private prompts() {
    const g = this.q.game;
    const setting = this.phase === 'set' || (this.phase === 'second' && this.t < RESET_S);
    for (const t of TRAPS) {
      // In the dark only what he has been through can be put back.
      const spent = this.phase === 'second' && this.q.vars[`${t.varName}Ever`] === true;
      const want = setting && !this.q.vars[t.varName] && (this.phase === 'set' || spent);
      this.prompt(trapId(t.id), want, t.at, t.up, this.phase === 'set' ? t.verb : t.again, t.label);
    }
    this.prompt(LIGHT, this.phase === 'set', AT.room, 1.1, 'Put out', 'The light, and wait');
    void g;
  }

  private prompt(id: string, want: boolean, at: P, up: number, verb: string, label: string) {
    const have = this.offs.get(id);
    if (have) {
      have();
      this.offs.delete(id);
    }
    const inter = this.q.game.interactions as unknown as { add?(t: object): unknown } | undefined;
    if (!want || !inter?.add) return;
    const pos = new THREE.Vector3(0, -1e4, 0);
    const off = inter.add({
      id: `content:${id}`,
      reach: 2.4,
      position: () => {
        const w = this.world(at);
        return w ? pos.set(w.x, w.y + up, w.z) : pos.set(0, -1e4, 0);
      },
      verb: () => verb,
      label: () => label,
      interact: (g: Game) => g.events.emit('content:interact', { id }),
    });
    if (typeof off === 'function') this.offs.set(id, off as () => void);
  }

  /** What was set, to be seen: six lamps on a step, beans on the boards, a pot on a string. */
  private showProp(id: Trap) {
    const g = this.q.game;
    const cell = g.interiors?.objectOf?.(STAIR_CELL);
    if (!cell || this.props.has(id)) return;
    try {
      const b = new MeshBuilder();
      const d = new Draw(b);
      if (id === 'lamps') {
        for (let i = 0; i < 6; i++) placeProp(d, 'oil_lamp', -0.5 + (i % 3) * 0.48, i < 3 ? 1.33 : 1.52, i < 3 ? 4.98 : 5.24, i * 1.1);
        d.ellipsoid('black', 0.1, 1.336, 4.96, 0.42, 0.004, 0.09, { seg: [10, 3], shadow: false });
      } else if (id === 'beans') {
        for (let i = 0; i < 46; i++) d.ellipsoid('black', Math.sin(i * 2.4) * 0.62 * Math.sqrt(i / 46), 3.243, 8.35 + Math.cos(i * 2.4) * 0.45 * Math.sqrt(i / 46), 0.016, 0.01, 0.011, { seg: [5, 4], shadow: false });
      } else {
        d.rod('wood', { x: 1.25, y: 5.38, z: 9.09 }, { x: 1.25, y: 5.04, z: 9.09 }, 0.006, 4);
        d.ellipsoid('bronze', 1.25, 4.9, 9.09, 0.15, 0.13, 0.15, { seg: [12, 8] });
        d.cyl('bronze', 1.25, 5.01, 9.09, 0.12, 0.03, 12);
      }
      const o = b.build(`mq05:${id}`);
      cell.add(o);
      this.props.set(id, o);
    } catch (err) {
      console.warn('[content] stair prop', err);
    }
  }

  /**
   * The light in the room and on the landing (the kit's lamps in order: the foot of the stairs, the landing,
   * the window, the room). With the light out there is Capito's lamp below, what of it reaches the landing,
   * and the moon in the window: enough to see that somebody is standing in the door.
   */
  private lights(on: boolean) {
    const lamps = cellLamps(this.q.game, STAIR_CELL);
    const lit = on ? [4, 4, 0.24, 5] : [2.6, 1, 7, 0];
    lamps.forEach((l, i) => l.setIntensity(lit[i] ?? 0));
  }

  private addFigure(id: string, at: P, heading: number, loop: 'stand' | 'sleep'): boolean {
    const p = this.world(at);
    if (!p || !this.q.game.scene) return false;
    try {
      this.figures ??= new Tableau(this.q.game);
      // The camera looks for the man himself, who is nobody the town knows.
      this.offMark ??= setTalkMark(this.q.game, LODGER, { actor: `tableau:${id}` });
      return !!this.figures.add({ id, appearance: LODGER_LOOK, x: p.x, y: p.y, z: p.z, heading, loop });
    } catch (err) {
      console.warn('[content] stair figure', err);
      return false;
    }
  }

  private combat(): CombatLike | undefined {
    return this.q.game.combat as unknown as CombatLike | undefined;
  }

  private sound(id: string, at: P, volume = 1) {
    const p = this.world(at);
    if (p) this.q.game.audio?.play?.(id, { position: p, volume });
  }

  private world(p: P): THREE.Vector3 | null {
    return this.q.game.interiors?.toWorld?.(STAIR_CELL, p) ?? null;
  }

  /** The cell's frame is not turned: local is world less the origin. */
  private local(w: P): P | null {
    const o = this.world({ x: 0, y: 0, z: 0 });
    return o ? { x: w.x - o.x, y: w.y - o.y, z: w.z - o.z } : null;
  }
}
