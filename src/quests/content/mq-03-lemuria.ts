/**
 * mq-03-lemuria "Beans for the Dead" (docs/STORY.md chapter 3; GDD §10.3 #3; CONTENT.md §3.1.3).
 * Main quest, the night of 11 May (the Lemuria): Festus' family, the midnight rite, his twin.
 *
 *   start     go to the Marii's house in the Velabrum                                   → family
 *   family    tell Helpis, Festus' mother; she asks you to stay for the rite            → rite
 *   rite      wait for midnight at the house; the rite plays; a figure in Festus' cloak → clues
 *   clues     two of three: the beans gathered up, the missing cloak, ink on the doorpost → gemellus
 *   gemellus  find Gemellus in Tryphon's back room on the Vicus Tuscus; get the key       → warn
 *   warn      the message read: warn Gratus at the strongrooms                            → done
 *   done      "Tomorrow, the Column." (Act I continues with mq-04, not yet built)
 *
 * The rite is Ovid's (Fasti 5.429–44): barefoot, hands washed, nine handfuls of black beans thrown
 * behind without looking, bronze clashed, "Manes exite paterni!" (said in English; at the end he
 * leaves the words of the rite and just shouts at whoever is there). The ghost has a natural
 * explanation (Gemellus in his brother's cloak), and one detail is left unexplained in the journal
 * (GDD §2.4). Hooks: npc-helpis 'stay' / 'tryphon', npc-gemellus 'keyEnd' (and the item
 * 'quest-clavis-cifrae'), npc-gratus 'warnEnd', 'content:interact' for the three clues.
 */
import type { Game } from '../../core/Game';
import { hint, holdPose, isLemuriaMidnight, placeExamine, release, removeExamine, runner, say } from '../../content/director';
import { giveItem, hasItem } from '../../content/questkit';
import { defineQuest, type QuestContext } from '../types';

export const QUEST_ID = 'mq-03-lemuria';

const CLUES = [
  { id: 'clue-beans', at: 'insula-mariorum', verb: 'Look at', label: 'The doorstep', height: 0.4, offset: { x: 1.2, z: 0.6 } },
  { id: 'clue-cloak', at: 'insula-mariorum', verb: 'Look at', label: 'An empty peg by the door', height: 1.5, offset: { x: -1.4, z: 0.4 } },
  { id: 'clue-ink', at: 'insula-mariorum', verb: 'Look at', label: 'The doorpost', height: 1.4, offset: { x: 0.4, z: -1.1 } },
] as const;

const CLUE_TEXT: Record<string, string> = {
  'clue-beans': 'The beans Fuscus threw are gone from the step. Somebody has picked them up, every one.',
  'clue-cloak': 'An empty peg. Festus’s old brown cloak used to hang here. Gemellus went out in it on the Ides of April.',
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

/** The rite: Fuscus at his door, the beans, the bronze, and a figure at the end of the street. */
function playRite(q: QuestContext) {
  if (q.vars.riteStarted) return;
  q.vars.riteStarted = true;
  const nth = (rites.get(q.game) ?? 0) + 1;
  rites.set(q.game, nth);
  const on = () => q.stage === 'rite' && rites.get(q.game) === nth;
  holdPose(q.game, 'npc-marius-fuscus', 'pray');
  holdPose(q.game, 'npc-helpis', 'stand');
  const lines: [number, string, string][] = [
    [0, '', 'Fuscus comes to the door with his shoes off and washes his hands.'],
    [6, 'Fuscus', 'These I throw. With these beans I buy back me and mine.'],
    [12, '', 'He throws them behind him and doesn’t look round.'],
    [21, 'Fuscus', 'These I throw. With these beans I buy back… me and mine.'],
    [27, '', 'He beats on a bronze pot with a ladle.'],
    [31, 'Fuscus', 'Ghosts of my fathers, go out.'],
    [35.5, 'Fuscus', 'Go on. Go on, get out!'],
  ];
  const run = (fn: () => void, s: number) => (typeof setTimeout === 'function' ? setTimeout(fn, s * 1000) : fn());
  for (const [t, who, text] of lines) run(() => on() && say(q.game, who, text, 5), t);
  // At the ninth throw: a figure in Festus' brown cloak at the end of the street, gone at once.
  run(() => {
    if (!on()) return;
    runner(q.game, 'grassator', 'insula-mariorum', 'taberna-tryphonis', { id: 'mq03-figure', npc: 'npc-gemellus', name: 'A figure in a brown cloak' }, { x: 9, z: 3 }, 8);
    q.notify('There is a man in a brown cloak at the end of the street. He sees you looking, and runs.');
  }, 18);
  run(() => {
    if (!on()) return;
    release(q.game, 'npc-marius-fuscus');
    release(q.game, 'npc-helpis');
    q.completeObjective('wait');
  }, 40);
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
  summary: 'Festus’s tablet is in a code that only his twin can read, and the twin is missing. Their parents sell lamps in the Velabrum. Somebody has to tell them.',
  stages: {
    start: {
      journal: 'Gratus couldn’t read the tablet. Festus wrote it in a code he had with his twin, Gemellus, and nobody has seen Gemellus since the Ides of April. I still had to tell their mother. The Marii have the lamp shop in the Velabrum, behind the Vicus Tuscus.',
      objectives: [{ id: 'go', text: 'Go to the house of the Marii in the Velabrum', target: { kind: 'location', id: 'insula-mariorum' } }],
      onEnter: (q) => {
        if (q.game.locations?.isInside?.('insula-mariorum')) q.completeObjective('go');
      },
      next: 'family',
    },
    family: {
      journal: 'They were still up. His mother, Helpis, was doing the floor.',
      objectives: [{ id: 'tell', text: 'Tell Festus’s mother', target: { kind: 'npc', id: 'npc-helpis' } }],
      next: 'rite',
    },
    rite: {
      journal: 'Helpis knows. At midnight her husband, Fuscus, clears the dead out of the house, as people do on this night. She asked me to stop for it. After that she will think about where Gemellus could be. Fuscus was out the back.',
      objectives: [{ id: 'wait', text: 'Stay at the house for the midnight rite (press T to wait)', target: { kind: 'location', id: 'insula-mariorum' } }],
      onEnter: (q) => {
        q.vars.riteStarted = false;
        if (isLemuriaMidnight(q.game)) tryRite(q);
        else hint(q.game, 'Press T to wait until midnight. Stay at the house.');
      },
      next: 'clues',
    },
    clues: {
      journal: 'Fuscus threw his beans and beat his pot and told the dead to get out. While he was shouting there was a man in a brown cloak at the end of the street, watching the house. When he saw me he ran.',
      objectives: [{ id: 'clues', text: 'Find out who that was: ask Helpis, look round the door', count: 2, target: { kind: 'location', id: 'insula-mariorum' } }],
      onEnter: (q) => placeClues(q),
      next: 'gemellus',
    },
    gemellus: {
      journal: 'It was Gemellus, in his brother’s old cloak. He copies books for Tryphon, by the statue of Vertumnus at the Forum end of the Vicus Tuscus, and there is a back room to the shop.',
      objectives: [{ id: 'key', text: 'Find Gemellus in Tryphon’s bookshop on the Vicus Tuscus', target: { kind: 'npc', id: 'npc-gemellus' } }],
      onEnter: (q) => {
        clearClues();
        if (hasItem(q, 'quest-clavis-cifrae')) q.completeObjective('key');
      },
      next: 'warn',
    },
    warn: {
      journal: 'Gemellus gave me the key: every letter is moved four places along. It was a game they had as boys. Festus’s message was three lines. IN DEDICATIONE ARCVS IN LOCO ALTO. EX ORIENTE PECVNIA PER HORREA PIPERATARIA. MONE GRATVM. “At the dedication, a bow in the high place. Money from the East, through the Pepper Warehouses. Warn Gratus.” The dedication was tomorrow.',
      objectives: [{ id: 'warn', text: 'Warn Gratus at the strongrooms of Castor', target: { kind: 'npc', id: 'npc-gratus' } }],
      onEnter: (q) => {
        if (!hasItem(q, 'quest-nuntius-festi')) giveItem(q, 'quest-nuntius-festi');
      },
      next: 'done',
    },
    done: {
      journal: 'Gratus thinks the high place is the Column. Caesar dedicates it in the morning and will be standing at the foot of it. I am to be in the Forum of Trajan at first light. There is one other thing. The beans were gone from the step afterwards, every one. Gemellus says he never came nearer than the end of the street, and I believe him. I did not ask Fuscus.',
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
    'dialogue:node': (q, e) => {
      if (e.dialogueId === 'npc-helpis' && e.nodeId === 'stay') q.completeObjective('tell');
      if (e.dialogueId === 'npc-helpis' && e.nodeId === 'tryphon' && q.stage === 'clues' && !q.vars.tryphon) {
        q.vars.tryphon = true;
        q.progress('clues');
      }
      if (e.dialogueId === 'npc-gratus' && e.nodeId === 'warnEnd') q.completeObjective('warn');
    },
    'content:interact': (q, e) => {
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
      if (q.stage === 'clues') placeClues(q);
      // The rite is played by timers, which are not saved (and the wait for midnight autosaves right as it
      // starts): play it again from the top, or the quest stays here for good.
      if (q.stage === 'rite') {
        rites.set(q.game, (rites.get(q.game) ?? 0) + 1);
        q.vars.riteStarted = false;
        tryRite(q);
      }
    },
  },
  rewards: { denarii: 40, skillXp: ['rhetoric'] },
});
