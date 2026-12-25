/**
 * misc-servus-aesculapii "Free by the God's Hand" (docs/design/world-life.md §4.8 Q6; GDD §14.11).
 * Claudius ruled that a slave abandoned in the temple of Aesculapius on the Tiber Island because he
 * was sick was free if he recovered, and that a master who killed such a slave answered for murder
 * (Suetonius, Claudius 25.2 [A]). The case is invented [G]; the player helps a man win his freedom.
 *
 * Daos, an old Syrian cook, was left on the island when he fell sick. He lived. Now his master's
 * steward wants him back, and will be on the Pons Fabricius at the third hour to collect him.
 *
 *   start    (a notice read first) find Daos on the Tiber Island                           → proofs
 *   proofs   gather two of three proofs: the temple attendant's memory of him being brought in,
 *            a fellow patient who saw the master's men leave him, the carter who brought him → bridge
 *   bridge   at the third hour face the steward: persuade him (Rhetoric 55, -15 for each proof),
 *            bribe him (10 den.), or fight his two men with fists                           → report | fight
 *   fight    knock out or make yield his two men (fists; steel fails the quest)             → report
 *   report   tell Daos he is free: his Syrian amulet (amuletum-syrium), Pietas +5, Fama plebs +3
 *
 * Offered by: a talk rumour and a notice on board-ceres (src/life/data/rumours/quests-g.ts), and by Daos.
 * Never takes the tracker from a running main quest.
 */
import { between } from '../../content/hours';
import { fight, say, stage, unstage, walkTo } from '../../content/director';
import { addFoe, beatFoe, isPlayer, noFightOn } from '../../content/questkit';
import { atReal } from '../../content/places';
import type { LocationDef } from '../../npc/types';
import type { ItemDef } from '../../rpg/types';
import { walkable } from '../play';
import { defineQuest, type QuestContext } from '../types';

export const QUEST_ID = 'misc-servus-aesculapii';
export const AMULET = 'amuletum-syrium';
export const DAOS = 'npc-daos';
export const STEWARD = 'npc-stichus-actor';
export const MEN = ['npc-daos-man-a', 'npc-daos-man-b'] as const;
const WITNESSES = ['attendant', 'patient', 'carter'] as const;
type Witness = (typeof WITNESSES)[number];

// ------------------------------------------------------------------ places and items

export const locations: LocationDef[] = [
  // The island (the builder's spots of the temple of Aesculapius, world-space, read from the built landmark):
  // Daos in the yard by the well (two metres clear of its wall: he has stood on the far side of it), the attendant between the altar and the porch, the patients in the sleeping porch.
  { id: 'island-daos', name: 'Daos’s Bench on the Island', position: { x: -311, y: 6.6, z: 142.5 }, radius: 7, discoverable: false },
  { id: 'island-attendant', name: 'The Temple Attendant’s Post', position: { x: -325.5, y: 6.6, z: 135 }, radius: 6, discoverable: false },
  { id: 'island-patients', name: 'The Sleeping Porch', position: { x: -314.5, y: 6.6, z: 134.3 }, radius: 6, discoverable: false },
  // The Pons Fabricius (atlas pons-fabricius, a → b, 62 m): centred between the Campus bridgehead and the crown of the deck.
  { id: 'pons-fabricius', name: 'Fabrician Bridge', latin: 'Pons Fabricius', position: { x: -299.9, y: 6.5, z: 90.3 }, radius: 20, mapMarker: 'bridge' as const, discoverable: false },
  { id: 'fabricius-foot', name: 'The Foot of the Fabrician Bridge', position: { x: -281.8, y: 6.5, z: 73.3 }, radius: 12, discoverable: false },
  // The carter waits on the road to the bridgehead, on the Campus side (atlas street-pons-fabricius).
  { id: 'carter-bridgehead', name: 'The Carters’ Stand at the Bridge', position: atReal(-496, 112, 11), radius: 6, discoverable: false },
];

/**
 * Where Stichus and his men wait: in the middle of the road where the ramp comes down on the Campus side (they stood
 * beside the ramp, under its parapet, and the marker was up on the bridge). The marker, and the fight.
 */
const FOOT = 'fabricius-foot';
const BRIDGEHEAD = { x: -281.8, z: 73.3 };

export const items: ItemDef[] = [
  {
    id: AMULET, name: 'Daos’s Syrian Amulet', latin: 'amuletum Syrium', type: 'misc', slot: 'neck', weight: 0.05, value: 0, questItem: true, icon: '◎', equipFlags: ['amulet'],
    description: 'A flat black stone on a cord, with a god from Daos’s home cut on it. He had it on all through the fever. Worn, it turns aside a bad omen and a curse tablet.',
    tags: ['amulet'],
  },
];

// ------------------------------------------------------------------ helpers

const proofsOf = (q: QuestContext): string[] => {
  const v = q.vars.proofs;
  return typeof v === 'string' && v ? v.split(',') : [];
};

/** A witness agrees to speak; the second moves the quest on, a third eases the steward's persuasion. */
function addProof(q: QuestContext, who: Witness) {
  const have = proofsOf(q);
  if (have.includes(who)) return;
  have.push(who);
  q.vars.proofs = have.join(',');
  q.setFlag('daos-proofs', have.length);
  if (q.stage === 'proofs') q.progress('proofs');
  else if (have.length >= 3) q.completeObjective('more');
}

/**
 * Third hour to about the fifth: the steward is on the bridge. He is there half an hour early, because this is asked
 * when the clock strikes: whoever waited on the bridge until 07:15 stood there alone until 08:00.
 */
const bridgeHours = (q: QuestContext) => {
  const h = q.game.time?.hour ?? 12;
  return between(h, 'h3', 'h5') || between(h + 0.5, 'h3', 'h5');
};

function stageSteward(q: QuestContext) {
  const heading = -0.71; // up the ramp
  stage(q.game, STEWARD, { x: BRIDGEHEAD.x, z: BRIDGEHEAD.z }, heading, 'stand');
  MEN.forEach((id, i) => stage(q.game, id, { x: BRIDGEHEAD.x + (i ? 1.6 : -1.6), z: BRIDGEHEAD.z + 1.2 }, heading, 'stand'));
}

function clearSteward(q: QuestContext) {
  for (const id of [STEWARD, ...MEN]) unstage(q.game, id);
}

/** Steward and men are down to the quest: the player fists them, or is beaten. */
function startBrawl(q: QuestContext) {
  say(q.game, 'Stichus', 'Don’t break anything! I’d have to write it down!');
  const game = q.game as { combat?: { core?: { setHostile(a: string, b: string): void } } };
  game.combat?.core?.setHostile('daos-men', 'player');
  let spawned = 0;
  // (whoever sat down the last time has had enough)
  const down = String(q.vars['foes:down'] ?? '').split(',');
  MEN.forEach((id, i) => {
    if (down.includes(id)) return;
    const f = fight(q.game, id, 'collegium-bruiser', FOOT, { brawl: true, team: 'daos-men', tags: [QUEST_ID], quest: QUEST_ID }, { x: i ? 2 : -2, z: 3 });
    addFoe(q, 'foes', f);
    if (f) spawned++;
  });
  if (!spawned) {
    // No combat module in this build: two punches and they sit down hard.
    q.notify('The steward’s two men sit down in the road. They look relieved.');
    q.progress('ko', 2);
  }
}

/** Stichus gets out of the way of it, to one side (his men can't get at the player with him in between). */
function standAside(q: QuestContext) {
  const me = q.game.player?.position;
  if (!me) return;
  const d = Math.hypot(BRIDGEHEAD.x - me.x, BRIDGEHEAD.z - me.z) || 1;
  const side = { x: -(BRIDGEHEAD.z - me.z) / d, z: (BRIDGEHEAD.x - me.x) / d };
  // the side the men don't stand on is as good as the other: whichever has ground nearest to where he would go
  const spots = [6, -6].map((k) => {
    const want = { x: BRIDGEHEAD.x + side.x * k, z: BRIDGEHEAD.z + side.z * k };
    const at = walkable(q.game, want);
    return { at, off: Math.hypot(at.x - want.x, at.z - want.z) };
  });
  const to = spots[spots[0].off <= spots[1].off ? 0 : 1].at;
  walkTo(q.game, STEWARD, { x: to.x, y: me.y, z: to.z }, 2.4);
}

/** Beaten, or gone off in the middle of it: they will be there another day. */
function leftInTheRoad(q: QuestContext, beaten = true) {
  if (beaten) q.notify('They left you lying in the road. Stichus will be back at the third hour.');
  q.setStage('bridge');
}

export default defineQuest({
  id: QUEST_ID,
  title: 'Free by the God’s Hand',
  latin: 'Servus Aesculapii',
  category: 'misc',
  giver: DAOS,
  summary: 'A cook was left on the Tiber Island to die, and he got better. Now they want him back.',
  stages: {
    start: {
      journal: 'There’s a notice at the Temple of Ceres. A cook was left at the temple on the Tiber Island to die, and he got better, and by law that makes him free. He’s asking for people who saw him arrive.',
      objectives: [{ id: 'daos', text: 'Find Daos on the Tiber Island, by the temple of Aesculapius', target: { kind: 'npc', id: DAOS } }],
      next: 'proofs',
    },
    proofs: {
      journal: 'Daos cooked for one house for forty years. When he caught a fever they left him here on the doorstep. Now Stichus, the steward, is coming to the bridge at the third hour to fetch him home. If two people say they saw him left, he’s free. Philo at the temple, Cleon in the porch and Bato the carter all saw it.',
      objectives: [
        { id: 'proofs', text: 'Find two people who saw Daos left: Philo at the temple, Cleon in the porch, Bato at the bridge', short: 'Find two who saw Daos left', count: 2, target: { kind: 'location', id: 'island-attendant' } },
      ],
      next: 'bridge',
    },
    bridge: {
      journal: 'I’ve got two who’ll say what they saw. Stichus will be at the Fabrician Bridge at the third hour with two men.',
      objectives: [
        { id: 'face', text: 'Face the steward at the Fabrician Bridge at the third hour (about 07:15 to 09:30)', short: 'Face the steward at the Fabrician Bridge', target: { kind: 'location', id: FOOT } },
        { id: 'more', text: 'Three would be better than two', short: 'Find a third', optional: true, target: { kind: 'location', id: 'island-patients' } },
      ],
      onEnter: (q) => {
        if (proofsOf(q).length >= 3) q.completeObjective('more');
        if (bridgeHours(q)) stageSteward(q);
      },
    },
    fight: {
      journal: 'Stichus says the cook’s on his list. So it’s his two men, with fists. Neither of them looks very keen.',
      objectives: [{ id: 'ko', text: 'Knock out or make yield the steward’s two men (fists)', count: 2, target: { kind: 'location', id: FOOT } }],
      onEnter: (q) => startBrawl(q),
      next: 'report',
    },
    report: {
      journal: 'Stichus has gone home without the cook. Somebody should tell the cook.',
      objectives: [{ id: 'free', text: 'Tell Daos he is free', target: { kind: 'npc', id: DAOS } }],
      onEnter: (q) => {
        clearSteward(q);
      },
    },
    done: {
      journal: 'Daos is free. He gave me the stone he’d worn all through the fever and went straight into the temple kitchen to take a lid off something.',
      onEnter: (q) => {
        q.game.devotion?.gainPietas(5);
        q.giveReward({ items: [{ id: AMULET }], reputation: [{ faction: 'plebs', amount: 3 }], skills: [{ id: 'rhetoric', amount: 10 }] });
      },
      end: 'complete',
    },
    fail: {
      journal: 'It went wrong on the bridge. A man’s dead over it, and Daos has to go home with them.',
      onEnter: (q) => clearSteward(q),
      end: 'fail',
    },
  },
  triggers: {
    'dialogue:node': (q, e) => {
      if (e.dialogueId === 'dlg-daos' && e.nodeId === 'dAccept') q.start('proofs');
    },
  },
  on: {
    'dialogue:node': (q, e) => {
      if (e.dialogueId === 'dlg-daos') {
        if (e.nodeId === 'dAccept' && q.stage === 'start') q.completeObjective('daos');
        if (e.nodeId === 'dFree' && q.stage === 'report') {
          q.completeObjective('free');
          q.setStage('done');
        }
      }
      if (e.dialogueId === 'dlg-daos-witnesses') {
        if (e.nodeId === 'aProof') addProof(q, 'attendant');
        if (e.nodeId === 'pProof') addProof(q, 'patient');
        if (e.nodeId === 'cProof') addProof(q, 'carter');
      }
      if (e.dialogueId === 'dlg-daos-steward' && q.stage === 'bridge') {
        const way: Record<string, [string, string]> = { sPersuaded: ['persuaded', 'report'], sBribed: ['bribed', 'report'], sFight: ['fought', 'fight'] };
        const w = way[e.nodeId];
        if (w) {
          q.setFlag('daos-method', w[0]);
          // (not for a fight: beaten, the player has him to face again, and needs the marker)
          if (w[1] !== 'fight') q.completeObjective('face');
          q.setStage(w[1]);
        }
      }
    },
    'dialogue:ended': (q, e) => {
      if (e.dialogueId === 'dlg-daos-steward' && q.stage === 'fight') standAside(q);
    },
    'location:entered': (q, e) => {
      if ((e.locationId === 'pons-fabricius' || e.locationId === FOOT) && q.stage === 'bridge' && bridgeHours(q)) stageSteward(q);
    },
    // He keeps the hour wherever the player is: the people placer brings him to the bridge when they come near.
    'time:hour': (q) => {
      // Walked away from it: they are on the bridge again another morning.
      if (q.stage === 'fight' && noFightOn(q)) return leftInTheRoad(q, false);
      if (q.stage !== 'bridge') return;
      if (bridgeHours(q)) stageSteward(q);
      else clearSteward(q);
    },
    'actor:killed': (q, e) => {
      if (isPlayer(e.victimId)) {
        // Beaten senseless on the bridge: they leave you in the road; come back another day.
        if (q.stage === 'fight') leftInTheRoad(q);
        return;
      }
      if ([DAOS, STEWARD].includes(e.victimId) && ['bridge', 'fight', 'report'].includes(q.stage)) return q.setStage('fail');
      if (q.stage !== 'fight') return;
      if (beatFoe(q, 'foes', e.victimId, MEN)) {
        // Fists always knock out; a death here means steel was drawn.
        if (e.tags?.includes('dead')) return q.setStage('fail');
        q.progress('ko');
      }
    },
    'actor:yielded': (q, e) => {
      if (q.stage !== 'fight') return;
      if (isPlayer(e.actorId)) {
        const inv = q.game.player?.inventory;
        if (inv) inv.spendDenarii(Math.round(inv.denarii * 0.1 * 16) / 16);
        return leftInTheRoad(q);
      }
      if (beatFoe(q, 'foes', e.actorId, MEN)) q.progress('ko');
    },
    'crime:committed': (q, e) => {
      if (q.stage === 'fight' && (e.crime === 'homicidium' || e.crime === 'caedes-supplicis')) q.setStage('fail');
    },
    'save:loaded': (q) => {
      // Nobody's fists are in a save: it is asked again on the bridge.
      if (q.stage === 'fight') leftInTheRoad(q, false);
      if (q.stage === 'bridge' && bridgeHours(q)) stageSteward(q);
    },
  },
});
