/**
 * Street barks for v0.1: lines NPCs say in passing, shown as subtitles (GDD §15.1) with the
 * speaker's name. Four tables, all plain data:
 *
 *   DISTRICT_BARKS   per v0.1 district (§12.1), day and night
 *   ARCHETYPE_BARKS  per schedule archetype (§14.7: tabernarius, vigil, gladiator…)
 *   FESTIVAL_BARKS   the Lemuria (9/11/13 May) and the eve of the Column (11 May)
 *   REACTION_BARKS   to the player: filthy, a woman in a toga, a drawn blade, a bounty, news of quests
 *
 * `pickBark()` chooses one line for a context with a seeded RNG, so the NPC/crowd module only
 * says "this NPC in this district at this hour, with these reactions". These are people nobody has
 * introduced: plain, ordinary, half heard (docs/design/story-street-2026-12.md, "The crowd").
 */
import { LANDMARK_BY_ID } from '../data/atlas';
import { toGame } from '../world/coords';

export type DistrictId =
  | 'dist-forum-romanum'
  | 'dist-capitolium'
  | 'dist-palatium'
  | 'dist-fora-imperialia'
  | 'dist-velia'
  | 'dist-vallis-colossei'
  | 'dist-circus-maximus'
  | 'dist-velabrum-boarium'
  | 'dist-forum-holitorium';

/** When a line fits: 'day' 6–19, 'night' 20–5, 'dawn' 4–7, 'dusk' 18–21; omitted = any time. */
export type BarkTime = 'day' | 'night' | 'dawn' | 'dusk';

export interface BarkLine {
  text: string;
  when?: BarkTime;
  /** Only for speakers of this sex (oaths: men swear by Hercules, women by Castor). */
  sex?: 'male' | 'female';
}

export const DISTRICTS: { id: DistrictId; name: string; latin: string; anchors: string[] }[] = [
  { id: 'dist-forum-romanum', name: 'Forum Romanum', latin: 'Forum Romanum', anchors: ['miliarium-aureum', 'rostra', 'basilica-julia', 'basilica-aemilia', 'temple-castor-pollux', 'temple-vesta', 'curia-julia', 'temple-saturn', 'carcer-tullianum'] },
  { id: 'dist-capitolium', name: 'Capitoline Hill', latin: 'Capitolium', anchors: ['temple-jupiter-capitolinus', 'asylum', 'temple-juno-moneta', 'tarpeian-rock'] },
  { id: 'dist-palatium', name: 'Palatine', latin: 'Palatium', anchors: ['domus-flavia', 'domus-augustana', 'domus-tiberiana', 'casa-romuli', 'temple-apollo-palatinus', 'temple-magna-mater'] },
  { id: 'dist-fora-imperialia', name: 'Imperial Fora', latin: 'Fora Caesarum', anchors: ['forum-trajan', 'basilica-ulpia', 'column-trajan', 'markets-trajan', 'forum-augustus', 'forum-caesar', 'forum-nerva', 'templum-pacis'] },
  { id: 'dist-velia', name: 'Velia and the upper Sacra Via', latin: 'Velia', anchors: ['arch-titus', 'colossus-sol', 'velia-vestibule', 'horrea-piperataria', 'porticus-margaritaria'] },
  { id: 'dist-vallis-colossei', name: 'Amphitheatre valley', latin: 'Vallis Amphitheatri', anchors: ['colosseum', 'meta-sudans', 'ludus-magnus', 'baths-titus', 'curiae-veteres'] },
  { id: 'dist-circus-maximus', name: 'Circus Maximus and the Porta Capena', latin: 'Circus Maximus', anchors: ['circus-maximus', 'obelisk-circus-maximus', 'pulvinar', 'arch-titus-circus', 'porta-capena'] },
  { id: 'dist-velabrum-boarium', name: 'Velabrum and the Forum Boarium', latin: 'Velabrum', anchors: ['forum-boarium', 'temple-portunus', 'temple-hercules-victor', 'ara-maxima', 'horrea-agrippiana', 'portus-tiberinus', 'sant-omobono-temples'] },
  { id: 'dist-forum-holitorium', name: 'Forum Holitorium and the Tiber Island', latin: 'Forum Holitorium', anchors: ['forum-holitorium', 'theatre-marcellus', 'temple-aesculapius', 'temple-janus-holitorium', 'temple-spes'] },
];

/** The v0.1 district nearest to a game-space point (by its anchor landmarks), or null when nothing is within 250 m. */
export function districtAt(x: number, z: number): DistrictId | null {
  let best: DistrictId | null = null;
  let bestD = 250;
  for (const d of DISTRICTS) {
    for (const id of d.anchors) {
      const lm = LANDMARK_BY_ID[id];
      if (!lm) continue;
      const [gx, gz] = toGame(lm.center[0], lm.center[1]);
      const dist = Math.hypot(gx - x, gz - z);
      if (dist < bestD) (bestD = dist), (best = d.id);
    }
  }
  return best;
}

const day = (text: string): BarkLine => ({ text, when: 'day' });
const night = (text: string): BarkLine => ({ text, when: 'night' });
const dawn = (text: string): BarkLine => ({ text, when: 'dawn' });
const any = (text: string): BarkLine => ({ text });

export const DISTRICT_BARKS: Record<DistrictId, BarkLine[]> = {
  'dist-forum-romanum': [
    day('Where’s it posted? The one with the prices?'),
    day('That’s him, on the steps. No, behind the fat one.'),
    day('Which court’s ours? They’re all shouting.'),
    day('Is that Janus open or shut? I never know which way it’s meant to be.'),
    day('Money changed! Good weight! Bring your own scales!'),
    day('He said he’d be by the milestone. There’s about sixty people by the milestone.'),
    day('It’s cooler inside. Come in here a minute.'),
    day('Mind your backs! Mind your backs, please!'),
    dawn('They’re all out early. Somebody must be giving something away.'),
    night('It’s a long way across with no light.'),
    night('That’s the carts starting.'),
    night('Stay this side. There’s a lamp this side.'),
  ],
  'dist-capitolium': [
    day('Don’t feed them. They follow you down.'),
    day('How many more steps?'),
    day('You can see our roof from here. Look, with the washing.'),
    night('They’re shutting up. Come on down.'),
  ],
  'dist-palatium': [
    day('You can’t stop there. I don’t know why, you just can’t.'),
    day('Is that it? It’s a hut.'),
    day('You get the whole Circus from here, and no queue.'),
    night('Best keep walking. He’s looking.'),
  ],
  'dist-fora-imperialia': [
    day('Which end’s the front?'),
    day('They’ve still got the ropes up. We’ll have to go round.'),
    night('Is that a man up there? No, it’s stone. They’re all stone.'),
  ],
  'dist-velia': [
    day('Don’t lean on the trays.'),
    day('My brother carries for the pepper people. You can’t sit next to him.'),
    day('It’s steeper than it looks, this.'),
    day('How do they dust it? The big one?'),
    night('That’s only the dog. He’s on a chain. I think he’s on a chain.'),
  ],
  'dist-vallis-colossei': [
    day('Have you got the tokens? You had the tokens.'),
    day('Meet back here at the fountain if we get lost.'),
    day('He’s got a mullet on his helmet, the one I like.'),
    day('It’s cold as anything, this water. Feel that.'),
    day('They’re doing something to the awning. Look at him, right up on the edge.'),
    night('Was that a lion? …I’m not frightened. I’m only asking.'),
    night('It’s shut. Come back in the morning.'),
  ],
  'dist-circus-maximus': [
    day('Greens! Come on, the Greens!'),
    day('Come on, the Blues!'),
    day('They’re only exercising. It’s not till the games.'),
    day('I had my hand read under there. She said I’d travel. I’ve only been to Ostia.'),
    any('It’s dripped on that same stone since I was a girl.'),
    dawn('He’s late out. They’ll have him for that.'),
    night('Cart! Get in the doorway!'),
  ],
  'dist-velabrum-boarium': [
    day('Bread! Still warm!'),
    day('Hold your nose till the corner.'),
    day('Oil! Good oil, down from Ostia this morning!'),
    day('Cows coming through! Keep the child in!'),
    day('They’re short of hands at the quay. It’s eight sesterces till dark.'),
    night('Let’s not go that way.'),
    night('Bar it. And the top one.'),
  ],
  'dist-forum-holitorium': [
    day('Leeks! Leeks from Aricia!'),
    day('Cabbages! Have a feel of that!'),
    day('She’s on the island, with her chest. We’re taking her some soup.'),
    night('Mind the leaves, they’re slippery.'),
  ],
};

/** By schedule archetype (GDD §14.7). */
export const ARCHETYPE_BARKS: Record<string, BarkLine[]> = {
  tabernarius: [day('Come in, have a look!'), day('Try it on. There’s no mirror, but I’ll tell you.'), day('Don’t squeeze them, please.'), dawn('Give me a hand with this shutter.')],
  faber: [day('Mind the sparks!'), day('Who’s had the small hammer?'), day('Leave it with me. Not there.')],
  patronus: [day('What was that man’s name?'), day('Is there anywhere with shade?'), dawn('Is that all of them? I counted more yesterday.')],
  cliens: [dawn('I’ve got to be there before he’s dressed.'), day('Six and a quarter sesterces, and he’s bought new curtains.'), day('He nodded. You saw him nod.')],
  matrona: [
    { text: 'For linen? How much?', when: 'day', sex: 'female' },
    { text: 'Have you got the parasol? Then who has got the parasol?', when: 'day', sex: 'female' },
    { text: 'We’ll go home by the other street. She lives in this one.', when: 'day', sex: 'female' },
  ],
  'servus-baiulus': [day('Coming through! It’s heavy!'), day('Which floor? …Which floor did he say?'), day('Mind your back!')],
  'miles-urbanus': [day('Keep to the side, please.'), day('Who does that cart belong to?'), day('No, I don’t know what time it starts.')],
  vigil: [night('Water on every floor? Show me.'), night('Put that brazier out before you sleep.'), night('Can you smell that? …Somebody’s dinner.'), night('That’s the third watch. Two hours, and I can sit down.')],
  sacerdos: [day('Quiet, please. We’re starting.'), day('Is there any more salt?'), day('You can leave the cake there. Not there. There.')],
  gladiator: [day('Again? …All right. Again.'), day('My arm’s gone.'), day('Have you got anything to eat that isn’t beans?')],
  otiosus: [day('Six! No, that was on the crack. Throw it again.'), day('Sit down, there’s room.'), day('Is that the time? I’ll have one more.')],
  mendicus: [any('Have you got an as?'), any('Anything you’ve got left.'), day('Thank you. Mind how you go.')],
  plaustrarius: [night('Come on! Come up!'), night('Out of the road!'), dawn('We’ve got to be out by light. Shift!')],
  grassator: [night('That’s a nice cloak.'), night('Bit late to be out.'), night('Are you lost? You look lost.')],
  puer: [day('Race you to the fountain!'), day('You talk funny.'), day('I know a short cut! It’s an as!')],
};

/** Festival ambience (§14.10). Ids follow the calendar's festival ids. */
export const FESTIVAL_BARKS: Record<string, BarkLine[]> = {
  // Ovid, Fasti 5.419–492: the Lemuria, temples shut (485–486), no weddings in May (490).
  'fest-lemuria': [
    day('It’s shut. They’re all shut, it’s the Lemuria.'),
    day('They wanted May. I said, you can’t have May.'),
    day('Black beans, two asses the bag! For tonight!'),
    day('Have we got a pan to bang? Not the good one.'),
    night('That’s seven… eight… Don’t talk to me. Nine.'),
    night('Don’t whistle. Not tonight.'),
    night('Go out, fathers! Out, now. Go on.'),
    night('Did you look round? You looked round.'),
    night('I put a bit of bread out as well. She never liked beans.'),
  ],
  'fest-columna-eve': [
    day('Are you going tomorrow? We’re going tomorrow. She wants to be at the front.'),
    day('Stand clear! There’s a beam coming down!'),
    day('If it’s dawn, we’ll have to be up in the night.'),
    day('Garlands for tomorrow! They’ll keep if you wet them!'),
    day('There’s a stair inside it, my cousin says. A hundred and eighty-five steps.'),
    day('Have they finished? There’s still a man up there with a brush.'),
  ],
};

/** Reactions to the player (the NPC module decides which apply: cleanliness, dress, drawn weapon, bounty, quest flags). */
export const REACTION_BARKS: Record<string, BarkLine[]> = {
  sordidus: [any('Did you fall in something?'), any('Is that blood? Is it yours?'), any('Could you stand the other side? Thank you.')],
  'toga-woman': [day('Is that a toga? On her?'), day('Don’t stare. …She is, though, isn’t she?')],
  'formal-dress': [day('Mind out, let them through.'), day('That’s a good bit of wool.')],
  armed: [any('Put that away!'), day('Somebody fetch a soldier!')],
  bounty: [any('Is that the one? On the board?'), any('Don’t look round. Keep walking.')],
  'courier-news': [day('Did you hear? There was a courier killed, at the Capena Gate. This morning.'), day('Right there in the road. And there were people about.')],
  'ludus-guest': [day('You’re the new one at the school, aren’t you?'), day('Does it hurt? The wooden ones?')],
  'nereus-beaten': [day('Is it true about Nereus? That he went down, at practice?'), day('That’s the one who beat Nereus! With the wooden sword!')],
  'brawl-winner': [day('That’s the one from the fountain. With the fists.'), day('My cousin was there. He says he helped.')],
};

export interface BarkContext {
  district?: DistrictId | null;
  archetype?: string;
  /** Game hour 0..24. */
  hour: number;
  /** Active festival ids ('fest-lemuria', 'fest-columna-eve'). */
  festivals?: readonly string[];
  /** Reaction keys that apply (REACTION_BARKS). */
  reactions?: readonly string[];
  sex?: 'male' | 'female';
  /** Seeded random in [0, 1): `rng.next()` (src/core/Rng) or a function. */
  rng: { next(): number } | (() => number);
}

/** Does a line fit the hour? */
export function barkFits(line: BarkLine, hour: number, sex?: 'male' | 'female'): boolean {
  if (line.sex && sex && line.sex !== sex) return false;
  const h = ((hour % 24) + 24) % 24;
  switch (line.when) {
    case 'day':
      return h >= 6 && h < 19.5;
    case 'night':
      return h >= 20 || h < 5;
    case 'dawn':
      return h >= 4 && h < 7.5;
    case 'dusk':
      return h >= 18 && h < 21;
    default:
      return true;
  }
}

/**
 * One line for this speaker and moment, or null. Reactions weigh most (×3), then festivals (×2),
 * the speaker's archetype (×1.5) and the district (×1).
 */
export function pickBark(ctx: BarkContext): BarkLine | null {
  const pool: { line: BarkLine; w: number }[] = [];
  const add = (lines: readonly BarkLine[] | undefined, w: number) => {
    for (const line of lines ?? []) if (barkFits(line, ctx.hour, ctx.sex)) pool.push({ line, w });
  };
  for (const r of ctx.reactions ?? []) add(REACTION_BARKS[r], 3);
  for (const f of ctx.festivals ?? []) add(FESTIVAL_BARKS[f], 2);
  if (ctx.archetype) add(ARCHETYPE_BARKS[ctx.archetype], 1.5);
  if (ctx.district) add(DISTRICT_BARKS[ctx.district], 1);
  if (!pool.length) return null;
  const total = pool.reduce((s, p) => s + p.w, 0);
  let roll = (typeof ctx.rng === 'function' ? ctx.rng() : ctx.rng.next()) * total;
  for (const p of pool) {
    roll -= p.w;
    if (roll < 0) return p.line;
  }
  return pool[pool.length - 1].line;
}

/** Festivals of the v0.1 calendar by date (11 May 113 is both a Lemuria day and the eve of the Column). */
export function festivalsOn(month: number, day: number): string[] {
  const out: string[] = [];
  // GameTime months are 0-based (4 = May).
  if (month === 4 && (day === 9 || day === 11 || day === 13)) out.push('fest-lemuria');
  if (month === 4 && day === 11) out.push('fest-columna-eve');
  return out;
}
