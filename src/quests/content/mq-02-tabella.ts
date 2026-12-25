/**
 * mq-02-tabella "The Sealed Tablet" (docs/STORY.md chapter 2; GDD §10.3 #2, §17.2 steps 3 and 5).
 * Main quest: carry the dead courier's tablet to his centurion, find his killer, deliver at dusk.
 * It is the short form of mq-02-carcer (the arrest comes in a later version).
 *
 *   start    take the tablet to the strongrooms under the Temple of Castor (ask the keeper)  → gratus
 *   gratus   Gratus hears how Festus died                                                   → ludus
 *   ludus    whose stroke was it? Glaucus at the Ludus Magnus has it demonstrated on you     → mus
 *   mus      Dizas, the Mouse, has your bag: listen, pay, scare, reason, fight or help yourself → satchel
 *   satchel  take your bag out of his strongbox                                             → dusk
 *   dusk     bring Gratus the tablet after sunset (he keeps the bag: it is evidence)          → done
 *   done     Festus wrote in a code only his twin can read; the Lemuria night (mq-03)
 *
 * Festus had changed the player's bag for his own (mq-01): the player carries his, with his letter and
 * the jar; 'quest-sacculum-festi' (the id is older than the story) is the player's.
 *
 * Hooks (node ids and flags): npc-chrysippus 'fetch', npc-gratus 'gratusDay' / 'delivered',
 * npc-glaucus 'demo' (a practice bout: flag 'glaucus-demo') and 'named' (flag 'clue-mus'; Auctus 'mus'
 * and the street gossip set it too), npc-mus 'surrender' / 'dialogue:attack', the item
 * 'quest-sacculum-festi'. Within hearing of the Mouse, unseen, until the argument is over sets 'mus-overheard'.
 * The beam, his key, and the fourth man (dialogue 'mus-fourth' 'f4', flag 'mus-fourth') are staged by
 * src/content/burned-shop.ts.
 * Gratus keeps the strongrooms from the first hour through the night while the story needs him there.
 */
import { attendShop, goesOut, inHearing, leaveShop, lookingAtNoise, staged, standUp } from '../../content/burned-shop';
import { fight, hint, isDusk, placeExamine, removeExamine, say, spawnEnemy } from '../../content/director';
import { MUS_PROFILE, PULLUS_PROFILE } from '../../content/profiles';
import { addFoe, beatFoe, giveItem, hasItem } from '../../content/questkit';
import type { Game } from '../../core/Game';
import { Rng } from '../../core/Rng';
import { LUSIO_CURE } from '../../life/jobs/runtime';
import { rollLoot } from '../../rpg/loot';
import { fromSeat } from '../../world/city/data';
import { defineQuest, type QuestContext } from '../types';
import { lendKit, returnKit } from './job-ludus-lusio';

export const QUEST_ID = 'mq-02-tabella';
const MUS = ['npc-mus', 'npc-mus~foe'];
const KNIFEMEN = ['mq02-knife-a', 'mq02-knife-b'] as const;

const BODY = { id: 'festus-body', at: 'courier-ambush', verb: 'Search', label: 'Festus’s body', height: 0.5, offset: { x: -1.5 } };

function searchBody(q: QuestContext) {
  if (q.isObjectiveDone('search')) return;
  removeExamine(BODY.id);
  const loot = rollLoot('body.npc-festus', 1, q.game.rng?.fork('body') ?? new Rng('body'));
  const inv = q.game.player?.inventory;
  for (const it of loot.items) inv?.add(it.id, it.count, { source: 'quest' });
  if (loot.denarii) inv?.addDenarii(loot.denarii);
  q.completeObjective('search');
}

function musFate(q: QuestContext, fate: 'killed' | 'spared' | 'fled', speak = true) {
  if (q.flag('mus-fate')) return;
  q.setFlag('mus-fate', fate);
  // His strongbox key: thrown at you by a beaten man, or taken from a dead one's belt.
  const inv = q.game.player?.inventory;
  if (inv && !inv.count('clavis-cellae-muris')) {
    // Only said when the player chose to spare him in the fight (not when he was left behind).
    if (fate === 'spared' && speak) say(q.game, 'The Mouse', 'Stop! That’s the key, take the key! It’s the box in the corner.');
    if (fate !== 'fled') {
      inv.add('clavis-cellae-muris', 1, { source: 'quest' });
      if (fate === 'killed') q.notify('You take a key from the Mouse’s belt.');
    }
  }
  q.completeObjective('hideout');
}

/**
 * Is the fighter `id` still yielded? CombatCore.releaseYielded (he got up on his own, after the
 * player wandered off or stood over him for too long) emits no event, so the live status is asked
 * for. With no combat service to ask (tests, a bare world), the yield flag is trusted.
 */
function stillYielded(q: QuestContext, id: string): boolean {
  const core = (q.game as unknown as { combat?: { core?: { get(id: string): { status?: string } | undefined } } }).combat?.core;
  if (!core) return true;
  return core.get(id)?.status === 'yielded';
}

function hasSatchel(q: QuestContext): boolean {
  return !!q.game.player?.inventory?.count('quest-sacculum-festi');
}

// ------------------------------------------------------------------ timed lines

/** Which telling of a set of timed lines is the live one, per game: a load or a second visit overtakes the first. */
const tellings = new WeakMap<Game, Map<string, number>>();

/** Say `lines` ([seconds, speaker, text]) while `on()` holds; `then` runs after the last if it still does. */
function tell(q: QuestContext, key: string, lines: readonly (readonly [number, string, string])[], on: () => boolean, then?: () => void) {
  if (typeof setTimeout !== 'function') return;
  const all = tellings.get(q.game) ?? new Map<string, number>();
  tellings.set(q.game, all);
  const nth = (all.get(key) ?? 0) + 1;
  all.set(key, nth);
  const live = () => all.get(key) === nth && on();
  for (const [t, who, text] of lines) setTimeout(() => live() && say(q.game, who, text, 3.8), t * 1000);
  if (then) setTimeout(() => live() && then(), (lines[lines.length - 1][0] + 3) * 1000);
}

// ------------------------------------------------------------------ the demonstration (Glaucus, Pullus)

/** Pullus shows how Festus was killed, with a wooden sword, on the player. Nobody is hurt much. */
const DEMO = [
  [1.5, 'Glaucus', 'Lower, Pullus! He’s in a gateway, he isn’t on a horse!'],
  [7, 'Glaucus', 'Elbow!'],
  [13, 'Glaucus', 'Not you. You’re being murdered very well.'],
  [20, 'Glaucus', 'Elbow!'],
] as const;

function startDemo(q: QuestContext) {
  if (q.stage !== 'ludus' || q.vars.demo) return;
  lendKit(q);
  const id = fight(q.game, 'npc-pullus', 'murmillo', 'ludus-arena-center', { practice: true, quest: QUEST_ID, tags: [QUEST_ID, 'lusio', 'mq02-demo'], name: 'Pullus', profile: PULLUS_PROFILE }, { z: -4 });
  if (!id) {
    // No combat module in this build: it is over at once.
    returnKit(q);
    q.setFlag('glaucus-demo', 'lost');
    return;
  }
  q.vars.demo = 1;
  q.vars.demoFoe = id;
  tell(q, 'demo', DEMO, () => !!q.vars.demo);
}

/**
 * The player has had enough of it. A bout waits for the decision over a beaten man: without this Pullus kneels
 * in the yard for good, and the crowd's meter stays on the screen for the rest of the story.
 */
function callOff(q: QuestContext) {
  const core = q.game.combat?.core;
  const pullus = core?.get(String(q.vars.demoFoe ?? ''));
  if (!core || !pullus) return;
  if (pullus.status === 'yielded') return core.decideYielded(pullus, 'spare');
  if (!core.bout || core.bout.over || !core.bout.foes.has(pullus.id)) return;
  core.disengage(pullus);
  core.bout = null;
}

function endDemo(q: QuestContext, how: 'won' | 'lost' | 'left') {
  if (!q.vars.demo) return;
  q.vars.demo = 0;
  returnKit(q);
  // A bruise from a wooden sword is gone in an hour (the life module heals it, as after a lusio).
  if (how === 'lost') q.game.life?.store.set(LUSIO_CURE, (q.game.time?.totalHours ?? 0) + 1);
  if (how === 'left') return callOff(q);
  q.setFlag('glaucus-demo', how);
  if (q.stage === 'ludus') say(q.game, 'Glaucus', 'Stop there! Was that how he did it?', 4);
}

// ------------------------------------------------------------------ the burned shop

/** Three thieves and a shopping list. Stand still for half a minute and you know whose bag they think it is. */
const ARGUMENT = [
  [1.5, 'The Mouse', 'Say it again. What it said.'],
  [5, 'Voice under the floor', 'Nails, forty, long ones.'],
  [8.5, 'The Mouse', 'Men. That’s forty men.'],
  [12, 'Voice under the floor', 'What’s the blue thread, then?'],
  [15.5, 'The Mouse', '…They’ll be wearing it. So they know each other.'],
  [19.5, 'Another voice', 'What about the husband’s foot?'],
  [23, 'The Mouse', 'That’s a place. That’s at the foot of something.'],
  [27, 'Voice under the floor', 'And it said the money was in the sock.'],
  [30.5, 'The Mouse', 'Well? Was it?'],
  [33, 'Voice under the floor', 'It was in the sock.'],
  [36.5, 'Another voice', 'So can we have last week’s?'],
] as const;

/** Within hearing of him, with him still in his place (in a bare world: in the shop). */
const inShop = (q: QuestContext) => (staged(q.game) ? inHearing(q.game) && !lookingAtNoise() : !!q.game.locations?.isInside?.('taberna-collapsa'));

function overhear(q: QuestContext) {
  if (q.stage !== 'mus' || q.flag('mus-fate') || q.flag('mus-overheard') || q.vars.musfoes) return;
  if (staged(q.game)) {
    if (q.vars.arguing) return;
    q.vars.arguing = true;
  }
  hint(q.game, staged(q.game) ? 'He’s talking to somebody under the floor, and he hasn’t seen you. Stay behind him, and you can listen.' : 'They haven’t noticed you. You could stand here and listen.');
  tell(
    q,
    'argument',
    ARGUMENT,
    () => q.stage === 'mus' && !q.vars.musfoes && !q.game.dialogue?.active && inShop(q),
    () => q.setFlag('mus-overheard', true),
  );
}

/** The Mouse in his place, for as long as he has the bag (src/content/burned-shop.ts). */
function hideout(q: QuestContext) {
  delete q.vars.arguing;
  attendShop(q.game, {
    live: () => q.stage === 'mus' && !q.flag('mus-fate') && !q.vars.musfoes,
    hears: () => !q.vars.met && overhear(q),
    // Half an argument is no use to anybody: it starts again.
    misses: () => {
      if (!q.vars.arguing) return;
      delete q.vars.arguing;
      const all = tellings.get(q.game);
      all?.set('argument', (all.get('argument') ?? 0) + 1);
    },
    seen: () => {
      // A second look and he knows who it is, or who it isn't; and nobody takes his key and is a friend.
      const first = !q.vars.met && !q.vars.fourth && !hasItem(q, 'clavis-cellae-muris');
      if (first) q.vars.fourth = true;
      q.game.dialogue?.start('npc-mus', first ? { dialogueId: 'mus-fourth' } : undefined);
    },
    tookKey: () => {
      if (!hasItem(q, 'clavis-cellae-muris')) giveItem(q, 'clavis-cellae-muris');
      hint(q.game, 'His key. The box is in the corner, and he’ll be back when he’s finished with the beam.');
    },
  });
}

export default defineQuest({
  id: QUEST_ID,
  title: 'The Sealed Tablet',
  latin: 'Tabella Signata',
  category: 'main',
  giver: 'npc-festus',
  summary: 'I have a dead man’s tablet, and his bag. The man who killed him has mine.',
  stages: {
    start: {
      journal: 'I’ve looked in the bag, and it isn’t mine. It has a spare shirt in it, a letter and a jar of wine. Festus had changed them over. Mine had Rufa’s list and nine denarii of Rufa’s money, and the man in the hood has it. I’ve still got the tablet for Gratus, at the strongrooms under the Temple of Castor, in the Forum. That’s up the valley past the Circus, and along the Vicus Tuscus.',
      objectives: [
        { id: 'castor', text: 'Ask for Gratus at the strongrooms under the Temple of Castor, in the Forum', short: 'Ask for Gratus at the Temple of Castor', target: { kind: 'npc', id: 'npc-chrysippus' } },
        { id: 'search', text: 'Search Festus’s body', optional: true, target: { kind: 'location', id: 'courier-ambush' } },
      ],
      onEnter: (q) => {
        // His bag was on the player's shoulder all along.
        if (!q.flag('letter-given') && !hasItem(q, 'quest-epistula-festi')) giveItem(q, 'quest-epistula-festi');
        if (!q.flag('jar-given') && !hasItem(q, 'quest-lagoena-falerni')) giveItem(q, 'quest-lagoena-falerni');
        placeExamine(q.game, BODY);
        hint(q.game, 'Follow the gold marker to the Forum. J opens your journal, M the map.');
      },
      next: 'gratus',
    },
    gratus: {
      journal: 'The man at the desk isn’t allowed to say whether there is a Gratus. There is. He was standing behind him.',
      objectives: [{ id: 'talk', text: 'Tell Gratus about Festus', target: { kind: 'npc', id: 'npc-gratus' } }],
      onEnter: (q) => removeExamine(BODY.id),
      next: 'ludus',
    },
    ludus: {
      journal: 'Gratus won’t take the tablet while it’s light, because nobody knows where he is. The man who washes the steps knew. I’m to come back after sunset. He wants a name for the man with the bent knife, and I want my bag. Coming in low like that is how gladiators do it, he says, and Glaucus at the Ludus Magnus will know whose it is. That’s on the other side of the Amphitheatre.',
      objectives: [{ id: 'ask', text: 'Ask Glaucus, at the Ludus Magnus, whose stroke it was', target: { kind: 'npc', id: 'npc-glaucus' } }],
      onEnter: (q) => {
        if (q.flag('clue-mus')) q.completeObjective('ask');
      },
      next: 'mus',
    },
    mus: {
      journal: 'His name is Dizas, and he calls himself the Mouse. Glaucus knew him by his elbow. He was put out of the school for stealing a cloak from the sick-room with a man still under it. He’s in the burned shop off the Vicus Tuscus. So is my bag, I hope.',
      objectives: [{ id: 'hideout', text: 'Get your bag back from the Mouse, in the burned shop off the Vicus Tuscus', target: { kind: 'npc', id: 'npc-mus' } }],
      onEnter: (q) => {
        if (q.flag('mus-fate')) return q.completeObjective('hideout');
        hideout(q);
      },
      next: 'satchel',
    },
    satchel: {
      journal: 'My bag is in the Mouse’s strongbox, in the corner of the burned shop.',
      objectives: [{ id: 'satchel', text: 'Get your bag out of the Mouse’s strongbox', target: { kind: 'location', id: 'taberna-collapsa' } }],
      onEnter: (q) => {
        if (!q.flag('mus-fourth')) leaveShop();
        if (hasSatchel(q)) q.completeObjective('satchel');
        else hint(q.game, 'The Mouse’s key opens his strongbox, in the corner of the burned shop.');
      },
      next: 'dusk',
    },
    dusk: {
      journal: 'I’ve got my bag. The list has gone, and so has Rufa’s money. There’s one sock, and it’s still warm. There was a silver coin in the box as well, with a king on it I’ve never seen. Gratus wants the tablet after sunset. He’ll want to see the coin.',
      objectives: [{ id: 'give', text: 'Take Gratus the tablet after sunset, at the strongrooms under the Temple of Castor', target: { kind: 'npc', id: 'npc-gratus' } }],
      onEnter: (q) => {
        if (!isDusk(q.game)) hint(q.game, 'The sun sets a little after 19:00. Press T to wait.');
      },
      next: 'done',
    },
    done: {
      journal: 'Gratus has kept my bag. It’s evidence. I have a receipt for it. He can’t read the tablet, because Festus wrote it in a code he had with his twin when they were boys. The twin is called Gemellus, he copies books, and nobody has seen him since the Ides of April. Nobody has told the mother and father, either. I’ve said I’ll go.',
      onEnter: (q) => {
        q.setFlag('mq02-delivered', true);
        if (q.flag('mus-fate') === 'spared') q.setFlag('mus-informant', true);
      },
      end: 'complete',
    },
  },
  triggers: {
    'quest:completed': (q, e) => {
      if (e.questId === 'mq-01-madida-capena') q.start();
    },
  },
  on: {
    'dialogue:node': (q, e) => {
      if (e.dialogueId === 'npc-chrysippus' && e.nodeId === 'fetch') q.completeObjective('castor');
      if (e.dialogueId === 'npc-gratus' && e.nodeId === 'gratusDay') q.completeObjective('talk');
      if (e.dialogueId === 'npc-gratus' && e.nodeId === 'delivered') q.completeObjective('give');
      if (e.dialogueId === 'npc-mus') q.vars.met = true;
      if (e.dialogueId === 'npc-mus' && e.nodeId === 'surrender') musFate(q, 'fled');
      if (e.dialogueId === 'npc-glaucus' && e.nodeId === 'demo') startDemo(q);
    },
    'dialogue:ended': (q, e) => {
      if (e.npcId !== 'npc-mus' || q.stage !== 'mus' || q.flag('mus-fate')) return;
      // Put on the box: they have gone out, and the key is in the player's hand.
      if (e.dialogueId === 'mus-fourth' && hasItem(q, 'clavis-cellae-muris')) {
        q.setFlag('mus-fourth', true);
        goesOut(q.game, () => musFate(q, 'fled'));
      } else if (e.dialogueId === 'mus-fourth') q.game.dialogue?.start('npc-mus');
    },
    'flag:changed': (q, e) => {
      if (e.name !== 'clue-mus' || e.value !== true) return;
      endDemo(q, 'left'); // told without it, or with Pullus still on his knees
      if (q.stage === 'ludus') q.completeObjective('ask');
    },
    'combat:bout': (q, e) => {
      if (e.phase === 'end' && q.vars.demo) endDemo(q, e.winner === 'foe' ? 'lost' : 'won');
    },
    'location:entered': (q, e) => {
      if (e.locationId === 'taberna-collapsa') overhear(q);
    },
    // The fight in the burned taberna: Mus and two knife-men.
    'dialogue:attack': (q, e) => {
      if (e.npcId !== 'npc-mus' || q.flag('mus-fate')) return;
      standUp(q.game);
      addFoe(q, 'musfoes', fight(q.game, 'npc-mus', 'grassator', 'taberna-collapsa', { quest: QUEST_ID, tags: [QUEST_ID, 'mus'], name: 'The Mouse', yieldAt: 0.2, profile: MUS_PROFILE }));
      // Bassus comes in from the yard, the other one up out of the cellar.
      KNIFEMEN.map((id, i) => ({ id, i, from: i ? fromSeat(-2.4, 5.6) : fromSeat(2.5, 9.8) })).forEach(({ id, i, from }) => addFoe(q, 'musfoes', spawnEnemy(q.game, 'grassator', 'taberna-collapsa', { id, name: i ? 'Man from the cellar' : 'Bassus', tags: [QUEST_ID, 'mus'], quest: QUEST_ID }, { x: from.dx, z: from.dz })));
      say(q.game, 'Bassus', 'Are we being paid for this?', 4);
    },
    'actor:killed': (q, e) => {
      if (MUS.includes(e.victimId)) musFate(q, 'killed');
      beatFoe(q, 'musfoes', e.victimId, KNIFEMEN);
    },
    'actor:yielded': (q, e) => {
      // Nobody decides over a man's life in a lesson: he gets up again, and Glaucus asks (combat:bout, above).
      if (q.vars.demo && e.actorId === q.vars.demoFoe) setTimeout(() => q.vars.demo && callOff(q), 1500);
      // Mus yields at 20% (GDD §6.9). Provisional: nothing is decided until the player chooses
      // (combat:yieldChoice), kills him, or walks out of the hideout (location:exited below).
      if (MUS.includes(e.actorId) && !q.flag('mus-fate')) {
        q.vars.musYielded = true;
        q.vars.musYieldedId = e.actorId;
      }
    },
    'combat:yieldChoice': (q, e) => {
      if (!MUS.includes(e.actorId)) return;
      if (e.choice === 'kill') musFate(q, 'killed');
      else musFate(q, 'spared');
    },
    'location:exited': (q, e) => {
      // Walking off the sand ends the demonstration; Glaucus can be told instead.
      if (e.locationId === 'ludus-magnus') return endDemo(q, 'left');
      // Leaving his corner, or the taberna, with him yielded and undecided: he is spared. Walking out
      // of the corner into the taberna counts too; the taberna itself counts only once the player is out of it.
      if (e.locationId !== 'taberna-collapsa' && e.locationId !== 'mus-latebra') return;
      if (!q.vars.musYielded || q.flag('mus-fate')) return;
      // Got up again (released by the combat module) before the player left: not spared.
      if (!stillYielded(q, String(q.vars.musYieldedId))) return;
      const inTaberna = !!q.game.locations?.isInside?.('taberna-collapsa');
      if (e.locationId === 'mus-latebra' || !inTaberna) musFate(q, 'spared', false);
    },
    'item:added': (q, e) => {
      if (e.itemId !== 'quest-sacculum-festi') return;
      // Helped yourself, with the lock picked and nobody asked: he will find out.
      if (q.stage === 'mus') musFate(q, 'fled');
      if (q.flag('mus-fourth') && !q.isObjectiveDone('satchel')) {
        say(q.game, 'Voice under the floor', 'Is that somebody at the box?', 3);
        if (typeof setTimeout === 'function') setTimeout(() => say(q.game, 'Voice under the floor', '…Oh, no. It’s only you.', 3), 3400);
      }
      q.completeObjective('satchel');
    },
    'content:interact': (q, e) => {
      if (e.id === BODY.id) searchBody(q);
    },
    'time:hour': (q) => {
      if (q.stage === 'dusk' && isDusk(q.game) && q.game.locations?.isInside?.('castor-loculi')) hint(q.game, 'It’s dark. Gratus will take the tablet now.');
    },
    'save:loaded': (q) => {
      if (q.stage === 'start' && !q.isObjectiveDone('search')) placeExamine(q.game, BODY);
      // A bout is not saved: Pullus has gone back to his post, and the kit goes back with him.
      endDemo(q, 'left');
      leaveShop();
      if (q.stage === 'mus' && !q.flag('mus-fate')) hideout(q);
    },
  },
  rewards: { skills: [{ id: 'rhetoric', amount: 10 }] },
});
