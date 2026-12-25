/**
 * misc-meta-sudans-rixa "Brawl at the Fountain" (docs/CONTENT.md §3.3.1; GDD §11.1, §6.9; v0.1 Must,
 * AC-09). Misc quest, combat, non-lethal.
 *
 * By the Meta Sudans the murmillo fans (the scutarii, led by the butcher Bassulus) and the thraex
 * fans (the parmularii, led by the tanner Anicetus) shout about the day's bouts (Suet. Dom. 10,
 * Marcus Aurelius Med. 1.5 [A]). It starts on the way back from the Ludus, between the eleventh hour
 * and the second watch, once lud-01 is done.
 *
 *   start   take a side, calm them (Rhetoric), or walk away                  → rixa | done-peace | done-walked
 *   rixa    knock out or make yield the other side's three brawlers (fists), or hit them into the basin; at two
 *           down the wife and sister comes for her oil and the third gives up (content/fountain-fight.ts) → after | after (beaten)
 *   after   the watch arrives: Verecundus before sunset, Primigenius after   → done
 *
 * A rixa is non-lethal by rule: fists and the caestus always knock out. Drawing a blade turns it into
 * assault (crime 'vis', bounty 40) and fails the quest; so does killing anyone. So the player's belt comes off too
 * (the first blow would draw what is on it), and goes on again afterwards. If the player yields
 * (Y) they lose a tenth of the purse and the fight ends. The first punch is the player's if they took
 * a side (they egged it on); it is the other side's if the Rhetoric check failed and a cup flew.
 * Without a combat module the brawl is over in a few punches.
 */
import { beat, fight, hint, say, spawnEnemy } from '../../content/director';
import { attendFountain, lamb, leaveFountain, patrol, untilGone } from '../../content/fountain-fight';
import { addFoe, beatenCount, beatFoe, foes, foesGone, isPlayer } from '../../content/questkit';
import { defineQuest, type QuestContext } from '../types';

export const QUEST_ID = 'misc-meta-sudans-rixa';

type Side = 'scutarii' | 'parmularii';
const OTHER: Record<Side, Side> = { scutarii: 'parmularii', parmularii: 'scutarii' };
/** The rival leader (a collegium bruiser with the caestus) and the two drunk toughs of each side. */
const LEADER: Record<Side, string> = { scutarii: 'npc-bassulus', parmularii: 'npc-anicetus' };
const TOUGHS: Record<Side, [string, string]> = { scutarii: ['rixa-scut-a', 'rixa-scut-b'], parmularii: ['rixa-parm-a', 'rixa-parm-b'] };
/** Where the fight happens: the street before the fountain (its centre is masonry), where the fans stand. */
const ARENA = 'meta-sudans:front';

function sideOf(q: QuestContext): Side {
  return q.flag('rixa-side') === 'parmularii' ? 'parmularii' : 'scutarii';
}

function foeIds(q: QuestContext): string[] {
  const o = OTHER[sideOf(q)];
  return [LEADER[o], ...TOUGHS[o]];
}

function startBrawl(q: QuestContext, firstPunchIsPlayers: boolean) {
  if (q.stage !== 'start') return;
  q.setFlag('threw-first-punch', firstPunchIsPlayers);
  q.completeObjective('choose');
  q.setStage('rixa');
}

/** The player's belt too: with a sword on it the first blow anybody strikes is with the sword, and that is assault. */
function beltOff(q: QuestContext) {
  const inv = q.game.player?.inventory;
  for (const slot of ['mainHand', 'offHand'] as const) {
    const id = inv?.equipped(slot);
    if (!id) continue;
    q.vars[slot] = id;
    inv!.unequip(slot);
  }
}

/** And on again when it is over, unless they have taken something else in hand. */
function beltOn(q: QuestContext) {
  const inv = q.game.player?.inventory;
  for (const slot of ['mainHand', 'offHand'] as const) {
    const id = q.vars[slot];
    if (typeof id === 'string' && id && inv?.count(id) && !inv.equipped(slot)) inv.equip(id);
    q.vars[slot] = '';
  }
}

/** Both sides at it. `down`: who was beaten before a load. */
function brawl(q: QuestContext, down: readonly string[] = []) {
  const side = sideOf(q);
  const other = OTHER[side];
  say(q.game, other === 'scutarii' ? 'Bassulus' : 'Anicetus', other === 'scutarii' ? 'Come on, then! Come out where there’s room!' : 'Come here! No, you come here!');
  beat(q.game, QUEST_ID, 'brawl-start', { actors: [LEADER[side], LEADER[other]], at: 'meta-sudans' });
  let spawned = 0;
  // Each side is a team, hostile to the other: the rivals fight the player and the player's
  // fans; the fans fight the rivals, never the player.
  const fresh = (id: string) => !down.includes(id);
  const teamOf = (x: Side) => `rixa-${x}`;
  (q.game as { combat?: { core?: { setHostile(a: string, b: string): void } } }).combat?.core?.setHostile(teamOf(side), teamOf(other));
  // The rival leader (already standing at the fountain by his schedule) fights with the caestus:
  // the NPC is engaged where he is, or spawned with his look if he is not in the world.
  const leader = !fresh(LEADER[other]) ? null : fight(q.game, LEADER[other], 'collegium-bruiser', ARENA, { brawl: true, team: teamOf(other), tags: [QUEST_ID, `rixa-${other}`], quest: QUEST_ID }, { x: 0, z: 3 });
  addFoe(q, 'foes', leader);
  if (leader) spawned++;
  // His two toughs are drunks with fists (non-lethal).
  TOUGHS[other].forEach((id, i) => {
    const f = !fresh(id) ? null : spawnEnemy(q.game, 'ebrius-rixator', ARENA, { id, name: 'Drunken fan', brawl: true, team: teamOf(other), tags: [QUEST_ID, `rixa-${other}`], quest: QUEST_ID }, { x: i ? 2.5 : -2.5, z: 3 });
    addFoe(q, 'foes', f);
    if (f) spawned++;
  });
  // Two allies on the player's side, if they took one.
  if (q.flag('rixa-outcome') !== 'walked') {
    TOUGHS[side].forEach((id, i) => spawnEnemy(q.game, 'ebrius-rixator', ARENA, { id, name: 'Your fan', brawl: true, hostile: false, team: teamOf(side), tags: [QUEST_ID, 'rixa-ally'], quest: QUEST_ID }, { x: i ? 2 : -2, z: -2 }));
  }
  watchBasin(q);
  if (down.length) return;
  if (spawned) hint(q.game, `${q.vars.mainHand ? 'You put your belt on the rim of the fountain, with everything on it. ' : ''}Fists only: they knock out, and a blade would be assault. Hold Y for a second to yield.`);
  else {
    // No combat module in this build: the crowd breaks it up after a few punches.
    q.notify('A few punches, a lot of shouting, and somebody’s brother-in-law sits down in the fountain.');
    q.progress('ko', 3);
  }
}

const base = (id: string) => id.split('~')[0];
const downed = (q: QuestContext) => String(q.vars['foes:down'] ?? '').split(',').filter(Boolean);

/** The water is part of it: whoever is hit into the basin has finished for today. */
function watchBasin(q: QuestContext) {
  attendFountain(q.game, {
    foes: () => (q.stage === 'rixa' || q.stage === 'after' ? foes(q, 'foes') : []),
    inWater: (id) => {
      if (q.stage === 'rixa' && beatFoe(q, 'foes', id, foeIds(q))) oneLess(q);
    },
  });
  setTimeout(() => {
    if (q.stage === 'rixa' && beatenCount(q, 'foes') === 0) say(q.game, 'Your fan', 'Put him in the water! In the water!', 2.6);
  }, 9000);
}

/** One of them is out of it. At two, somebody has gone to fetch her. */
function oneLess(q: QuestContext) {
  const side = sideOf(q);
  if (beatenCount(q, 'foes') === 2) lamb(q.game, { ours: LEADER[side], theirs: LEADER[OTHER[side]], standing: () => (q.stage === 'rixa' ? foes(q, 'foes').filter((id) => !downed(q).includes(base(id))) : []) });
  q.progress('ko');
}

function lawOnTheWay(q: QuestContext) {
  q.setStage('after');
}

export default defineQuest({
  id: QUEST_ID,
  title: 'Brawl at the Fountain',
  latin: 'Rixa ad Metam',
  category: 'misc',
  giver: 'npc-bassulus',
  summary: 'Two brothers-in-law are arguing about shields at the Sweating Post, and they’ve seen you.',
  stages: {
    start: {
      journal: 'A butcher and a tanner are shouting at each other by the Sweating Post about shields, big or small. The tanner’s married to the butcher’s sister. They both saw me fight today, so now I’m in it.',
      objectives: [{ id: 'choose', text: 'Talk to the fans', target: { kind: 'npc', id: 'npc-bassulus' } }],
    },
    rixa: {
      journal: 'It’s come to fists. If anybody draws a blade it stops being about shields.',
      objectives: [{ id: 'ko', text: 'Knock out or make yield the other side’s brawlers', count: 3, target: { kind: 'location', id: 'meta-sudans' } }],
      onEnter: (q) => {
        beltOff(q);
        brawl(q);
      },
      next: 'after',
    },
    after: {
      journal: 'The watch has turned up, now that it’s over.',
      objectives: [{ id: 'law', text: 'Deal with the patrol', target: { kind: 'location', id: 'meta-sudans' } }],
      onEnter: (q) => {
        q.setFlag('rixa-outcome', q.vars.beaten ? 'beaten' : 'won');
        untilGone(q.game);
        beltOn(q);
        patrol(q.game, () => q.stage === 'after');
      },
      next: 'done',
    },
    done: {
      journal: 'My side bought me Falernian and hit me on the back until it hurt more than the fight. I still don’t know which shield is better.',
      onEnter: (q) => {
        const beaten = q.flag('rixa-outcome') === 'beaten';
        q.setFlag('rixa-outcome', beaten ? 'beaten' : 'won');
        if (!beaten) {
          q.giveReward({ items: [{ id: 'vinum-falernum' }], denarii: 5, skills: [{ id: 'brawling', amount: 12 }] });
          q.game.standing?.addFame('dist-vallis-colossei', 5);
        }
      },
      end: 'complete',
    },
    'done-peace': {
      journal: 'Nobody hit anybody. They’d both forgotten the lamb.',
      onEnter: (q) => {
        q.giveReward({ skills: [{ id: 'rhetoric', amount: 15 }] });
        q.game.factions?.addReputation('plebs', 3);
      },
      end: 'complete',
    },
    'done-walked': {
      journal: 'I left them to it. I could still hear them at the Colossus.',
      end: 'complete',
    },
    fail: {
      journal: 'Somebody’s bleeding, and it isn’t from a fist. They’ve all run, and the watch is asking what I look like.',
      onEnter: beltOn,
      end: 'fail',
    },
  },
  triggers: {
    'location:entered': (q, e) => {
      const h = q.game.time?.hour ?? 12;
      if (e.locationId === 'meta-sudans' && q.game.quests?.status('lud-01-sacramentum')?.completed && h >= 16.7 && h < 21.6) q.start();
    },
  },
  on: {
    'dialogue:node': (q, e) => {
      if (e.dialogueId === 'npc-rixa' && q.stage === 'start') {
        if (e.nodeId === 'sideScutarii' || e.nodeId === 'sideParmularii') startBrawl(q, true);
        if (e.nodeId === 'cupThrown') startBrawl(q, false);
        if (e.nodeId === 'peace') {
          q.completeObjective('choose');
          q.setStage('done-peace');
        }
        if (e.nodeId === 'walked') {
          q.completeObjective('choose');
          q.setStage('done-walked');
        }
      }
      if (e.dialogueId === 'npc-rixa-law' && q.stage === 'after') {
        if (e.nodeId === 'lawFine') {
          q.game.crime?.commit('rixa', { witnessed: true, identified: true });
          q.completeObjective('law');
        }
        if (e.nodeId === 'lawClear') q.completeObjective('law');
      }
    },
    // Gone off in the middle of it and come back: they are still at it.
    'location:entered': (q, e) => {
      if (q.stage === 'rixa' && e.locationId === 'meta-sudans' && q.game.combat && foesGone(q, 'foes')) brawl(q, downed(q));
    },
    // Leaving the valley with the watch unspoken to: they never saw the player. No fine.
    'location:exited': (q, e) => {
      if (q.stage === 'after' && e.locationId === 'meta-sudans') {
        q.notify('You slip away before the patrol gets round the fountain.');
        q.completeObjective('law');
      }
    },
    'actor:killed': (q, e) => {
      if (q.stage !== 'rixa') return;
      if (isPlayer(e.victimId)) {
        q.vars.beaten = true;
        return lawOnTheWay(q);
      }
      // Fists always knock out (§6.9); a death here means steel was drawn.
      if (beatFoe(q, 'foes', e.victimId, foeIds(q))) {
        if (e.tags?.includes('dead')) return q.setStage('fail');
        oneLess(q);
      }
    },
    'actor:yielded': (q, e) => {
      if (q.stage !== 'rixa') return;
      if (isPlayer(e.actorId)) {
        // Lose a tenth of the purse (§3.3.1) and the fight ends.
        const inv = q.game.player?.inventory;
        if (inv) inv.spendDenarii(Math.round(inv.denarii * 0.1 * 16) / 16);
        q.vars.beaten = true;
        return lawOnTheWay(q);
      }
      if (beatFoe(q, 'foes', e.actorId, foeIds(q))) oneLess(q);
    },
    // Whoever was still standing is there again (a brawl saved from round the corner).
    'save:loaded': (q) => {
      leaveFountain();
      if (q.stage === 'rixa') brawl(q, downed(q));
      if (q.stage !== 'after') return;
      watchBasin(q);
      patrol(q.game, () => q.stage === 'after');
    },
    'crime:committed': (q, e) => {
      if (q.stage === 'rixa' && (e.crime === 'vis' || e.crime === 'homicidium' || e.crime === 'caedes-supplicis')) q.setStage('fail');
    },
  },
});
