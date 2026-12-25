/**
 * misc-venus-cloacina "What Venus Hides" (docs/CONTENT.md §3.3.4, §5.3 boss-rex-cloacae; GDD §11.1,
 * §12.4; v0.1 Should). Misc quest, sewer delve and boss.
 *
 * Ianuarius, the public slave who looks after the drains, swears someone has been lifting the grate
 * beside the little round shrine of Venus Cloacina in the Forum. After the second watch a bath-thief
 * lifts it and drops a bundle of stolen clothes down. The delve itself belongs to the interior cell
 * `dun-cloaca-maxima` (not built). Until it is, all of it is played where the drain comes out on the
 * Tiber (`cloaca-maxima-outlet`): the player goes down the steps and unlocks the grating with Ianuarius'
 * key, and the gang turns out to be up on the quay, where they have carried the throne for the air.
 * When the world registers the place `dun-cloaca-maxima` the descent objective accepts that too.
 *
 *   start    watch the shrine after the second watch                              → descend
 *   descend  unlock the grating (without its landmark: reach the outfall)         → rex
 *   rex      three cloacarii, then Saturninus, the Rex Cloacae, who holds court first: talk him down,
 *            or fight him                                                          → cache
 *   cache    search the Rex's cache (the Parthian drachm) and climb out           → done
 *   done     report to Ianuarius
 *
 * The Rex yields at 0 (he fights to the end, he has nowhere to go) and surrenders if the sluice is
 * opened first or the player talks him down (Persuade or Intimidate 55); the combat/world side
 * reports those as 'actor:yielded'. His cache (`cista-regis-cloacae`) is a container the installer
 * places at the landing.
 */
import { actorExists, beat, fight, hint, say, spawnEnemy, stage, unstage } from '../../content/director';
import { REX_CLOACAE_PROFILE } from '../../content/profiles';
import { addFoe, beatFoe, beatenCount, foesGone } from '../../content/questkit';
import { stageTicker } from '../../content/sequence';
import type { Game } from '../../core/Game';
import { placeThing, removeThing, thingPlaced, turnTo, walkable } from '../play';
import { makeThrone } from '../play/props';
import { defineQuest, type QuestContext } from '../types';

export const QUEST_ID = 'misc-venus-cloacina';
const GANG = ['cloaca-gang-a', 'cloaca-gang-b', 'cloaca-gang-c'] as const;
const REX = ['npc-rex-cloacae', 'npc-rex-cloacae~foe'];
const LANDING = 'cloaca-maxima-outlet';

const hour = (q: QuestContext) => q.game.time?.hour ?? 12;
/** The second watch until it is nearly dawn; from the clock's 21, for whoever is standing there already (it is asked on the hour). */
const bathThievesAbout = (q: QuestContext) => hour(q) >= 21 || hour(q) < 2.45;

function watched(q: QuestContext) {
  if (q.stage === 'start' && bathThievesAbout(q) && q.game.locations?.isInside?.('shrine-venus-cloacina')) {
    beat(q.game, QUEST_ID, 'cloacarius-grate', { actors: ['cloaca-thief'], at: 'shrine-venus-cloacina' });
    say(q.game, 'Somebody at the grate', 'Mind the second rung. Ow. Mind the second rung!');
    q.completeObjective('watch');
  }
}

function descended(q: QuestContext) {
  if (q.stage === 'descend') q.completeObjective('enter');
}

// ------------------------------------------------------------------ the outfall

const REX_ID = 'npc-rex-cloacae';
/** Ianuarius' key: the marker on it is at the grating it opens. */
const KEY = 'clavis-cloacae';
/** The grating at the foot of the steps, where the landmark has one. */
const grating = (g: Game) => {
  for (const l of g.landmarks?.values() ?? []) {
    const s = l.spots.find((x) => x.id === `${LANDING}:grate`);
    if (s) return s;
  }
  return null;
};
/** His things stand on the quay beside the steps: the throne, and the heap of clothes behind it (content/containers.ts). */
function throne(g: Game) {
  const p = g.locations?.get(LANDING)?.position;
  return p ? walkable(g, { x: p.x + 2.4, z: p.z + 9 }, 4) : null;
}

let off: (() => void) | null = null;
function clear(q: QuestContext) {
  off?.();
  off = null;
  removeThing('cloaca-grating');
  removeThing('cloaca-throne');
  unstage(q.game, REX_ID);
}

/** What stands about at the outfall for this stage of the quest. */
function attend(q: QuestContext) {
  const g = q.game;
  if (!['descend', 'rex', 'cache'].includes(q.stage) || !g.population) return;
  const t = throne(g);
  if (t && !thingPlaced('cloaca-throne')) {
    const p = g.locations!.get(LANDING)!.position;
    placeThing(g, {
      id: 'cloaca-throne', at: t, heading: Math.atan2(p.x - t.x, p.z - t.z), object: makeThrone, height: 0.9, reach: 2.4, verb: 'Look at', label: 'A throne',
      use: (x) => hint(x, 'Three benches out of the baths. There is a sandal under one of them, still waiting for somebody.'),
    });
  }
  const s = grating(g);
  if (q.stage !== 'descend' || !s) return;
  placeThing(g, {
    id: 'cloaca-grating', item: KEY, at: s.position, height: 1.1, reach: 2.6, verb: 'Unlock', label: 'The grating',
    use: (x) => {
      removeThing('cloaca-grating');
      hint(x, 'You unlock the grating, and you say good evening to her.');
      let t = 0;
      const stop = stageTicker(x).add({
        update(dt) {
          if (x.paused || (t += dt) < 2.4) return;
          stop();
          say(x, 'Voice on the quay', 'We’re up here! It’s stuffy in there of an evening!', 3.4);
          descended(q);
        },
      });
    },
  });
}

export default defineQuest({
  id: QUEST_ID,
  title: 'What Venus Hides',
  latin: 'Quod Cloacina Celat',
  category: 'misc',
  giver: 'npc-ianuarius',
  summary: 'Somebody has oiled the bolt on Ianuarius’s grate, and it wasn’t Ianuarius.',
  stages: {
    start: {
      journal: 'Ianuarius looks after the great drain. Somebody has been at his grate, the one by the little shrine of Venus in the Forum. He knows, because they oiled it. I said I’d watch it tonight.',
      objectives: [{ id: 'watch', text: 'Watch the shrine of Venus Cloacina at night', short: 'Watch the shrine of Venus at night', target: { kind: 'location', id: 'shrine-venus-cloacina' } }],
      onEnter: (q) => {
        watched(q);
        if (!bathThievesAbout(q)) hint(q.game, 'Press T to wait until the second watch, after about 21:30.');
      },
      next: 'descend',
    },
    descend: {
      journal: 'A man came with a bundle of cloaks, went down the grate as if he lived there, and bolted it after him. The other way in is by the river, where she comes out. I’ve got Ianuarius’s key and a torch. I’m supposed to say good evening to her.',
      objectives: [{ id: 'enter', text: 'Unlock the grating where the drain comes out, down the steps on the river', short: 'Unlock the grating, down the river steps', target: { kind: 'item', id: KEY } }],
      onEnter: attend,
      next: 'rex',
    },
    rex: {
      journal: 'They come up on the quay at night, for the air, and they bring the furniture: a throne made of bath-house benches. The man on it has three subjects, and they’ve seen me.',
      objectives: [
        { id: 'gang', text: 'Get past his three subjects', count: 3, target: { kind: 'location', id: LANDING } },
        { id: 'boss', text: 'Deal with the King of the Drain', target: { kind: 'location', id: LANDING } },
      ],
      onEnter: (q) => {
        attend(q);
        gang(q);
      },
      next: 'cache',
    },
    cache: {
      journal: 'It’s mostly other people’s clothes. He’d folded them.',
      objectives: [
        { id: 'loot', text: 'Search the King’s things', target: { kind: 'location', id: LANDING } },
        { id: 'out', text: 'Tell Ianuarius', target: { kind: 'npc', id: 'npc-ianuarius' } },
      ],
      next: 'done',
    },
    done: {
      journal: 'Ianuarius has got his drain back. He went down to see her before I’d finished telling him.',
      onEnter: (q) => {
        clear(q);
        q.giveReward({ skillXp: ['athletics'] });
      },
      end: 'complete',
    },
  },
  triggers: {
    'dialogue:node': (q, e) => {
      if (e.dialogueId === 'npc-ianuarius' && e.nodeId === 'accept') q.start();
    },
  },
  on: {
    'time:hour': (q) => watched(q),
    'location:entered': (q, e) => {
      if (e.locationId === 'shrine-venus-cloacina') watched(q);
      if (e.locationId === LANDING) {
        attend(q);
        if (q.stage === 'rex') backAtTheQuay(q);
        else if (!grating(q.game)) descended(q);
      }
      if (e.locationId === 'dun-cloaca-maxima') descended(q);
    },
    'actor:killed': (q, e) => {
      if (q.stage !== 'rex') return;
      if (beatFoe(q, 'gang', e.victimId, GANG)) {
        q.progress('gang');
        if (beatenCount(q, 'gang') >= 3) startBoss(q);
        return;
      }
      if (REX.includes(e.victimId)) rexFell(q, 'killed');
    },
    'actor:yielded': (q, e) => {
      if (q.stage !== 'rex') return;
      if (beatFoe(q, 'gang', e.actorId, GANG)) {
        q.progress('gang');
        if (beatenCount(q, 'gang') >= 3) startBoss(q);
        return;
      }
      if (REX.includes(e.actorId)) rexFell(q, 'spared');
    },
    // The Rex's heap of stolen goods is a container (src/content/containers.ts, kind cista-regis-cloacae).
    'content:opened': (q, e) => {
      if (e.kind === 'cista-regis-cloacae') q.completeObjective('loot');
    },
    'dialogue:node': (q, e) => {
      if (e.dialogueId === 'npc-ianuarius' && e.nodeId === 'd0' && q.stage === 'cache') q.completeObjective('out');
      if (e.dialogueId === 'npc-rex-cloacae' && e.nodeId === 'leave' && q.stage === 'rex') {
        q.setFlag('rex-cloacae-fate', 'parleyed');
        off?.();
        off = null;
        q.completeObjective('gang');
        q.completeObjective('boss');
      }
    },
    // No to the socks: he gets up, and it is the fight.
    'dialogue:ended': (q, e) => {
      if (e.npcId === REX_ID && q.stage === 'rex' && !q.isObjectiveDone('boss')) bossFight(q);
    },
    'save:loaded': (q) => {
      clear(q);
      attend(q);
      // Nobody of theirs is in a save: whoever was still standing is there again.
      if (q.stage !== 'rex' || q.isObjectiveDone('boss')) return;
      delete q.vars.bossSpawned;
      if (q.isObjectiveDone('gang')) startBoss(q);
      else gang(q);
    },
  },
});

/** The player ran for it and has come back: whoever went in to wait for them is up on the quay again. */
function backAtTheQuay(q: QuestContext) {
  if (q.stage !== 'rex' || q.isObjectiveDone('boss') || !q.game.combat) return;
  if (!q.isObjectiveDone('gang')) {
    if (foesGone(q, 'gang')) gang(q);
  } else if (!off && !actorExists(q.game, REX_ID)) {
    delete q.vars.bossSpawned;
    startBoss(q);
  }
}

/** The three subjects (whoever is not down yet). */
function gang(q: QuestContext) {
  const down = beatenCount(q, 'gang');
  let spawned = 0;
  GANG.slice(down).forEach((id, i) => {
    const f = spawnEnemy(q.game, 'cloacarius', LANDING, { id, name: 'The King’s man', tags: [QUEST_ID, 'cloacarius'], quest: QUEST_ID }, { x: (i - 1) * 3, z: 4 });
    addFoe(q, 'gang', f);
    if (f) spawned++;
  });
  if (spawned) return;
  // No combat module: the lookouts bolt and the king is alone.
  q.notify('The three subjects run off down three drains.');
  q.progress('gang', 3);
  startBoss(q);
}

/** The lookouts are down: he receives. With a street to stand in he is on his carpet, and the conversation opens when the player comes up to him. */
function startBoss(q: QuestContext) {
  if (q.isObjectiveDone('boss') || q.vars.bossSpawned) return;
  q.vars.bossSpawned = true;
  const g = q.game;
  say(g, 'Saturninus', 'Who’s that? You bow! No, further back, you’re on the carpet!');
  const t = g.combat && g.population ? throne(g) : null;
  const p = g.locations?.get(LANDING)?.position;
  if (!t || !p) return bossFight(q);
  const h = Math.atan2(p.x - t.x, p.z - t.z);
  const at = { x: t.x + Math.sin(h) * 1.1, z: t.z + Math.cos(h) * 1.1 };
  if (!stage(g, REX_ID, at, h, 'stand')) return bossFight(q);
  off?.();
  off = stageTicker(g).add({
    update() {
      const me = g.player?.position;
      if (g.paused || !me || g.dialogue?.active || (g.combat as { core?: { playerInCombat?: boolean } } | undefined)?.core?.playerInCombat) return;
      if (Math.hypot(me.x - at.x, me.z - at.z) > 4.2) return;
      off?.();
      off = null;
      turnTo(g, () => at);
      g.dialogue?.start(REX_ID);
    },
  });
}

function bossFight(q: QuestContext) {
  off?.();
  off = null;
  unstage(q.game, REX_ID);
  const placed = fight(q.game, REX_ID, 'cloacarius', LANDING, { quest: QUEST_ID, tags: [QUEST_ID, 'boss-rex-cloacae'], name: 'Saturninus · Rex Cloacae', boss: 'boss-rex-cloacae', profile: REX_CLOACAE_PROFILE }, { z: 8 });
  if (!placed) {
    q.notify('He takes his crown off and looks for somewhere dry to put it.');
    rexFell(q, 'spared');
  }
}

function rexFell(q: QuestContext, fate: 'killed' | 'spared') {
  // Struck down where he stood, before the audience: a dead man received the player.
  off?.();
  off = null;
  q.setFlag('rex-cloacae-fate', fate);
  q.completeObjective('gang');
  q.completeObjective('boss');
}
