/**
 * misc-fur-balnearius "The Bath Thief" (docs/design/quests-2026-12.md §6; world-life.md §4.8 Q3).
 *
 * Bathing at the Baths of Titus without the tip can cost the player their cloak (rest.bathe's 15 %,
 * src/life/effects.ts): the quest starts on 'life:option' with `detail.stolen` once mq-02 is done, or
 * from a hooked notice or rumour. Nicanor, the cloakroom attendant (capsarius), sells a cloak a day to
 * Crispina in her doorway off the Argiletum. She sold the player's to the optio of the vigiles, who
 * asked if it was stolen and was told no. He is wearing it when the player goes to report the theft.
 *
 *   start    ask Nicanor. He has a system with tickets                                      → watch
 *   watch    be near the side door at the bathing hours without Nicanor noticing: his boy comes
 *            out with a bundle                                                               → follow
 *   follow   go after the boy (a tail). Unseen to the end: the handover is overheard        → choose
 *            Seen: he bolts (a chase); he drops the bundle, and may be caught                → choose
 *            Lost                                                                            → lost
 *   lost     find the doorway off the Argiletum                                              → choose
 *   choose   (with or without the bundle) face Nicanor: Rhetoric 40, or proof (the bundle, Crispina's
 *            six denarii), or fists (stage fight)                                            → done-confront
 *            tell the optio, who is wearing the cloak                                         → done-report
 *            a curse tablet pushed into a tomb's libation pipe (stage curse, three days)      → done-curse
 *            take Nicanor's own cloak off peg one and sell it where he sells them (stage own) → done-own
 *            The bundle can be carried to Crispina: in nothing but a tunic the player is the new bath
 *            boy and is paid; in a cloak or with a sword she doesn't know them.
 *
 * Capsarii who stole clothes came before the prefect of the watch (Digest 1.15.3.5) [A]; receivers were
 * punished like thieves (47.16) [A]; tablets against bath thieves survive from Bath, "whether man or
 * woman, slave or free", and curse whoever has the thing [A, outside Rome]. The tickets are ours [G].
 *
 * Saves: every stage id of the first version is kept. A `follow` saved by it (no `leg`) becomes `lost`.
 * Flags: bath-stolen-cloak (item id), bath-curse-ending, bath-ending ('confront' | 'report' | 'own' |
 * 'curse'), bath-optio (what he wears: 'theirs' | 'cold' | 'own'), bath-boy-desk (the boy keeps the pegs).
 */
import * as THREE from 'three';
import { fight, groundAt, hint, placePosition, say, stage, unstage } from '../../content/director';
import { hasItem, isPlayer, noFightOn, takeItem } from '../../content/questkit';
import { between } from '../../content/hours';
import { Sequence, stageTicker } from '../../content/sequence';
import type { Game } from '../../core/Game';
import { stationAnchor, stationPoint } from '../../npc/crowd/stations';
import { attachProp } from '../../npc/props';
import type { LocationDef } from '../../npc/types';
import { armor, cloth } from '../../rpg/data/items/build';
import type { ItemDef } from '../../rpg/types';
import { body, Chase, placeThing, remarks, removeThing, stealthOf, Tail, walkable, type Point } from '../play';
import { makePegs, makeSack } from '../play/props';
import { defineQuest, type QuestContext } from '../types';

export const QUEST_ID = 'misc-fur-balnearius';
/** The bundle of cloaks the boy carries. */
export const BUNDLE = 'fascis-palliorum';
/** Nicanor's own cloak, off peg one. */
export const PEG_ONE = 'paenula-nicanoris';
/** The cloak from peg fourteen: the optio's, lost at the baths on the Kalends. */
export const PEG_FOURTEEN = 'sagum-peg-xiv';

const NICANOR = 'npc-sabinus-capsarius';
const BOY = 'npc-servus-balnei';
const CRISPINA = 'keeper-subura-receptatrix';
const OPTIO = 'npc-optio-vigilum';
const ONESIMUS = 'keeper-capena-plumbarius';
const DOOR = 'baths-titus:front';
const TABLET = 'defixio-furtum';
const MAIN_DONE = 'mq-02-tabella';
/** Game hours until the fever takes: three days. */
const CURSE_HOURS = 72;
/** And so long the bundle lies in the street before somebody has it. */
const BUNDLE_HOURS = 3;

// ------------------------------------------------------------------ places and things

/** The street outside Crispina's door (0.86 along the Argiletum, as her post in life/data/keepers/quests-f.ts). */
function doorway(out: number, side = 0): Point {
  const a = stationAnchor({ id: 'bath-doorway-anchor', lane: 'argiletum', at: 0.86, when: [], members: [] });
  if (!a) throw new Error('[quests-f] no Argiletum lane');
  return stationPoint(a, out, side);
}

export const locations: LocationDef[] = [
  { id: 'argiletum-doorways', name: 'The Upper Argiletum', position: doorway(0, 6), radius: 22, discoverable: false },
];

export const items: ItemDef[] = [
  {
    id: BUNDLE, name: 'A Bundle of Cloaks', latin: 'fascis palliorum', type: 'quest', questItem: true, weight: 0, value: 0, icon: '◒',
    description: 'Three cloaks rolled in a towel of the Baths of Titus. The peg tickets are still on them: 4, 19 and 26. So is a note. “Three. The brown one is new. It has always had the hole. N.”',
    tags: ['evidence', 'carry:sack', 'conspicuous'],
  },
  {
    id: PEG_ONE, name: 'Nicanor’s Cloak', latin: 'paenula Nicanoris', type: 'quest', questItem: true, weight: 0, value: 0, icon: '◒',
    description: 'Good thick wool, brushed this morning. The ticket on it says I.',
    tags: ['evidence', 'conspicuous'],
  },
  armor(PEG_FOURTEEN, 'The Cloak from Peg Fourteen', 'sagum', 'cloak', cloth(1), 1.8, 6, { garment: { kind: 'sagum', color: '#7a4a3a' } },
    'Somebody’s cloak. Heavy wool, with a burn the size of a hand near the hem and a strong smell of smoke. The ticket says XIV.'),
];

// ------------------------------------------------------------------ small helpers

/** A conversation node was reached. */
const hit = (e: { dialogueId: string; nodeId: string }, dialogue: string, node: string) => e.dialogueId === dialogue && e.nodeId === node;
const hourNow = (game: Game) => game.time?.hour ?? 12;
const bathing = (game: Game) => between(hourNow(game), 'h9', 'h11');
const atDesk = (game: Game) => between(hourNow(game), 'h8', 'h11');
const num = (v: unknown): number | undefined => (typeof v === 'number' ? v : undefined);

function doorPoint(game: Game): Point | null {
  const p = game.locations?.get(DOOR)?.position;
  return p ? { x: p.x, z: p.z } : null;
}

function distanceTo(game: Game, p: Point | null | undefined): number {
  const me = game.player?.position;
  return me && p ? Math.hypot(me.x - p.x, me.z - p.z) : Infinity;
}

// ------------------------------------------------------------------ what is out in the world now (not saved)

let tail: Tail | null = null;
let chase: Chase | null = null;
let ears: Sequence | null = null;
let pipe: (() => void) | null = null;
let ticker: (() => void) | null = null;
/** The game the ticker runs in (tests make many). */
let owner: Game | null = null;
let talk: (() => void) | null = null;
let watched: (() => void) | null = null;
/** Seconds Nicanor has not been looking at the player; seconds until he looks up from his pegs, or down again. */
let quiet = 0;
let turn = 0;
let busy = false;
let nagged = 0;

function stopRunning() {
  tail?.stop();
  chase?.stop();
  ears?.stop();
  tail = chase = ears = null;
}

function tidy(q: QuestContext) {
  stopRunning();
  for (const f of [pipe, ticker, talk, watched]) f?.();
  pipe = ticker = talk = watched = null;
  removeThing('bath-pegs');
  removeThing('bath-bundle');
  if (body(q.game, NICANOR)) unstage(q.game, NICANOR);
}

/** The people and things of this stage, looked after twice a second while the quest runs. */
function attend(q: QuestContext) {
  if (ticker && owner === q.game) return;
  owner = q.game;
  let t = 0;
  ticker = stageTicker(q.game).add({
    update(dt) {
      t += dt;
      if (t < 0.5 || q.game.paused || !q.running) return;
      const step = t;
      t = 0;
      desk(q, step);
      if (q.stage === 'watch') watchDoor(q, step);
      if (q.stage === 'own') ownDay(q);
    },
  });
  talk = remarks(q.game, {
    when: () => hasItem(q, BUNDLE),
    lines: ['Is that a cloak? Whose cloak is that?', 'I’ve got one like that. I had one like that.', 'Is somebody moving out?', 'That’s a towel from the Titus.', 'Look in there for a green one, will you? With a pin.'],
    every: 12,
  });
}

// ------------------------------------------------------------------ Nicanor at his pegs

let deskAt: { x: number; z: number; heading: number } | null = null;

/** Where he stands: beside the door, facing the street, with the pegs behind him. */
function deskPoint(game: Game): { x: number; z: number; heading: number } | null {
  if (deskAt) return deskAt;
  const d = doorPoint(game);
  const c = game.locations?.get('baths-titus')?.position;
  if (!d) return null;
  // Outward is away from the middle of the baths; his desk is three steps to the side of the way in.
  const h = c ? Math.atan2(d.x - c.x, d.z - c.z) : 0;
  const p = walkable(game, { x: d.x + Math.sin(h) * 0.5 + Math.cos(h) * 4.5, z: d.z + Math.cos(h) * 0.5 - Math.sin(h) * 4.5 }, 5);
  if (game.population?.grid?.ready?.(d.x, d.z)) deskAt = { x: p.x, z: p.z, heading: h };
  return { x: p.x, z: p.z, heading: h };
}

const PEG_STAGES = ['start', 'watch', 'follow', 'lost', 'choose'];

function desk(q: QuestContext, dt: number) {
  const g = q.game;
  const d = deskPoint(g);
  const on = !!d && PEG_STAGES.includes(q.stage) && atDesk(g) && distanceTo(g, d) < 90 && !g.dialogue?.active;
  if (!on || !d) {
    if (!g.dialogue?.active) {
      if (watched) (watched(), (watched = null));
      if (deskOut) {
        deskOut = false;
        removeThing('bath-pegs');
        if (q.stage !== 'fight') unstage(g, NICANOR);
      }
    }
    return;
  }
  const n = body(g, NICANOR);
  if (!deskOut || !n) {
    if (stage(g, NICANOR, { x: d.x, z: d.z }, d.heading, 'stand')) {
      deskOut = true;
      pegs(q, d);
    }
    return;
  }
  // He looks out at the street for a while, then sees to his pegs for a while.
  turn -= dt;
  if (turn <= 0) {
    busy = !busy;
    turn = busy ? 6 : 12;
    const rail = pegsAt(d);
    n.brain?.scriptStand(busy ? 'work' : 'stand', busy ? Math.atan2(rail.x - n.position.x, rail.z - n.position.z) : d.heading);
  }
  const near = distanceTo(g, d);
  // He minds who stands about while the boy is due, and who comes near peg one (not who waits a few steps off).
  const reach = q.stage === 'watch' ? 45 : q.stage === 'choose' && !q.vars.pegOne ? 12 : 0;
  if (near < reach && !watched) watched = stealthOf(g).watch({ npcId: NICANOR, scale: 0.8, street: q.stage === 'choose' });
  else if (near > reach + 6 && watched) (watched(), (watched = null));
}
let deskOut = false;

/** The rail stands against the wall, a step or two to one side of him: somebody could get to it while he looks at the street. */
const pegsAt = (d: { x: number; z: number; heading: number }): Point => ({
  x: d.x - Math.sin(d.heading) * 1.1 + Math.cos(d.heading) * 2.3,
  z: d.z - Math.cos(d.heading) * 1.1 - Math.sin(d.heading) * 2.3,
});

/** The rail of pegs. His own cloak hangs on peg one. */
function pegs(q: QuestContext, d: { x: number; z: number; heading: number }) {
  const own = !q.vars.pegOne;
  placeThing(q.game, {
    id: 'bath-pegs',
    at: pegsAt(d),
    heading: d.heading,
    object: () => makePegs(own),
    height: 1.35,
    reach: 2.4,
    verb: 'Take',
    label: 'The cloak on peg one',
    detail: () => 'Nicanor’s own',
    illegal: () => true,
    enabled: () => q.stage === 'choose' && !q.vars.pegOne,
    use: (g) => {
      const seen = stealthOf(g).seen(NICANOR);
      if (seen && seen.level >= 35) {
        // Seen: he puts it on, in the heat, and that is the end of that.
        q.vars.pegOne = 'worn';
        dress(q);
        say(g, 'Nicanor', 'That’s mine. That one’s mine. I’ll wear it.', 5);
        q.notify('Nicanor takes his cloak down off peg one and puts it on. It is a hot day.');
      } else {
        q.vars.pegOne = 'taken';
        g.player?.inventory?.add(PEG_ONE, 1, { source: 'quest' });
        q.notify('You have Nicanor’s own cloak. There is a woman on the Argiletum who buys them.');
      }
      pegs(q, d);
    },
  });
}

/** The boy comes out with the day's bundle once Nicanor has not been looking at the player for a while. */
function watchDoor(q: QuestContext, dt: number) {
  const g = q.game;
  const d = deskPoint(g);
  if (!d || !bathing(g) || g.dialogue?.active || distanceTo(g, d) > 80) {
    quiet = 0;
    return;
  }
  const seen = stealthOf(g).seen(NICANOR);
  nagged -= dt;
  if (seen && seen.level >= 35) {
    quiet = 0;
    if (nagged <= 0) {
      nagged = 14;
      say(g, 'Nicanor', num(q.vars.nags) ? 'He’s still there. No, leave it. Not while he’s still there.' : 'Did you want something? You’re standing in my light.', 4);
      if (!q.vars.nags) hint(g, 'Nothing will come out of that door while Nicanor can see you. Go further off, stand among people, or keep out of his sight.');
      q.vars.nags = (num(q.vars.nags) ?? 0) + 1;
    }
    return;
  }
  quiet += dt;
  if (quiet > 5) q.completeObjective('door');
}

/** Without a street to stand in (tests, no crowd) the door is watched by being there at the hour. */
function maybeWatch(q: QuestContext) {
  if (q.stage !== 'watch' || !bathing(q.game) || q.game.population) return;
  if (distanceTo(q.game, doorPoint(q.game)) <= 22) q.completeObjective('door');
}

// ------------------------------------------------------------------ the boy

/** His way from the side door to Crispina: along the streets, with stops. */
function route(game: Game): Point[] {
  const from = doorPoint(game);
  const to = walkable(game, doorway(-1.6, -1.2), 5);
  const nav = (game.population as { nav?: { findPath?(ax: number, az: number, bx: number, bz: number): Point[] | null } } | undefined)?.nav;
  const path = from ? nav?.findPath?.(from.x, from.z, to.x, to.z) : null;
  if (!path || path.length < 2) return [to];
  let total = 0;
  for (let i = 1; i < path.length; i++) total += Math.hypot(path[i].x - path[i - 1].x, path[i].z - path[i - 1].z);
  const at = (f: number): Point => {
    let left = total * f;
    for (let i = 1; i < path.length; i++) {
      const s = Math.hypot(path[i].x - path[i - 1].x, path[i].z - path[i - 1].z);
      if (left <= s && s > 0) return { x: path[i - 1].x + ((path[i].x - path[i - 1].x) * left) / s, z: path[i - 1].z + ((path[i].z - path[i - 1].z) * left) / s };
      left -= s;
    }
    return path[path.length - 1];
  };
  return [at(0.14), at(0.36), at(0.6), at(0.82), to];
}

/** Put the boy on his way (from a saved leg after a load). */
function sendBoy(q: QuestContext) {
  const g = q.game;
  const way = route(g);
  const leg = Math.min(way.length - 1, num(q.vars.leg) ?? 0);
  const start = leg > 0 ? way[leg - 1] : doorPoint(g);
  if (!start || !g.population) return;
  // Stage him there (that spawns him), then let him go: a posed person can't walk.
  stage(g, BOY, walkable(g, start), 0, 'stand');
  unstage(g, BOY);
  const boy = body(g, BOY);
  if (boy?.humanoid && !boy.prop) boy.prop = attachProp(boy.humanoid, 'sack');
  const barks = ['', 'Three. Three, and the brown one’s new.', '', 'Up past the dice and don’t talk to anybody.'];
  tail = new Tail(g, {
    npcId: BOY,
    speed: 2.3,
    glance: [9, 15],
    doubleBack: 2,
    onDoubleBack: () => say(g, 'The bath boy', 'Did I shut the door? I shut the door.', 3),
    from: leg,
    legs: way.map((p, i) => ({
      ...p,
      wait: i === way.length - 1 ? 0.5 : i === 0 ? undefined : 3,
      look: i === 1 || i === 3,
      then: () => {
        if (barks[i] && distanceTo(g, p) < 16) say(g, 'The bath boy', barks[i], 3.5);
      },
    })),
    onLeg: (i) => {
      q.vars.leg = i;
    },
    onWonders: () => hint(g, 'He has stopped. Stand still, or get out of his sight.'),
    onNoticed: () => bolt(q),
    onLost: () => {
      unstageBoy(g);
      if (q.stage === 'follow') q.setStage('lost');
    },
    onArrived: () => handover(q),
  });
}

function unstageBoy(g: Game) {
  tail = chase = null;
  const n = body(g, BOY);
  if (!n) return;
  const pop = g.population as { undirect?(n: unknown): void; despawn?(n: unknown): void };
  pop.undirect?.(n);
  // He belongs to the baths: once he has gone in somewhere he is out of the street.
  if (distanceTo(g, n.position) > 30) pop.despawn?.(n);
}

/** He has seen you: he runs, and after a few steps the bundle is too much for him. */
function bolt(q: QuestContext) {
  const g = q.game;
  tail = null;
  const n = body(g, BOY);
  if (!n) return q.setStage('lost');
  say(g, 'The bath boy', 'No. No, it’s washing!', 3);
  const me = g.player.position;
  const h = Math.atan2(n.position.x - me.x, n.position.z - me.z);
  const away = (a: number, m: number): Point => ({ x: n.position.x + Math.sin(h + a) * m, z: n.position.z + Math.cos(h + a) * m });
  chase = new Chase(g, {
    npcId: BOY,
    route: [away(0.15, 26), away(-0.35, 60), away(0.1, 95)],
    pace: (t) => (t < 3.2 ? 4.4 : 5.6),
    grab: 1.7,
    start: 1,
    escape: 40,
    beats: [
      {
        at: 3.2,
        run: (b) => {
          b.prop?.dispose();
          b.prop = null;
          q.vars.bx = Math.round(b.position.x * 10) / 10;
          q.vars.bz = Math.round(b.position.z * 10) / 10;
          dropBundle(q);
          say(g, 'The bath boy', 'Have it! Have it!', 3);
        },
      },
    ],
    onCaught: (b) => {
      chase = null;
      b.humanoid?.play?.('yield');
      if (b.prop) {
        b.prop.dispose();
        b.prop = null;
      }
      q.vars.caught = true;
      if (g.dialogue?.start(BOY)) return;
      q.setStage('choose');
    },
    onAway: () => {
      unstageBoy(g);
      if (q.stage === 'follow' && !hasItem(q, BUNDLE)) hint(g, 'The boy has gone. The bundle hasn’t.');
    },
  });
}

function dropBundle(q: QuestContext) {
  const x = num(q.vars.bx);
  const z = num(q.vars.bz);
  if (x === undefined || z === undefined || hasItem(q, BUNDLE)) return;
  q.vars.bt ??= q.game.time?.totalHours ?? 0;
  placeThing(q.game, {
    id: 'bath-bundle', item: BUNDLE, at: { x, z }, object: makeSack, height: 0.25, reach: 2.8, verb: 'Pick up', label: 'A bundle in a bath towel',
    use: () => pickUp(q),
  });
  q.reveal('pick');
  q.completeObjective('bundle');
}

function pickUp(q: QuestContext) {
  removeThing('bath-bundle');
  delete q.vars.bx;
  if (!hasItem(q, BUNDLE)) q.game.player?.inventory?.add(BUNDLE, 1, { source: 'quest' });
  q.notify('Three cloaks with their peg tickets on, and a note for a woman in a doorway off the Argiletum: “The brown one is new. It has always had the hole. N.”');
  if (q.stage === 'follow' && !chase) q.setStage('choose');
}

/** He gets there and the player is near enough to hear. */
function handover(q: QuestContext) {
  const g = q.game;
  tail = null;
  q.vars.heard = true;
  ears = new Sequence(g)
    .at(0.3, () => say(g, 'Crispina', 'You’re late.', 2.4))
    .at(3, () => say(g, 'The bath boy', 'He says the brown one’s new.', 2.8))
    .at(6, () => {
      const b = body(g, BOY);
      b?.prop?.dispose();
      if (b) b.prop = null;
      say(g, 'Crispina', 'It’s got a hole in it.', 2.6);
    })
    .at(9, () => say(g, 'The bath boy', 'He says that’s new too.', 2.8))
    .at(12.2, () => {
      ears = null;
      unstageBoy(g);
      if (q.stage === 'follow') q.setStage('choose');
    })
    .start();
}

// ------------------------------------------------------------------ the libation pipe

function placePipe(q: QuestContext) {
  pipe?.();
  pipe = null;
  const game = q.game;
  const inter = game.interactions;
  // At the letter-cutter's tomb on the Via Appia (his post), the round monument 4 m back toward the gate; else by the cart stand.
  const post = game.life?.whereIs?.(ONESIMUS)?.look;
  const base = post ? groundAt(game, { x: post.x - 2.2, z: post.z - 3.0 }) : placePosition(game, 'capena-extra');
  if (!inter?.add || !base) return;
  const p = new THREE.Vector3(base.x, base.y + 0.9, base.z);
  pipe = inter.add({
    id: 'content:bath-libation',
    reach: 2.6,
    position: () => p,
    verb: () => 'Push a tablet into the pipe',
    label: () => 'Libation pipe of a tomb',
    interact: (g) => {
      if (!hasItem(q, TABLET)) {
        g.events.emit('rpg:notify', { text: 'You have nothing to push into it. Onesimus, who cuts letters among the tombs, writes tablets for a denarius.', kind: 'info' });
        return;
      }
      g.events.emit('content:interact', { id: 'bath-libation' });
    },
  }) as () => void;
}

// ------------------------------------------------------------------ afterwards

function cloakId(q: QuestContext): string {
  const id = q.flag('bath-stolen-cloak');
  return typeof id === 'string' && id ? id : 'paenula';
}

/** The cloak comes back to the player. */
function returnCloak(q: QuestContext) {
  q.game.player?.inventory?.add(cloakId(q), 1, { source: 'quest' });
  q.setFlag('bath-stolen-cloak', '');
  takeItem(q, BUNDLE);
  takeItem(q, PEG_ONE);
}

type Garment = { kind: string; color?: string };

/** As they were written, before any quest dressed them (another game may be started without a reload). */
const asWritten = new Map<string, Garment[]>();

/** What somebody has on from now on, and on their back at once if they are about. */
function wears(q: QuestContext, id: string, change: ((own: Garment[]) => Garment[]) | null) {
  const def = q.game.npcs?.get(id) as { appearance: { garments?: Garment[] } } | undefined;
  if (!def) return;
  if (!asWritten.has(id)) asWritten.set(id, def.appearance.garments ?? []);
  const own = asWritten.get(id)!;
  const garments = change ? change(own) : own;
  if (JSON.stringify(garments) === JSON.stringify(def.appearance.garments ?? [])) return;
  def.appearance = { ...def.appearance, garments };
  const h = body(q.game, id)?.humanoid as unknown as { setGarments?(g: Garment[]): void } | undefined;
  h?.setGarments?.(garments);
}

/** The optio: the stolen cloak while the quest is open, then none, or his own from peg fourteen. Nicanor: his own, if he had to. */
function dress(q: QuestContext) {
  const has = q.flag('bath-optio');
  const stolen = (q.game.items?.get(cloakId(q))?.visual as { garment?: Garment } | undefined)?.garment ?? { kind: 'paenula', color: '#6b5236' };
  const tunic = (own: Garment[]) => own.filter((x) => x.kind.startsWith('tunica'));
  wears(q, OPTIO, typeof has !== 'string' || has === 'own' ? null : (own) => [...tunic(own), ...(has === 'theirs' ? [stolen] : [])]);
  wears(q, NICANOR, q.vars.pegOne === 'worn' ? (own) => [...own, { kind: 'paenula', color: '#7c3a2c' }] : null);
}

let boyOff: (() => void) | null = null;
let boyGame: Game | null = null;

/** The boy keeps the pegs now (after Nicanor has been taken off them): looked after once a second, whatever way the player comes. */
function boyAtDesk(q: QuestContext) {
  const g = q.game;
  if (!q.flag('bath-boy-desk') || (boyOff && boyGame === g)) return;
  boyOff?.();
  boyGame = g;
  let t = 1;
  let out = false;
  let release: (() => void) | undefined;
  const off = stageTicker(g).add({
    update(dt) {
      t += dt;
      if (t < 1 || g.paused || g.dialogue?.active) return;
      t = 0;
      // An older save, or another game: he is a boy who carries things again.
      if (!q.flag('bath-boy-desk')) return boyOff?.();
      release ??= g.population?.holdNamed?.(NICANOR);
      const d = deskPoint(g);
      const on = !!d && atDesk(g) && distanceTo(g, d) < 90;
      if (on && (!out || !body(g, BOY))) out = stage(g, BOY, { x: d.x, z: d.z }, d.heading, 'stand');
      else if (!on && out) {
        out = false;
        unstage(g, BOY);
      }
    },
  });
  boyOff = () => {
    off();
    release?.();
    boyOff = null;
    if (out) unstage(g, BOY);
  };
}

/** The day after: once the baths are open again the boy is at the pegs. */
function ownDay(q: QuestContext) {
  const since = (q.game.time?.totalHours ?? 0) - (num(q.vars.soldAt) ?? 0);
  if (q.flag('bath-boy-desk') || since < 8 || !atDesk(q.game)) return;
  q.setFlag('bath-boy-desk', true);
  boyAtDesk(q);
}

function finish(q: QuestContext, how: 'confront' | 'report' | 'own' | 'curse') {
  tidy(q);
  returnCloak(q);
  q.setFlag('bath-ending', how);
}

/** He won. It can be had out with him again, or some other way. */
function onTheSteps(q: QuestContext) {
  q.notify('You wake up on the steps of the baths. Nicanor has put your things beside you. Nothing is missing.');
  q.setStage('choose');
}

export default defineQuest({
  id: QUEST_ID,
  title: 'The Bath Thief',
  latin: 'Fur Balnearius',
  category: 'misc',
  giver: NICANOR,
  summary: 'A cloak a day goes from the pegs at the Baths of Titus.',
  // Keeps the triggers live after the end: they put back who keeps the pegs and what the optio wears. Nothing restarts it.
  repeatable: true,
  stages: {
    start: {
      journal: 'A cloak a day goes missing at the Baths of Titus. There is a man at the side door who looks after them, from the eighth hour to the eleventh. I’ll start with him.',
      objectives: [{ id: 'ask', text: 'Ask Nicanor, who keeps the cloaks (side door of the Baths of Titus, 8th to 11th hour)', target: { kind: 'npc', id: NICANOR } }],
      onEnter: attend,
      next: 'watch',
    },
    watch: {
      journal: 'He has tickets. He is very pleased with the tickets. He says he doesn’t know where the cloaks go. I’ll keep an eye on that side door from somewhere he can’t see me, between the ninth hour and the eleventh.',
      objectives: [{ id: 'door', text: 'Watch the side door, out of Nicanor’s sight (9th to 11th hour; T to wait)', target: { kind: 'location', id: DOOR } }],
      onEnter: (q) => {
        quiet = 0;
        attend(q);
        q.setFlag('bath-optio', 'theirs');
        dress(q);
      },
      next: 'follow',
    },
    follow: {
      journal: 'A boy came out with a bundle on his shoulder and set off up the street. I went after him.',
      // No marker on him: he is a boy with a sack on his shoulder, and the player has eyes.
      objectives: [
        { id: 'bundle', text: 'See where the boy takes the bundle, without being seen' },
        { id: 'pick', text: 'Pick up the bundle he let go of', hidden: true, target: { kind: 'item', id: BUNDLE } },
      ],
      onEnter: (q) => {
        attend(q);
        q.vars.leg = 0;
        q.notify('A boy has come out of the side door with a bundle.');
        sendBoy(q);
      },
      next: 'choose',
    },
    lost: {
      journal: 'I lost him. He was making for the top of the Argiletum, where the doorways are. Somebody up there takes in cloaks.',
      objectives: [{ id: 'doorway', text: 'Find out who takes in cloaks at the top of the Argiletum (afternoon to night)', short: 'Find out who takes in cloaks', target: { kind: 'location', id: 'argiletum-doorways' } }],
      onEnter: attend,
      next: 'choose',
    },
    choose: {
      journal: 'Nicanor takes a cloak off the pegs every day and the boy carries it to a woman called Crispina, in a doorway off the Argiletum. She sells it on. I could have it out with him, or tell the watch, or have a curse written. Or he could lose a cloak himself. His own hangs on peg one.',
      objectives: [
        { id: 'deal', text: 'Settle it with Nicanor, or tell the watch (at night, in the Velabrum)', target: { kind: 'npc', id: NICANOR } },
        { id: 'who', text: 'Ask Crispina who bought the last one', optional: true, target: { kind: 'npc', id: CRISPINA } },
      ],
      onEnter: (q) => {
        attend(q);
        placePipe(q);
      },
    },
    own: {
      journal: 'I sold Crispina Nicanor’s own cloak, off his own peg. I’d like to be at the baths tomorrow when he looks for it.',
      objectives: [{ id: 'see', text: 'Go by the side door of the Baths of Titus tomorrow (8th to 11th hour)', target: { kind: 'location', id: DOOR } }],
      onEnter: (q) => {
        q.vars.soldAt = q.game.time?.totalHours ?? 0;
        pipe?.();
        pipe = null;
        attend(q);
      },
    },
    fight: {
      journal: 'I told Nicanor I would have my cloak back, and not by asking. He put his fists up the wrong way round.',
      objectives: [{ id: 'ko', text: 'Knock Nicanor down, or make him yield (fists)', target: { kind: 'npc', id: NICANOR } }],
      onEnter: (q) => {
        pipe?.();
        pipe = null;
        attend(q);
        removeThing('bath-pegs');
        unstage(q.game, NICANOR);
        const id = fight(q.game, NICANOR, 'ebrius-rixator', DOOR, { brawl: true, tags: [QUEST_ID], quest: QUEST_ID }, { x: 0, z: 1.5 });
        if (id) hint(q.game, 'Sheathe your blade (R) and use your fists: fists always knock out. Drawing a blade turns this into assault.');
      },
    },
    curse: {
      journal: 'I had a tablet written against whoever has the cloak, man or woman, slave or free, and pushed it down the pipe of somebody’s tomb outside the Capena Gate. It made a small noise at the bottom. Onesimus says three days.',
      objectives: [{ id: 'wait', text: 'Wait three days (T)' }],
      onEnter: (q) => {
        pipe?.();
        pipe = null;
        takeItem(q, TABLET);
        q.vars.curseAt = q.game.time?.totalHours ?? 0;
      },
    },
    'done-confront': {
      journal: 'I have my cloak. Nicanor went to an officer of the watch and asked for it, and came back without his sandals. He gave me five denarii so that nobody hears about it.',
      onEnter: (q) => {
        q.setFlag('bath-optio', 'cold');
        finish(q, 'confront');
        dress(q);
        q.giveReward({ denarii: 5, skills: [{ id: 'stealth', amount: 10 }] });
      },
      end: 'complete',
    },
    'done-report': {
      journal: 'I went to report the cloak to the optio of the watch and he was wearing it. He took it off, wrote it down as recovered, and gave me a receipt. Then he sent for Nicanor. I have eight denarii out of Nicanor’s box, and the boy has the pegs.',
      onEnter: (q) => {
        const own = takeItem(q, PEG_FOURTEEN);
        q.setFlag('bath-optio', own ? 'own' : 'cold');
        finish(q, 'report');
        dress(q);
        q.setFlag('bath-boy-desk', true);
        boyAtDesk(q);
        q.giveReward({ denarii: 8, skills: [{ id: 'stealth', amount: 10 }] });
      },
      end: 'complete',
    },
    'done-curse': {
      journal: 'Three days. Nicanor has a fever and won’t let anybody near him. So has an optio of the watch, who never did anything but buy a cloak. He sent it back to the baths with a man and told him to hang it up and come away. It was on the peg when I went by.',
      onEnter: (q) => {
        q.setFlag('bath-optio', 'cold');
        finish(q, 'curse');
        dress(q);
        q.setFlag('bath-curse-ending', true);
      },
      end: 'complete',
    },
    'done-own': {
      journal: 'Nicanor went to the watch about his cloak, and told them where they should look for it. They looked. My own was there with the optio. The boy has the pegs now, and he doesn’t use the tickets.',
      onEnter: (q) => {
        q.setFlag('bath-optio', 'cold');
        finish(q, 'own');
        dress(q);
        q.setFlag('bath-boy-desk', true);
        boyAtDesk(q);
        q.giveReward({ skills: [{ id: 'stealth', amount: 20 }] });
      },
      end: 'complete',
    },
    'fail-dead': {
      journal: 'I killed a man over a cloak. The vigiles will want to know about it, and they know where I leave my cloak.',
      onEnter: tidy,
      end: 'fail',
    },
  },
  triggers: {
    // The theft itself: the cloak taken from the peg at the baths, once the opening nights are over.
    'life:option': (q, e) => {
      const stolen = e.detail?.stolen;
      if (q.done || typeof stolen !== 'string' || !stolen) return;
      if (!q.quest(MAIN_DONE)?.done) return;
      q.setFlag('bath-stolen-cloak', stolen);
      q.start();
    },
    'game:started': (q) => dress(q),
    'save:loaded': (q) => {
      dress(q);
      boyOff?.();
      boyAtDesk(q);
    },
  },
  on: {
    'dialogue:node': (q, e) => {
      if (hit(e, 'dlg-bath-nicanor', 'sabShrug') && q.stage === 'start') q.completeObjective('ask');
      if (hit(e, 'dlg-bath-nicanor', 'sabFight') && q.stage === 'choose') q.setStage('fight');
      if (hit(e, 'dlg-bath-nicanor', 'sabPaid') && q.stage === 'choose') q.setStage('done-confront');
      if (hit(e, 'dlg-bath-optio', 'reportSabinusDone') && q.stage === 'choose') q.setStage('done-report');
      if (hit(e, 'dlg-bath-crispina', 'bWho') && q.stage === 'choose') q.completeObjective('who');
      if (hit(e, 'dlg-bath-crispina', 'bundleTold') && q.stage === 'lost') q.completeObjective('doorway');
      if (hit(e, 'dlg-bath-crispina', 'bOwnPaid') && q.stage === 'choose') q.setStage('own');
      if (hit(e, 'dlg-bath-boy', 'boyDone') && q.stage === 'own') {
        q.completeObjective('see');
        q.setStage('done-own');
      }
    },
    'dialogue:ended': (q, e) => {
      if (e.npcId !== BOY || !q.vars.caught || q.stage !== 'follow') return;
      // Whatever was said to him, he goes his way and the player knows where the cloaks go.
      removeThing('bath-bundle');
      delete q.vars.bx;
      unstageBoy(q.game);
      q.setStage('choose');
    },
    'content:interact': (q, e) => {
      if (e.id === 'bath-libation' && q.stage === 'choose' && hasItem(q, TABLET)) q.setStage('curse');
    },
    'location:entered': (q, e) => {
      if (e.locationId === DOOR) maybeWatch(q);
    },
    'item:added': (q, e) => {
      // The bundle picked up while he is still running: that settles where it goes, whoever gets away.
      if (e.itemId === BUNDLE && q.stage === 'follow') {
        chase?.stop();
        unstageBoy(q.game);
        if (!q.vars.caught) q.setStage('choose');
      }
    },
    'time:hour': (q) => {
      maybeWatch(q);
      if (q.stage === 'fight' && noFightOn(q)) q.setStage('choose'); // walked away from it
      // Left in the street, a bundle of cloaks does not lie there long.
      if (q.stage === 'follow' && !chase && num(q.vars.bx) !== undefined && (q.game.time?.totalHours ?? 0) - (num(q.vars.bt) ?? Infinity) >= BUNDLE_HOURS) {
        removeThing('bath-bundle');
        delete q.vars.bx;
        q.notify('Somebody has been past and picked up the bundle.');
        q.setStage('lost');
      }
      if (q.stage === 'curse') {
        const since = num(q.vars.curseAt) ?? 0;
        if ((q.game.time?.totalHours ?? 0) - since >= CURSE_HOURS) {
          q.completeObjective('wait');
          q.setStage('done-curse');
        }
      }
    },
    'actor:yielded': (q, e) => {
      if (q.stage === 'fight' && isPlayer(e.actorId)) return onTheSteps(q);
      if (q.stage === 'fight' && e.actorId.split('~')[0] === NICANOR) q.setStage('done-confront');
    },
    'actor:killed': (q, e) => {
      if (q.stage === 'fight' && isPlayer(e.victimId)) return onTheSteps(q);
      if (e.victimId.split('~')[0] !== NICANOR) return;
      if (q.stage === 'fight' && !e.tags?.includes('dead')) q.setStage('done-confront');
      else if (['choose', 'fight', 'curse', 'own'].includes(q.stage)) q.setStage('fail-dead');
    },
    'save:loaded': (q) => {
      // Nothing of the last session is still about.
      stopRunning();
      for (const f of [ticker, talk, watched]) f?.();
      ticker = talk = watched = null;
      deskOut = false;
      removeThing('bath-pegs');
      removeThing('bath-bundle');
      if (q.stage === 'fight') q.setStage('choose'); // nobody's fists are in a save
      if (q.stage !== 'curse') attend(q);
      if (q.stage !== 'start') {
        if (q.flag('bath-optio') === undefined) q.setFlag('bath-optio', 'theirs');
        dress(q);
      }
      if (q.stage === 'choose') placePipe(q);
      boyOff?.();
      boyAtDesk(q);
      if (q.stage !== 'follow') return;
      if (num(q.vars.bx) !== undefined) dropBundle(q);
      else if (hasItem(q, BUNDLE) || q.vars.caught || q.vars.heard) q.setStage('choose');
      // Saved by the first version, which only had a marker on Crispina.
      else if (num(q.vars.leg) === undefined) q.setStage('lost');
      else sendBoy(q);
    },
  },
});
