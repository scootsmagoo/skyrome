/**
 * Combat profiles for named content NPCs (NpcDef.combat), built from the RPG module's tier and
 * archetype data (GDD §6.11, §13.1) with the overrides of docs/CONTENT.md §5.2 (named fighters)
 * and §5.3 (the v0.1 bosses: Nereus, the Rex Cloacae).
 */
import { ITEMS } from '../rpg/data/items';
import { archetypeProfile, combatProfileFor, type ArchetypeOptions } from '../rpg/enemies';
import { ItemDb } from '../rpg/items';
import type { CombatProfile } from '../rpg/types';

const db = new ItemDb(ITEMS);

/** A §13.1 archetype's profile (tier stats + kit), with optional overrides. */
export function archetype(id: string, opts: ArchetypeOptions = {}, override: Partial<CombatProfile> = {}): CombatProfile {
  return { ...archetypeProfile(id, db, opts), ...override };
}

/** A bare tier profile (civilians, bystanders who only defend themselves). */
export function tier(id: string, override: Partial<CombatProfile> = {}): CombatProfile {
  return { ...combatProfileFor(id), ...override };
}

/** §5.2: bout 1 — a nervous tiro who over-commits his power attacks (so the player learns to parry). */
export const PULLUS_PROFILE: CombatProfile = archetype('murmillo', { tier: 'thug' }, {
  name: 'Pullus · tiro', health: 60, stamina: 60, armor: 0, armorFamily: 'cloth', worn: [], weapon: 'rudis', shield: 'scutum',
  skill: 15, poise: 60, reactionS: 0.45, blockSkill: 0.4, aggression: 0.5, yieldAt: 0.25, fleeAt: 0, loot: undefined,
});

/** §5.2: bout 2 — Auctus, thraex veteranus: low, hooking, a practice sica (ignores 25% of block). */
export const AUCTUS_PROFILE: CombatProfile = archetype('thraex', { tier: 'thug' }, {
  name: 'Auctus · thraex', health: 90, stamina: 90, armor: 10, armorFamily: 'cloth', worn: ['ocreae', 'manica-linea'], weapon: 'sica-lusoria', shield: 'parmula',
  skill: 40, poise: 80, reactionS: 0.4, blockSkill: 0.5, aggression: 0.6, attackIntervalS: 1.1, yieldAt: 0.25, fleeAt: 0, loot: undefined,
});

/**
 * The two other regulars of the daily bout (life/jobs/lusio.ts). The plain archetype is a tiro who is down in three
 * blows and four seconds; these have been at the school some years.
 */
export const URSIO_PROFILE: CombatProfile = archetype('hoplomachus', { tier: 'thug' }, {
  name: 'Ursio · hoplomachus', health: 90, stamina: 90, skill: 45, poise: 90, reactionS: 0.35, blockSkill: 0.5, aggression: 0.6, attackIntervalS: 1.1, yieldAt: 0.25, fleeAt: 0, loot: undefined,
});
export const CALLINICUS_PROFILE: CombatProfile = archetype('secutor', { tier: 'thug' }, {
  name: 'Callinicus · secutor', health: 90, stamina: 90, skill: 45, poise: 100, reactionS: 0.35, blockSkill: 0.5, aggression: 0.7, attackIntervalS: 1, yieldAt: 0.25, fleeAt: 0, loot: undefined,
});

/** §5.2: Mus, the ex-thraex who leads the knife-men (dun-taberna-collapsa). Cornered: never flees. */
export const MUS_PROFILE: CombatProfile = archetype('grassator', { kit: 0 }, {
  tier: 'bruiser', name: 'Mus · the Mouse', health: 75, stamina: 90, armor: 6, armorFamily: 'cloth', worn: ['tunica', 'cucullus'], weapon: 'sica-muris',
  skill: 35, poise: 50, reactionS: 0.4, blockSkill: 0.3, aggression: 0.7, yieldAt: 0.2, fleeAt: 0, dmgMult: 1, loot: 'body.npc-mus',
});

/**
 * §5.2 (mq-04): Bitus, son of Dida, the Dacian archer on the Column. Six arrows from the bow
 * (planted, a 0.9 s draw, 1.6–2.4 s apart, 3–18 m), then the sica; yields at 25%. Nowhere to run
 * on the platform: no flight. The body holds the fixed table (the token, the drachms, his arms).
 */
export const BITUS_PROFILE: CombatProfile = archetype('sagittarius', {}, {
  name: 'Bitus · Dacian archer', health: 45, stamina: 70, armor: 6, armorFamily: 'cloth', worn: [], weapon: 'sica', ranged: 'arcus',
  shoot: { ammo: 6, interval: [1.6, 2.4], range: [2.2, 18], drawS: 0.9 },
  skill: 40, poise: 30, reactionS: 0.4, blockSkill: 0.1, aggression: 0.5, yieldAt: 0.25, fleeAt: 0, loot: 'body.npc-bitus',
});

/**
 * mq-05 (docs/STORY.md chapter 5): the man in the dark cloak who follows the player up the Caelian. A
 * sicarius (poisoned sica, feints), a little softer than the veteran tier (the player is about level 2
 * here); he fights to the death, and his body carries the couriers' tablet.
 */
export const SICARIUS_PROFILE: CombatProfile = archetype('sicarius', {}, {
  name: 'Man in a dark cloak', health: 70, skill: 40, yieldAt: 0, fleeAt: 0, loot: 'body.npc-sicarius-caelius',
});

/** §5.2 (mq-04): the two knife-men left to hold the Column's stair: thugs with a sica who never yield (nor run). */
export const DACIAN_KNIFE_PROFILE: CombatProfile = tier('thug', {
  name: 'Dacian knife-man', health: 40, armor: 0, armorFamily: 'cloth', worn: ['tunica', 'bracae'], weapon: 'sica', yieldAt: 0, fleeAt: 0, loot: 'thug',
});

/**
 * mq-06 (docs/STORY.md chapter 6): the two knife-men Avitus keeps in his counting-room, "men of the Mouse's sort":
 * street thugs with a sica, a little tougher than the Column's pair (the player is about level 4 here). They
 * fight to the death (no yielding, no running, no poison). At skill 38 two together could kill a level 4 character in five
 * seconds; Mardonius's two on the cave's stair (mq-07) are the same men by trade. Spawn them with `spawnEnemyAt(g, 'grassator', pos, { profile: AVITUS_KNIFE_PROFILE, ... })`.
 */
export const AVITUS_KNIFE_PROFILE: CombatProfile = tier('thug', {
  name: 'Avitus’s knife-man', health: 48, armor: 2, armorFamily: 'cloth', worn: ['tunica', 'cucullus'], weapon: 'sica', skill: 28,
  yieldAt: 0, fleeAt: 0, loot: 'thug',
});

/** §5.2: the mq-01 tutorial pair (A opens with a light chain; B waits 3 s, then a long power wind-up). */
export function mq01GrassatorProfile(which: 'a' | 'b'): CombatProfile {
  return archetype('grassator', { kit: which === 'a' ? 0 : 1 }, { name: which === 'a' ? 'Man with a knife' : 'Man with a cudgel', skill: 15, poise: 30, reactionS: 0.45, blockSkill: 0.15, aggression: 0.55, yieldAt: 0.25, fleeAt: 0.15 });
}

/**
 * boss-nereus (GDD §13.2, CONTENT.md §5.3): a lusio with practice arms. 300 HP, AR 7 (manica and
 * greave), the blunted trident and the net, a practice dagger in P3; skill 60, poise 150, reaction
 * 0.25 s, block 0.45 (weapon only; the galerus covers the left), phases at 75% and 45%, yields at 15%.
 */
export const NEREUS_PROFILE: CombatProfile = {
  // §13.2 gives 300 HP; 260 keeps the fight in its 3–6 minutes for a new character (playtests).
  ...combatProfileFor('boss', { health: 260, armor: 7 }),
  name: 'Nereus · Retiarius, victor of 31',
  archetype: 'retiarius',
  armorFamily: 'cloth',
  weapon: 'tridens-lusorius',
  shield: 'galerus',
  ranged: 'rete',
  worn: ['manica-linea', 'ocrea'],
  skill: 60,
  poise: 150,
  reactionS: 0.25,
  // GDD §13.2 says 0.45; at that he parries and ripostes a first-time player off the sand
  // (agent playtests: 0 wins in 10 while the warm-up bouts fell in seconds).
  blockSkill: 0.3,
  attackIntervalS: 2.1,
  tokensCost: 2,
  speedMult: 1.05,
  // A lusio: his blows are the blunted practice trident's (GDD §13.2 gives no boss multiplier).
  dmgMult: 1,
  yieldAt: 0.15,
  fleeAt: 0,
  loot: undefined,
};

/** boss-rex-cloacae (GDD §13.2, CONTENT.md §5.3): 350 HP, AR 14 padded, gladius and pugio; sluice at 50%. */
export const REX_CLOACAE_PROFILE: CombatProfile = {
  ...combatProfileFor('boss', { health: 350, armor: 14 }),
  name: 'Saturninus · Rex Cloacae',
  armorFamily: 'padded',
  weapon: 'gladius',
  worn: ['thorax-coriaceus'],
  skill: 35,
  poise: 150,
  reactionS: 0.3,
  blockSkill: 0.3,
  // (the boss tier's 1.4 put a starting character down in four blows)
  dmgMult: 1,
  attackIntervalS: 2.3,
  tokensCost: 1,
  speedMult: 1,
  yieldAt: 0,
  fleeAt: 0,
  loot: 'body.npc-rex-cloacae',
};
