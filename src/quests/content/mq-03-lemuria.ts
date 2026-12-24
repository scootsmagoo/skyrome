/**
 * mq-03-lemuria "Beans for the Dead" (docs/STORY.md chapter 3; GDD §10.3 #3; CONTENT.md §3.1.3).
 * Main quest, the night of 11 May (the Lemuria): Festus' family, the midnight rite, his twin.
 *
 *   start     go to the Marii's house in the Velabrum                                   → family
 *   family    tell Helpis, Festus' mother; she asks you to stay for the rite            → rite
 *   rite      wait for midnight at the house; bang the pot for them; a figure in Festus' cloak runs, and
 *             the player goes after him with the pot (src/content/twin-chase.ts)          → clues
 *   clues     two of three: the beans gathered up, the missing cloak, ink on the doorpost → gemellus
 *             (caught, or seen going in at Tryphon's: nothing left to find out)
 *   gemellus  find Gemellus in Tryphon's back room on the Vicus Tuscus; get the key       → warn
 *   warn      the message read: warn Gratus at the strongrooms                            → done
 *   done      Gratus thinks it is the Column (Act I continues with mq-04)
 *
 * The rite is Ovid's (Fasti 5.429–44): barefoot, hands washed, nine handfuls of black beans thrown
 * behind without looking, and bronze clashed (that is the player's part, and the neighbours object).
 * At the end he leaves the words of the rite and just shouts at whoever is there. The ghost has a natural
 * explanation (Gemellus in his brother's cloak), and one detail is left unexplained in the journal
 * (GDD §2.4). Hooks: npc-helpis 'stay' / 'tryphon', npc-gemellus 'keyEnd' (and the item
 * 'quest-clavis-cifrae'), npc-gratus 'warnEnd', 'content:interact' for the pot and the three clues. Flag set: pot-banged.
 */
import * as THREE from 'three';
import type { Game } from '../../core/Game';
import { hint, holdPose, isLemuriaMidnight, placeExamine, release, removeExamine, runner, say } from '../../content/director';
import { giveItem, hasItem } from '../../content/questkit';
import { bangAtTwin, dropPot, holdPot, startTwin, stopTwin, twinDistance, twinGoesIn, twinRunning, type ChaseEnd } from '../../content/twin-chase';
import { defineQuest, type QuestContext } from '../types';

export const QUEST_ID = 'mq-03-lemuria';

const CLUES = [
  { id: 'clue-beans', at: 'insula-mariorum', verb: 'Look at', label: 'The doorstep', height: 0.4, offset: { x: 1.2, z: 0.6 } },
  { id: 'clue-cloak', at: 'insula-mariorum', verb: 'Look at', label: 'An empty peg by the door', height: 1.5, offset: { x: -1.4, z: 0.4 } },
  { id: 'clue-ink', at: 'insula-mariorum', verb: 'Look at', label: 'The doorpost', height: 1.4, offset: { x: 0.4, z: -1.1 } },
] as const;

const CLUE_TEXT: Record<string, string> = {
  'clue-beans': 'The beans Fuscus threw are gone from the step. Somebody has picked them up, every one.',
  'clue-cloak': 'Two pegs by the door, with a name scratched over each. Nothing hangs on the one marked Festus.',
  'clue-ink': 'Ink on the doorpost at shoulder height, years of it. Somebody with inky hands leans here to take his shoes off.',
};

function placeClues(q: QuestContext) {
  for (const c of CLUES) if (!q.vars[c.id]) placeExamine(q.game, c);
}

function clearClues() {
  for (const c of CLUES) removeExamine(c.id);
}

/** Counts the performances per game: the timers of one a load has overtaken do nothing. */
const rites = new WeakMap<Game, number>();

const run = (fn: () => void, s: number) => (typeof setTimeout === 'function' ? setTimeout(fn, s * 1000) : fn());

// ------------------------------------------------------------------ the pot

/** How soon the pot can be banged again (s): long enough for the street to answer. */
const POT_REST = 2.2;
/** The bang that brings him to the corner. */
const POT_ENOUGH = 3;
const pots = new WeakMap<Game, () => void>();
const eye = new THREE.Vector3();

function takePot(g: Game) {
  dropPot();
  pots.get(g)?.();
  pots.delete(g);
}

/**
 * The pot is in the player's hands: a prompt that stays in front of them wherever they look. Each
 * bang is 'content:interact' { id: 'mq03-pot' }.
 */
function givePot(g: Game) {
  takePot(g);
  const inter = g.interactions;
  if (!inter?.add) return;
  holdPot(g);
  let resting = false;
  const off = inter.add({
    id: 'content:mq03-pot',
    reach: 3,
    position: () => {
      const p = g.player?.position;
      const dir = g.camera ? g.camera.getWorldDirection(new THREE.Vector3()) : new THREE.Vector3(0, 0, -1);
      return p ? eye.set(p.x, p.y + 1.5, p.z).addScaledVector(dir, 0.9) : eye;
    },
    verb: () => 'Bang',
    label: () => 'The pot',
    // (within reach of him, the hand is for the cloak)
    enabled: () => !resting && twinDistance(g) > 3.4,
    interact: (gg: Game) => {
      if (resting) return;
      resting = true;
      run(() => (resting = false), POT_REST);
      gg.audio?.play?.('block.metal', { rate: 0.55, volume: 0.9 });
      gg.events.emit('content:interact', { id: 'mq03-pot' });
    },
  });
  pots.set(g, off as () => void);
}

/** What the street says to each bang: everybody is up, and everybody's ghosts have to go somewhere. */
const STREET: [string, string][] = [
  ['Voice across the road', 'Not over here! I’ve only just got rid of mine!'],
  ['Helpis', 'It’s only the once a year!'],
];

function bang(q: QuestContext) {
  if (q.stage === 'rite' && twinRunning(q.game)) return void bangAtTwin(q.game);
  if (q.stage !== 'rite' || !q.vars.riteStarted || q.vars.figure) return;
  const n = Number(q.vars.bangs ?? 0) + 1;
  q.vars.bangs = n;
  q.setFlag('pot-banged', true);
  const line = STREET[n - 1];
  if (line) say(q.game, line[0], line[1], 4);
  if (n >= POT_ENOUGH) figure(q);
}

/**
 * A figure in Festus' brown cloak at the end of the street. He sees the player looking, and runs; the
 * player is standing there with the pot in their hands. Without a street he is simply gone.
 */
function figure(q: QuestContext) {
  if (q.vars.figure || q.stage !== 'rite') return;
  q.vars.figure = true;
  const nth = rites.get(q.game);
  const on = () => q.stage === 'rite' && rites.get(q.game) === nth;
  say(q.game, 'Fuscus', 'Go on. Go on, get out!', 5);
  const home = () => {
    release(q.game, 'npc-marius-fuscus');
    release(q.game, 'npc-helpis');
  };
  if (startTwin(q.game, (how) => on() && ranOff(q, how))) {
    q.notify('There is a man in a brown cloak at the end of the street. He sees you looking, and runs.');
    q.reveal('chase');
    q.completeObjective('wait');
    run(() => on() && home(), 8);
    return;
  }
  takePot(q.game);
  runner(q.game, 'grassator', 'insula-mariorum', 'taberna-tryphonis', { id: 'mq03-figure', npc: 'npc-gemellus', name: 'A figure in a brown cloak' }, { x: 9, z: 3 }, 8);
  q.notify('There is a man in a brown cloak at the end of the street. He sees you looking, and runs.');
  run(() => {
    if (!on()) return;
    home();
    q.completeObjective('wait');
    q.completeObjective('chase');
  }, 8);
}

/** The end of the chase, one way or another. */
function ranOff(q: QuestContext, how: ChaseEnd) {
  const g = q.game;
  q.vars.chase = how;
  if (how === 'caught' && g.dialogue?.start('npc-gemellus', { dialogueId: 'mq03-caught' })) return;
  chaseOver(q);
}

function chaseOver(q: QuestContext) {
  const how = q.vars.chase;
  twinGoesIn(q.game);
  if (how === 'door') q.notify('He has gone in at the bookshop by the statue, round the back.');
  else if (how === 'away') q.notify('He’s gone. Half the Velabrum is at its windows, looking at you and the pot.');
  q.completeObjective('chase');
  // Caught, or seen to his door: there is nothing left to find out at the house.
  if (how !== 'away' && q.stage === 'clues') q.progress('clues', 2);
}

/**
 * The rite: Fuscus at his door, the beans, and the pot, which is the player's job. Three bangs (or,
 * if the player only watches, Helpis at 30 s) bring the figure to the end of the street.
 */
function playRite(q: QuestContext) {
  if (q.vars.riteStarted) return;
  q.vars.riteStarted = true;
  q.vars.bangs = 0;
  q.vars.figure = false;
  const nth = (rites.get(q.game) ?? 0) + 1;
  rites.set(q.game, nth);
  const on = () => q.stage === 'rite' && rites.get(q.game) === nth && !q.vars.figure;
  holdPose(q.game, 'npc-marius-fuscus', 'pray');
  holdPose(q.game, 'npc-helpis', 'stand');
  const lines: [number, string, string][] = [
    [0, '', 'Fuscus comes to the door with his shoes off and washes his hands.'],
    [5, 'Fuscus', 'These I throw. With these beans I buy back me and mine.'],
    [10, '', 'He throws a handful behind him and doesn’t look round.'],
    [14, 'Helpis', 'That’s one. He does nine.'],
  ];
  for (const [t, who, text] of lines) run(() => on() && say(q.game, who, text, 5), t);
  run(() => {
    if (!on()) return;
    say(q.game, 'Helpis', 'Here, you do the pot. Hit it properly, or they don’t go.', 5);
    givePot(q.game);
  }, 18);
  run(() => {
    if (!on() || Number(q.vars.bangs ?? 0) > 0) return;
    takePot(q.game);
    say(q.game, '', 'Helpis takes the pot back and does it herself.', 4);
  }, 29);
  run(() => on() && figure(q), 33);
}

function tryRite(q: QuestContext) {
  if (q.stage === 'rite' && isLemuriaMidnight(q.game) && q.game.locations?.isInside?.('insula-mariorum')) playRite(q);
}

export default defineQuest({
  id: QUEST_ID,
  title: 'Beans for the Dead',
  latin: 'Fabae Lemurum',
  category: 'main',
  giver: 'npc-gratus',
  summary: 'Festus’ tablet is in a code that only his twin can read, and the twin is missing. Their parents sell lamps in the Velabrum. Somebody has to tell them.',
  stages: {
    start: {
      journal: 'I have to go and tell Festus’ mother. The lamp shop is in the Velabrum, behind the Vicus Tuscus. Then I have to ask her where her other son is.',
      objectives: [{ id: 'go', text: 'Go to the house of the Marii in the Velabrum', target: { kind: 'location', id: 'insula-mariorum' } }],
      onEnter: (q) => {
        if (q.game.locations?.isInside?.('insula-mariorum')) q.completeObjective('go');
      },
      next: 'family',
    },
    family: {
      journal: 'They were still up. His mother, Helpis, was doing the floor.',
      objectives: [{ id: 'tell', text: 'Tell Festus’ mother', target: { kind: 'npc', id: 'npc-helpis' } }],
      next: 'rite',
    },
    rite: {
      journal: 'Helpis knows. At midnight her husband, Fuscus, clears the dead out of the house, as people do on this night. She asked me to stop for it. After that she will think about where Gemellus could be. Fuscus was out the back.',
      objectives: [{ id: 'wait', text: 'Stay at the house for the midnight rite (press T to wait)', target: { kind: 'location', id: 'insula-mariorum' } }, { id: 'chase', text: 'Go after the man in the brown cloak', hidden: true, target: { kind: 'npc', id: 'npc-gemellus' } }],
      onEnter: (q) => {
        q.vars.riteStarted = false;
        if (isLemuriaMidnight(q.game)) tryRite(q);
        else hint(q.game, 'Press T to wait until midnight. Stay at the house.');
      },
      next: 'clues',
    },
    clues: {
      journal: 'Fuscus threw his beans, and they gave me the pot to bang. The street didn’t care for it. While he was shouting there was a man in a brown cloak at the end of the street, watching the house. When he saw me he ran.',
      objectives: [{ id: 'clues', text: 'Find out who that was: ask Helpis, look round the door', count: 2, target: { kind: 'location', id: 'insula-mariorum' } }],
      onEnter: (q) => {
        takePot(q.game);
        placeClues(q);
      },
      next: 'gemellus',
    },
    gemellus: {
      journal: 'It was Gemellus, in his brother’s old cloak. He copies books for Tryphon, by the statue of Vertumnus at the Forum end of the Vicus Tuscus, and there is a back room to the shop.',
      objectives: [{ id: 'key', text: 'Find Gemellus in Tryphon’s bookshop on the Vicus Tuscus', short: 'Find Gemellus in Tryphon’s bookshop', target: { kind: 'npc', id: 'npc-gemellus' } }],
      onEnter: (q) => {
        clearClues();
        if (hasItem(q, 'quest-clavis-cifrae')) q.completeObjective('key');
      },
      next: 'warn',
    },
    warn: {
      journal: 'It was a game they had as boys: move every letter four along. Gemellus wrote the message out for me. “At the dedication, a bow in the high place. Money from the East, through the Pepper Warehouses. Warn Gratus.” The dedication is tomorrow. It doesn’t say which high place. Gemellus had been sent the same message two days ago, and he had told nobody.',
      objectives: [{ id: 'warn', text: 'Warn Gratus at the strongrooms of Castor', target: { kind: 'npc', id: 'npc-gratus' } }],
      onEnter: (q) => {
        if (!hasItem(q, 'quest-nuntius-festi')) giveItem(q, 'quest-nuntius-festi');
      },
      next: 'done',
    },
    done: {
      journal: 'The high place is the Column. Caesar dedicates it in the morning, standing at the foot of it. I am to be in the Forum of Trajan when it gets light. There is one other thing. The beans were gone from the step afterwards, every one, and Gemellus never came nearer than the corner. I haven’t asked Fuscus.',
      onEnter: (q) => {
        clearClues();
      },
      end: 'complete',
    },
  },
  triggers: {
    'quest:completed': (q, e) => {
      if (e.questId === 'mq-02-tabella') q.start();
    },
  },
  on: {
    'location:entered': (q, e) => {
      if (e.locationId !== 'insula-mariorum') return;
      if (q.stage === 'start') q.completeObjective('go');
      tryRite(q);
    },
    'time:hour': (q) => tryRite(q),
    'dialogue:ended': (q, e) => {
      if (e.npcId === 'npc-gemellus' && q.stage === 'rite' && q.vars.chase === 'caught') chaseOver(q);
    },
    'dialogue:node': (q, e) => {
      if (e.dialogueId === 'npc-helpis' && e.nodeId === 'stay') q.completeObjective('tell');
      if (e.dialogueId === 'npc-helpis' && e.nodeId === 'tryphon' && q.stage === 'clues' && !q.vars.tryphon) {
        q.vars.tryphon = true;
        q.progress('clues');
      }
      if (e.dialogueId === 'npc-gratus' && e.nodeId === 'warnEnd') q.vars.warned = true;
    },
    // When he has finished: the next chapter puts him in Trajan's Forum, in the middle of his last sentence.
    'dialogue:ended': (q, e) => {
      if (e.dialogueId === 'npc-gratus' && q.vars.warned) q.completeObjective('warn');
    },
    'content:interact': (q, e) => {
      if (e.id === 'mq03-pot') return bang(q);
      const c = CLUES.find((x) => x.id === e.id);
      if (!c || q.stage !== 'clues' || q.vars[c.id]) return;
      q.vars[c.id] = true;
      q.notify(CLUE_TEXT[c.id]);
      q.progress('clues');
    },
    'item:added': (q, e) => {
      if (e.itemId === 'quest-clavis-cifrae') q.completeObjective('key');
    },
    'save:loaded': (q) => {
      takePot(q.game);
      stopTwin();
      if (q.stage === 'clues') placeClues(q);
      // The rite is played by timers, which are not saved (and the wait for midnight autosaves right as it
      // starts): play it again from the top, or the quest stays here for good.
      if (q.stage === 'rite' && q.isObjectiveDone('wait')) {
        // Saved with the chase on: he has got away, and there are the clues.
        q.vars.chase = 'away';
        q.completeObjective('chase');
      } else if (q.stage === 'rite') {
        rites.set(q.game, (rites.get(q.game) ?? 0) + 1);
        q.vars.riteStarted = false;
        tryRite(q);
      }
    },
  },
  rewards: { denarii: 40, skillXp: ['rhetoric'] },
});
