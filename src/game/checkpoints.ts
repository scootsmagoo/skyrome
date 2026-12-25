/**
 * Golden-path checkpoints for testing: `?part=<id>` boots straight into one portion of the v0.1
 * opening with the quests, items and time of day it needs, as if the player had played up to it.
 * The README's "Testing the opening" table links each one.
 */
import type { Game } from '../core/Game';
import { scriptedDeath } from '../content/director';
import { dunColumna } from '../world/interiors/columna';
import { worldToLocal } from '../world/interiors/InteriorSystem';

export interface Checkpoint {
  id: string;
  /** What the tester plays from here. */
  label: string;
  /** Landmark to start at (as `?at=`). */
  at: string;
  hour: number;
  /** A quest location to stand at after the setup (where the landmark spawn would be off the mark). */
  place?: string;
  setup(game: Game): void;
}

const MQ01 = 'mq-01-madida-capena';
const MQ02 = 'mq-02-tabella';
const MQ03 = 'mq-03-lemuria';
const MQ04 = 'mq-04-columna';
const MQ05 = 'mq-05-tabula';
const LUD01 = 'lud-01-sacramentum';
const TABLET = 'quest-tabella-signata';

function give(game: Game, id: string) {
  const inv = game.player?.inventory;
  if (inv && !inv.count(id)) inv.add(id, 1, { source: 'quest' });
}

/** Chapter 1 played: the courier dead, the tablet in the belt (mq-02 then starts by itself). */
function afterGate(game: Game) {
  game.quests.flags.set('festus-dead', true);
  game.quests.flags.set('promised-festus', true);
  for (const f of ['festus-room', 'festus-paid', 'festus-family-known']) game.quests.flags.set(f, true);
  give(game, TABLET);
  scriptedDeath(game, 'npc-festus', 'npc-mus');
  game.quests.setStage(MQ01, 'done');
}

/** Up to the Mouse: Gratus heard the story, Glaucus named Dizas (mq-02 'mus'). */
function afterGlaucus(game: Game) {
  afterGate(game);
  game.quests.flags.set('clue-mus', true);
  game.quests.setStage(MQ02, 'mus');
}

/** Chapter 2 played: the tablet delivered at dusk (mq-03 then starts by itself). */
function afterDelivery(game: Game) {
  afterGlaucus(game);
  game.quests.flags.set('mus-fate', 'fled');
  game.player?.inventory?.remove(TABLET, 1);
  give(game, 'quest-tessera-peregrina');
  give(game, 'quest-chirographum-gratti');
  game.quests.setStage(MQ02, 'done');
}

/** Chapter 3 played: the message read, mq-03 done (which starts mq-04 at dawn), the eve of the dedication. */
function afterLemuria(game: Game) {
  afterDelivery(game);
  game.quests.setStage(MQ03, 'done');
  game.calendar?.stepToAnchor?.();
  give(game, 'quest-nuntius-festi');
}

/**
 * Chapter 4 played: the archer spared (he talks, and Pudens has him), the token and the arrow in the
 * belt, the calendar stepped onto 13 May (not for the evening before it: `sameDay`); mq-04 done starts
 * mq-05 (the camp opens at first light).
 */
function afterColumn(game: Game, sameDay = false) {
  afterLemuria(game);
  game.quests.flags.set('columna-open', true);
  game.quests.flags.set('bitus-fate', 'spared');
  game.quests.flags.set('mq04-bitus-target', true);
  game.quests.flags.set('hawk-saw', 'plain');
  game.quests.flags.set('mardonius-three', true);
  game.quests.flags.set('bed-festus', true);
  give(game, 'quest-tessera-mucaporis');
  give(game, 'quest-sagitta-dacica');
  // What Mus's chest gave in chapter 2 (the checkpoints skip it): the board pins them.
  give(game, 'quest-tabula-rasa');
  give(game, 'quest-drachma-parthica');
  game.player?.inventory?.remove('quest-nuntius-festi', 1);
  for (const f of ['list-known', 'bag-is-evidence']) game.quests.flags.set(f, true);
  if (!sameDay) game.calendar?.stepToAnchor?.();
  game.quests.setStage(MQ04, 'done');
}

/** The night on the lamp shop's stairs behind them, and the knife-man's tablet in the belt (mq-05). */
function afterStairs(game: Game) {
  // (first: near the camp the man in the dark cloak would come out for the player as soon as mq-05 starts)
  for (const [k, v] of [['mq05-sicarius-dead', true], ['mq05-night', 'stairs'], ['mq05-capito', 'quiet'], ['mq05-lodger', 'bed']] as const) game.quests.flags.set(k, v);
  afterColumn(game);
  give(game, 'quest-tabula-sicarii');
}

/** Hired, and the shopping list explained to Pudens as it is (mq-05 done). */
function afterBoard(game: Game) {
  afterStairs(game);
  game.quests.flags.set('pudens-list', 'mine');
  game.quests.setStage(MQ05, 'board');
  game.quests.setStage(MQ05, 'done');
}

/** Put the player on the stair's top landing, through the cell's own entry (fade, then inside). */
function atStairTop(game: Game) {
  const top = game.interiors?.spot(dunColumna.id, 'top');
  const origin = top ? dunColumna.origin(game) : null;
  if (!origin || !top) return;
  void game.interiors?.enter(dunColumna.id, worldToLocal(origin, top.position), top.heading - origin.rotY);
}

export const CHECKPOINTS: Checkpoint[] = [
  {
    id: 'city',
    label: 'After the ambush: the tablet to the Forum, up the Circus valley',
    at: 'porta-capena',
    hour: 5.8,
    setup: afterGate,
  },
  {
    id: 'castor',
    label: 'In the Forum with the tablet: the strongrooms of Castor, the keeper and Gratus',
    at: 'miliarium-aureum',
    hour: 8.5,
    setup: afterGate,
  },
  {
    id: 'ludus',
    label: 'Gratus sends you to the Ludus Magnus: Glaucus names the man with the curved blade',
    at: 'temple-castor-pollux',
    hour: 9.4,
    setup: (game) => {
      afterGate(game);
      game.quests.setStage(MQ02, 'ludus');
    },
  },
  {
    id: 'mouse',
    label: 'The Mouse: the burned shop off the Vicus Tuscus, and your bag',
    at: 'temple-castor-pollux',
    hour: 11,
    place: 'taberna-collapsa',
    setup: afterGlaucus,
  },
  {
    id: 'deliver',
    label: 'After sunset: the tablet to Gratus at the strongrooms, and the cipher',
    at: 'temple-castor-pollux',
    hour: 19.8,
    setup: (game) => {
      afterGlaucus(game);
      game.quests.flags.set('mus-fate', 'fled');
      give(game, 'quest-sacculum-festi');
      game.quests.setStage(MQ02, 'dusk');
    },
  },
  {
    id: 'lemuria',
    label: 'The Lemuria: Festus’s family in the Velabrum, the midnight rite, the twin',
    at: 'temple-castor-pollux',
    hour: 21,
    place: 'insula-mariorum',
    setup: afterDelivery,
  },
  {
    id: 'twin',
    label: 'After the rite: find Gemellus at Tryphon’s bookshop, then warn Gratus',
    at: 'temple-castor-pollux',
    hour: 0.6,
    place: 'taberna-tryphonis',
    setup: (game) => {
      afterDelivery(game);
      game.quests.setStage(MQ03, 'gemellus');
    },
  },
  {
    id: 'dedication',
    label: 'The dedication: Gratus’s briefing in the Column court, then the ceremony',
    at: 'forum-trajan',
    hour: 6.5,
    place: 'column-trajan',
    setup: (game) => {
      afterLemuria(game);
      game.quests.setStage(MQ04, 'post');
    },
  },
  {
    id: 'column',
    label: 'The Column’s door is open: climb the stair, the two knife-men on the landings',
    at: 'column-trajan',
    hour: 7.5,
    place: 'column-door',
    setup: (game) => {
      afterLemuria(game);
      game.quests.setStage(MQ04, 'climb');
    },
  },
  {
    id: 'summit',
    label: 'At the top of the stair: out onto the platform to stop the archer',
    at: 'column-trajan',
    hour: 8,
    setup: (game) => {
      afterLemuria(game);
      game.quests.setStage(MQ04, 'climb');
      atStairTop(game);
    },
  },
  {
    id: 'aftermath',
    label: 'After the archer: Bitus spared and taken down; Gratus in the court, Pudens’s summons',
    at: 'column-trajan',
    hour: 9,
    place: 'column-trajan',
    setup: (game) => {
      afterLemuria(game);
      game.quests.flags.set('columna-open', true);
      game.quests.flags.set('bitus-fate', 'spared');
      give(game, 'quest-tessera-mucaporis');
      game.quests.setStage(MQ04, 'aftermath');
    },
  },
  {
    id: 'stairs',
    label: 'The night after the Column: a bed at the lamp shop, Capito on the stairs, and a man coming up them',
    at: 'temple-castor-pollux',
    hour: 20,
    place: 'insula-mariorum',
    setup: (game) => afterColumn(game, true),
  },
  {
    id: 'camp',
    label: 'The morning after the Column: up the Caelian to the Castra Peregrina (the follower, the gate)',
    at: 'colosseum',
    hour: 7,
    setup: (game) => afterColumn(game),
  },
  {
    id: 'board',
    label: 'Inside the Castra Peregrina: Pudens’s offer and the board (Gratus in the infirmary, Bitus in the cell)',
    at: 'castra-peregrina',
    hour: 8,
    place: 'peregrina-principia-gate',
    setup: (game) => {
      afterStairs(game);
      game.quests.setStage(MQ05, 'pudens');
    },
  },
  {
    id: 'purse',
    label: 'Act II: The Purse begins. Pudens in his office, the board open (ask him about the Purse)',
    at: 'castra-peregrina',
    hour: 8,
    place: 'peregrina-principia-gate',
    setup: (game) => {
      afterBoard(game);
    },
  },
  {
    id: 'gold',
    label: 'Act II: The Eastern Gold begins. Pudens in his office, the board open (ask him about the Eastern Gold)',
    at: 'castra-peregrina',
    hour: 8,
    place: 'peregrina-principia-gate',
    setup: (game) => {
      afterBoard(game);
    },
  },
  {
    id: 'oath',
    label: 'Side quest at the Ludus: sign on with Glaucus, draw the practice arms, the first bout',
    at: 'ludus-magnus',
    hour: 10,
    setup: (game) => {
      afterGlaucus(game);
      game.quests.start(LUD01);
    },
  },
  {
    id: 'brawl',
    label: 'Side quest, evening at the Meta Sudans: the fans’ brawl (fists only)',
    at: 'meta-sudans',
    hour: 19.5,
    place: 'meta-sudans:front',
    setup: (game) => {
      afterGlaucus(game);
      game.quests.start(LUD01);
      game.quests.setStage(LUD01, 'done');
      game.quests.start('misc-meta-sudans-rixa');
    },
  },
];

export function checkpoint(id: string | null | undefined): Checkpoint | null {
  return CHECKPOINTS.find((c) => c.id === id) ?? null;
}

/** Apply a checkpoint after the quick start (its autosaves settle first, like `?fight=`). */
export async function applyCheckpoint(game: Game, cp: Checkpoint) {
  const loc = cp.place ? game.locations?.get(cp.place) : null;
  if (loc && game.player) {
    // A step back from the spot itself, on walkable street.
    const nav = (game as Game & { population?: { nav?: { snap(x: number, z: number, r?: number): { x: number; z: number } } } }).population?.nav;
    const g = nav?.snap(loc.position.x, loc.position.z - 4, 6) ?? { x: loc.position.x, z: loc.position.z - 4 };
    game.player.teleport({ x: g.x, y: (game.heightmap?.heightAt(g.x, g.z) ?? loc.position.y ?? 0) + 0.3, z: g.z });
  }
  cp.setup(game);
  await game.rpg?.save.idle().catch(() => {});
}
