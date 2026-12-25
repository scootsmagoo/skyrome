/**
 * misc-insula-nutans "The Leaning Insula" (docs/CONTENT.md §3.3.3; GDD §11.1; v0.1 Should). Misc
 * quest, persuasion and investigation with a timed evacuation.
 *
 * Iulia Prima lives on the third floor of an insula on the Vicus Tuscus whose walls crack and whose
 * floors slope; the landlord's man, Callistus, props it with oak and tells everyone to sleep easy.
 *
 *   start     find proof the building is failing: three of the five signs (examine points)     → callistus
 *   callistus confront Callistus: he offers ten denarii to forget it                           → aedile | bribed (fail)
 *   aedile    report to the aediles' man, Dento, at the Rostra (Persuade, or Fabrica)         → evacuate
 *   evacuate  warn four households before the first watch; they go in for their things, the beam over the
 *             stair door slips, and the player holds it up while they come out (content/nutans-beam.ts) → done
 *   done      the back of the insula came down and nobody was under it
 *
 * The signs, each an "Examine" point in the insula: the bulging ground-floor wall behind the taberna
 * (a Fabrica 25 reading counts double), the bowed oak prop on the stair, the crack on the top floor
 * you can put a hand into, and a coin that rolls the length of Prima's floor (the comic fourth; the
 * bible's fifth is the Fabrica reading). At sunset (the first watch) the rear wall and the stair fall
 * (a scripted beat). Households: Prima's own, the cobbler on the ground floor, the old couple on the
 * stair and the Syrian family under the roof; with the aediles' order in hand (flag 'dento-order')
 * the tenants go without a check.
 */
import { beat, placeExamine, removeExamine } from '../../content/director';
import { attendBeam, beamBusy, beamStage, goIn, leaveBeam, stillIn } from '../../content/nutans-beam';
import { defineQuest, type QuestContext } from '../types';

export const QUEST_ID = 'misc-insula-nutans';

interface Sign {
  id: string;
  at: string;
  label: string;
  verb: string;
  weight: number;
  note: string;
}

const SIGNS: Sign[] = [
  { id: 'nutans-taberna', at: 'insula-nutans-taberna', label: 'The ground-floor wall', verb: 'Examine', weight: 1, note: 'The wall behind the shop comes out to meet you. Where the plaster has gone there are stones and mud, and a bit of somebody’s jar.' },
  { id: 'nutans-scalae', at: 'insula-nutans-scalae', label: 'The propped stair', verb: 'Examine', weight: 1, note: 'An oak prop under the stair, bent in the middle. Somebody has chalked a date on it, and crossed it out, and chalked another.' },
  { id: 'nutans-tectum', at: 'insula-nutans-tectum', label: 'The crack in the top floor', verb: 'Examine', weight: 1, note: 'A crack all the way up. There’s a swallow going in and out of it.' },
  { id: 'nutans-cenaculum', at: 'insula-nutans-cenaculum', label: 'Prima’s floor', verb: 'Examine', weight: 1, note: 'You put a coin down. It thinks about it, and then it goes off across the floor and under the far wall.' },
];

const FOUND = 'found';

function found(q: QuestContext): string[] {
  const v = q.vars[FOUND];
  return typeof v === 'string' && v ? v.split(',') : [];
}

function placeSigns(q: QuestContext) {
  const done = found(q);
  for (const s of SIGNS) if (!done.includes(s.id)) placeExamine(q.game, { id: s.id, at: s.at, verb: s.verb, label: s.label, height: 1.1 });
}

function clearSigns() {
  for (const s of SIGNS) removeExamine(s.id);
}

function noteSign(q: QuestContext, id: string) {
  const s = SIGNS.find((x) => x.id === id);
  if (!s || q.stage !== 'start' || found(q).includes(id)) return;
  q.vars[FOUND] = [...found(q), id].join(',');
  q.notify(s.note);
  let weight = s.weight;
  // A smith's eye (Fabrica 25) reads the wall for what it is, and counts double.
  if (id === 'nutans-taberna' && (q.game.player?.sheet?.skillLevel('fabrica') ?? 0) >= 25) {
    weight = 2;
    q.setFlag('nutans-fabrica', true);
    q.notify('No brick in it anywhere. You could tell that to the aediles.');
  }
  q.vars.evidence = (Number(q.vars.evidence) || 0) + weight;
  q.progress('evidence', weight);
}

function warnOnce(q: QuestContext, npcId: string) {
  const warned = typeof q.vars.warnedList === 'string' ? q.vars.warnedList.split(',').filter(Boolean) : [];
  if (warned.includes(npcId)) return;
  q.vars.warnedList = [...warned, npcId].join(',');
  q.progress('warn');
}

const TENANTS = ['npc-prima', 'npc-sutor-nutans', 'npc-senes-nutans', 'npc-syri-nutans'];

/** Whoever has been told is indoors, packing. */
function tenantsIn(q: QuestContext, now = false) {
  if (q.stage !== 'evacuate' || !beamStage(q.game)) return;
  const told = String(q.vars.warnedList ?? '').split(',');
  const left = stillIn(Number(q.vars.out ?? 0));
  for (const id of TENANTS) if (told.includes(id) && left.includes(id)) goIn(q.game, id, now);
}

/** All four told: the beam goes, and somebody has to stand under it. */
function theBeam(q: QuestContext) {
  if (q.stage !== 'evacuate' || !q.isObjectiveDone('warn')) return;
  attendBeam(q.game, Number(q.vars.out ?? 0), {
    slipped: () => q.reveal('hold'),
    taken: () => {},
    out: (n) => (q.vars.out = n),
    free: () => {
      q.completeObjective('hold');
      q.reveal('away');
    },
    fallen: () => {
      q.completeObjective('away');
      fall(q);
    },
  });
}

/** The first watch: the rear wall and stair fall. */
function collapse(q: QuestContext) {
  // (it waits for whoever is standing under it)
  if (q.stage !== 'evacuate' || beamBusy(q.game)) return;
  leaveBeam();
  fall(q);
}

function fall(q: QuestContext) {
  if (q.stage !== 'evacuate') return;
  q.setFlag('nutans-collapsed', true);
  beat(q.game, QUEST_ID, 'insula-collapses', { at: 'insula-nutans' });
  q.setStage(q.isObjectiveDone('warn') ? 'done' : 'collapsed');
}

export default defineQuest({
  id: QUEST_ID,
  title: 'The Leaning Insula',
  latin: 'Insula Nutans',
  category: 'misc',
  giver: 'npc-prima',
  summary: 'Iulia Prima’s wall goes out further every week. The man who takes the rent says it’s settling.',
  stages: {
    start: {
      journal: 'Iulia Prima lives on the third floor on the Vicus Tuscus, and the wall is leaving. She asked me to talk quietly. Callistus, who takes the rent, says that it’s settling. She wants three things to show him.',
      objectives: [{ id: 'evidence', text: 'Find three things wrong with the house', count: 3, target: { kind: 'location', id: 'insula-nutans' } }],
      onEnter: (q) => placeSigns(q),
      next: 'callistus',
    },
    callistus: {
      journal: 'I’ve got three things. Now for Callistus. He’ll be across the road; he doesn’t stand on this side.',
      objectives: [{ id: 'confront', text: 'Show Callistus', target: { kind: 'npc', id: 'npc-callistus' } }],
      onEnter: () => clearSigns(),
      next: 'aedile',
    },
    aedile: {
      journal: 'Callistus offered me ten denarii to go away. The aediles have a man called Dento in the Forum, by the Rostra. He’ll be having lunch.',
      objectives: [{ id: 'report', text: 'Tell Dento, the aediles’ man, by the Rostra', short: 'Tell Dento, by the Rostra', target: { kind: 'npc', id: 'npc-dento' } }],
      next: 'evacuate',
    },
    evacuate: {
      journal: 'I’ve got an order from Dento with cheese on it. Everybody out before dark: Prima and the children, the cobbler, Fabia and Gnaeus, and Abdes’s family from Antioch.',
      objectives: [
        { id: 'warn', text: 'Get the tenants out before nightfall', count: 4, target: { kind: 'location', id: 'insula-nutans' } },
        { id: 'hold', text: 'Get under the beam while they come down the stair', short: 'Hold the beam up', hidden: true, target: { kind: 'location', id: 'insula-nutans-scalae' } },
        { id: 'away', text: 'Let go, and get away from the wall', hidden: true },
      ],
      onEnter: (q) => {
        if (q.flag('dento-order')) q.notify('You’ve got Dento’s order. That should move most of them.');
      },
    },
    done: {
      journal: 'The back of the house came down, all of it, and there was nobody in it. I’ve never heard Prima shout before. Callistus says he isn’t Callistus.',
      onEnter: (q) => {
        q.setFlag('callistus-fled', true);
        q.giveReward({ denarii: 20, skillXp: ['rhetoric'] });
        q.game.standing?.addFame('dist-velabrum-boarium', 10);
      },
      end: 'complete',
    },
    collapsed: {
      journal: 'I was too slow. The back of the house came down at supper time, and they were still in it. They’re digging.',
      onEnter: (q) => q.game.standing?.addFame('dist-velabrum-boarium', -5),
      end: 'fail',
    },
    bribed: {
      journal: 'I took the ten denarii. The back of the house came down at supper time. They’re digging.',
      onEnter: (q) => {
        q.game.standing?.addFame('dist-velabrum-boarium', -15);
        q.game.devotion?.losePietas(10);
        q.setFlag('nutans-bribed', true);
        // The world side stages the collapse at the first watch (two tenants die, Prima curses the player by description).
        q.setFlag('nutans-collapse-pending', true);
        clearSigns();
      },
      end: 'fail',
    },
  },
  triggers: {
    'dialogue:node': (q, e) => {
      if (e.dialogueId === 'npc-prima' && e.nodeId === 'offerAccept') q.start();
    },
  },
  on: {
    'content:interact': (q, e) => {
      if (e.id.startsWith('nutans-')) noteSign(q, e.id);
    },
    'dialogue:node': (q, e) => {
      if (e.dialogueId === 'npc-callistus' && q.stage === 'callistus') {
        if (e.nodeId === 'confronted') q.completeObjective('confront');
        if (e.nodeId === 'bribed') q.setStage('bribed');
      }
      if (e.dialogueId === 'npc-dento' && e.nodeId === 'ordered' && q.stage === 'aedile') q.completeObjective('report');
      if (q.stage === 'evacuate') {
        if (e.dialogueId === 'npc-nutans-tenants' && e.nodeId === 'warned') warnOnce(q, e.npcId);
        if (e.dialogueId === 'npc-prima' && e.nodeId === 'p-evacuate') warnOnce(q, 'npc-prima');
      }
    },
    'dialogue:ended': (q) => {
      tenantsIn(q);
      theBeam(q);
    },
    'time:hour': (q) => {
      if ((q.game.time?.hour ?? 0) >= 19.1) collapse(q);
    },
    'save:loaded': (q) => {
      if (q.stage === 'start') placeSigns(q);
      leaveBeam();
      tenantsIn(q, true);
      theBeam(q);
    },
  },
});
