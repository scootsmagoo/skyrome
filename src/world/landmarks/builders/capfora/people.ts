/**
 * Who stands at the capfora spots (pure data + layout, no game objects): for every 'npc', 'vendor'
 * and 'stall' spot of the Capitoline and the Imperial Fora, and a few benches, the role and dress
 * (an avatar role), what they are doing (an idle loop), a gesture now and then, and a few lines to
 * say when you talk to them. Groups (the rededication crowd, pilgrims, porters, a family) are a
 * handful of people round their spot. `crowd.ts` turns these into people in the running game;
 * tests check the layout against the landmarks' colliders.
 *
 * The lines are written for 11 May AD 113: the Emperor rededicates the Temple of Venus Genetrix
 * and his Column tomorrow.
 */
import * as THREE from 'three';
import type { ActionClip, IdleLoop } from '../../../../actors/Actor';
import type { AvatarRole } from '../../../../actors/avatar/variants';
import type { CapSpot } from './frame';

export interface Topic {
  ask: string;
  answer: string;
}

export interface PersonDef {
  /** One role, or one per group member (cycled). */
  role: AvatarRole | AvatarRole[];
  idle: IdleLoop | IdleLoop[];
  /** Shown in the prompt and the dialogue panel. */
  name: string;
  title?: string;
  greet: string;
  topics?: Topic[];
  /** Group size (default 1). */
  n?: number;
  /** What sets each member of a group apart; a member with words of their own has only their own topics. */
  members?: Partial<Pick<PersonDef, 'name' | 'title' | 'greet' | 'topics'>>[];
  /** Played now and then. */
  gesture?: ActionClip;
}

/** One person to place: landmark-local position and heading (spot convention), and who. */
export interface PersonPlace {
  /** `<spot id>` or `<spot id>:<k>` for group members. */
  id: string;
  position: THREE.Vector3;
  heading: number;
  role: AvatarRole;
  idle: IdleLoop;
  def: PersonDef;
}

/** Several of the same trade in one place: each stall has its own man, by its number. */
const MONEY: PersonDef[] = [
  {
    role: 'merchant',
    idle: 'sit',
    name: 'Money-changer',
    greet: 'Would you bite this for me? Go on. I’ve bitten it, and he’s bitten it, and we’ve got one yes and one tooth.',
    topics: [
      { ask: 'What’s the rate today?', answer: 'Four sesterces to the denarius, and twenty-five denarii to the gold piece. I keep an as in every denarius. It was his tooth, so I’ve let him off the as.' },
      { ask: 'Who gave it to you?', answer: 'A man in a hurry. They’re always in a hurry. You never get a bad coin off a man who wants to sit down.' },
    ],
    gesture: 'talk',
  },
  {
    role: 'merchant',
    idle: 'sit',
    name: 'Money-changer',
    greet: 'Does that look like an owl to you? If it’s an owl, it’s from Athens. If it’s a duck I don’t know where it’s from.',
    topics: [
      { ask: 'What’s the rate today?', answer: 'Twenty-five denarii for a gold piece, four sesterces for a denarius, and I keep one as. That’s for heads. I haven’t got a rate for a duck.' },
      { ask: 'Whose is it?', answer: 'That man’s on the step. He got it in change, for a fish. He’d like it to be an owl.' },
    ],
    gesture: 'talk',
  },
];

const BANKER: PersonDef[] = [
  {
    role: 'merchant',
    idle: 'stand',
    name: 'Banker',
    greet: 'You’ll have to speak up. There’s a school in that corner, they’re doing Virgil. It’s thirty boys, and they’re on the same line as yesterday.',
    topics: [
      { ask: 'Which line?', answer: '“They all fell silent.” Thirty of them, at the top of their voices. I’ve added this column up four times.' },
      { ask: 'Can I leave money here?', answer: 'You can. I write it in the book, and I give you a token. Only wait till they stop for breath before you tell me how much.' },
    ],
    gesture: 'talk',
  },
  {
    role: 'merchant',
    idle: 'stand',
    name: 'Banker',
    greet: 'Look at that pier. That’s Virgil again. I had it scrubbed on the Nones, and they’ve done it lower down, where the small ones can reach.',
    topics: [
      { ask: 'Do you know who did it?', answer: 'It’s signed. They always sign it. I went to see the father, and he said, did he spell it right?' },
      { ask: 'What do you do here?', answer: 'I take money in from people who’ve got it, and I lend it to people who haven’t. Then I sit here, and hope that none of them talk to each other.' },
    ],
    gesture: 'talk',
  },
];

const SHOP: Record<string, PersonDef> = {
  textile: { role: 'plebeian-woman', idle: 'stand', name: 'Cloth seller', greet: 'That’s wool, from Tarentum. Don’t hold it up to the light. …Well, now you’ve seen the light.', gesture: 'wave' },
  wine: { role: 'plebeian-man', idle: 'stand', name: 'Wine seller', greet: 'There’s one jar of the good one left, and I’ve promised it to four people. They’re all coming at noon. Do you want to be five?', gesture: 'wave' },
  general: { role: 'plebeian-woman', idle: 'stand', name: 'Shopkeeper', greet: 'Lamps, oil, rope, cheese. Mind which one you pick up. A woman went off with a pound of rope this morning, and she asked me was it a strong one.' },
};

const GREENS: PersonDef = {
  role: 'plebeian-woman',
  idle: 'work',
  name: 'Greengrocer',
  greet: 'Would you count these cabbages? I make it eleven. There were twelve, and there’s a goat up on that rock, looking at the view.',
};

/** By `<landmark>:<spot>`; a key ending in '*' matches a prefix. */
export const PEOPLE: Record<string, PersonDef | PersonDef[]> = {
  // ---- Forum of Augustus and Mars Ultor: one case, and everybody in it
  'forum-augustus:praetor': {
    role: 'patrician-man',
    idle: 'sit',
    name: 'The praetor',
    title: 'Judge',
    greet: 'Is there a Publius Novius here? We’re hearing the case about his will, and somebody’s just said that he’s outside.',
    topics: [
      { ask: 'What’s the case?', answer: 'His freedman says he’s been left a fuller’s shop. The sons say that it’s forged. Nobody had mentioned to me, until now, that the man had only gone to Baiae for his chest.' },
      { ask: 'What will you do?', answer: 'I’ve sent for the book. I don’t think it’s come up before. …Is that him? With the hat?' },
    ],
  },
  'forum-augustus:advocate': {
    role: 'patrician-man',
    idle: 'talk',
    name: 'An advocate',
    greet: '“And he wept, judges! He wept at that grave!” …Which grave? …What do you mean, there isn’t one?',
    topics: [
      { ask: 'How’s it going?', answer: 'It was going beautifully! I had the whole bench in tears, and a man at the back put his hand up, and he said, excuse me, I’m the deceased.' },
      { ask: 'What will you say now?', answer: 'I don’t know! There’s an hour and a half of water left in that clock, and all I’ve got is how he died!' },
    ],
    gesture: 'talk',
  },
  'forum-augustus:jurors': {
    role: ['patrician-man', 'freedman'],
    idle: 'sit',
    n: 2,
    name: 'A juror',
    greet: 'I wasn’t asleep. I was thinking about the fuller’s shop. What did he say?',
    members: [{}, { greet: 'He cried, and so I cried, and now it turns out that the man’s standing over there. In a hat.' }],
  },
  'forum-augustus:magistrate': {
    role: 'patrician-man',
    idle: 'stand',
    name: 'A governor',
    title: 'Leaving for Baetica',
    greet: 'I’m off to govern Baetica. I’ve sacrificed, and I’ve said goodbye to everybody, and we’ve got as far as the gate, and we’ve come back for the cook.',
    topics: [
      { ask: 'What’s it like there?', answer: 'Oil, and silver. The Emperor’s family are from there. My wife’s read a book about it, and she says there are rabbits.' },
      { ask: 'Where’s the cook?', answer: 'He’s saying goodbye as well. He’s got four streets to do.' },
    ],
  },
  'forum-augustus:toga-virilis': {
    role: ['patrician-man', 'matron', 'child', 'elderly'],
    idle: ['talk', 'stand', 'stand', 'stand'],
    n: 4,
    name: 'A father',
    greet: 'It’s his first toga! Stand up straight. No, you’ve let go of it. You don’t let go of it. You never let go of it!',
    gesture: 'talk',
    members: [
      {},
      { name: 'A mother', greet: 'He’s a man now. We’re all so pleased. He asked me this morning if that meant he could stop washing.' },
      { name: 'A boy in a toga', greet: 'If I let go of this bit it all comes off. How do you scratch?' },
      { name: 'A grandfather', greet: 'I’ve had mine on for fifty-one years. This arm’s never done anything else.' },
    ],
  },
  'temple-mars-ultor:priest': {
    role: 'priest',
    idle: 'pray',
    name: 'Priest of Mars',
    greet: 'Would you look up there, and tell me if the end one’s straight? The standards. I’ve been told that it’s crooked, and I can’t see it from here, and I can’t see it from there.',
    topics: [
      { ask: 'What are they?', answer: 'Crassus lost them to the Parthians, and Augustus got them back. There’s been a sparrow in behind the end one since April. We’re waiting for the eggs.' },
      { ask: 'May I go inside?', answer: 'Yes, do. It’s Mars, and Venus, and Julius Caesar. Keep to the edge, they’ve just washed the middle.' },
    ],
    gesture: 'pray',
  },

  // ---- Forum of Caesar, Venus Genetrix, the Basilica Argentaria
  'forum-caesar:taberna-*': MONEY,
  'forum-caesar:festival-crowd': {
    role: ['plebeian-man', 'plebeian-woman', 'child', 'elderly', 'freedman', 'greek'],
    idle: ['cheer', 'talk', 'stand', 'stand', 'talk', 'stand'],
    n: 6,
    name: 'A man in the crowd',
    greet: 'It’s tomorrow! My brother-in-law said, get there early. So I’ve been here since yesterday.',
    topics: [{ ask: 'What’s tomorrow?', answer: 'The Emperor’s opening the temple, and then he goes on and opens the Column. We’re going to see him do the one, and run round the back, and see him do the other.' }],
    gesture: 'cheer',
    members: [
      {},
      { name: 'A woman in the crowd', greet: 'Would you stand here a minute? Just here. I’ve got to go somewhere, and if I leave a gap she’ll spread out.' },
      { name: 'A child', greet: 'They’re going to throw coins. I’ve got a bag.' },
      { name: 'An old man in the crowd', greet: 'I came to the last one, and I was behind a pillar. So I’ve picked my place this time. …Was that pillar there before?' },
      { name: 'A man in the crowd', greet: 'What are we waiting for? …I don’t know either. I thought he knew.' },
      { name: 'A Greek visitor', greet: 'Excuse me, which is the front? They are all facing different ways, and nobody will say.' },
    ],
  },
  'forum-caesar:stall-*': {
    role: 'plebeian-woman',
    idle: 'work',
    name: 'Garland seller',
    greet: 'Two asses for a crown! Roses! They’ve got to last till tomorrow, so I’m keeping them in the dark, and I’m not to talk to them!',
    gesture: 'wave',
  },
  'forum-caesar:herald': {
    role: 'plebeian-man',
    idle: 'talk',
    name: 'Herald',
    greet: 'Tomorrow! The Emperor! The temple of Venus! …I’ve left out his names. There’s nine of them. I did it with the names eleven times this morning, and people went home.',
    topics: [{ ask: 'What happens tomorrow?', answer: 'There’s a sacrifice at dawn, he opens the temple, and he goes on to open the Column. If you want to see it, come in the dark. If you want to hear it, stay in bed, it’s me.' }],
    gesture: 'wave',
  },
  'forum-caesar:stands': {
    role: ['patrician-man', 'patrician-man', 'elderly'],
    idle: 'sit',
    n: 3,
    name: 'A senator',
    greet: 'They’ve asked us to try the benches. …There’s a splinter. …I shall need somebody to look at it. Somebody I don’t know.',
    members: [{}, { greet: 'He’s sat on a splinter. We’re not to laugh. He was consul.' }, { name: 'An old senator', greet: 'Is it over? Very good. Very moving. I thought he spoke very well.' }],
  },
  'forum-caesar:portico-ne': { role: 'elderly', idle: 'sit', name: 'An old man', greet: 'I saw the old one burn down. …No, that was a different temple. I saw a temple burn down. Sit here, it’s dry. It was ever so hot.' },
  'temple-venus-genetrix:workmen': {
    role: ['slave', 'plebeian-man'],
    idle: 'work',
    n: 2,
    name: 'A marble worker',
    greet: 'Don’t lean on him, he’s wet! That cupid. There’s to be forty, and we’ve done thirty-nine, and it opens tomorrow.',
    topics: [{ ask: 'Who designed it?', answer: 'Apollodorus of Damascus, that did the bridge on the Danube. He came by this morning, and counted the cupids. He never said a word. He looked at the feet.' }],
    members: [{}, { greet: 'We’ve given one of them six toes. I’m not telling you which. Don’t look up there.' }],
  },
  'basilica-argentaria:mensa-*': BANKER,

  // ---- Forum of Nerva, the Subura, the Templum Pacis
  'forum-nerva:bookseller': {
    role: 'greek',
    idle: 'stand',
    name: 'Bookseller',
    greet: 'Martial, five denarii. Pliny’s letters, all nine books. He’s out governing Bithynia, and he still writes every month to ask how many we’ve sold.',
    topics: [
      { ask: 'How many have you sold?', answer: 'I wrote back that people often pick it up.' },
      { ask: 'Is Martial still in Rome?', answer: 'He went home to Spain, and he died there. A man came in today and wanted his copy signed. I said, he’s dead, and he said that he could leave it with me.' },
    ],
    gesture: 'wave',
  },
  'forum-nerva:porticus-absidata': {
    role: ['slave', 'slave', 'freedman'],
    idle: 'sitGround',
    n: 3,
    name: 'A porter',
    greet: 'We’re having a rest. Is he looking? Then we’ve had it.',
    members: [{}, { greet: 'Forty sacks, from the river, and it’s the wrong forum. Nobody’s told him yet. We thought we’d let him finish his bun.' }, { name: 'A foreman', greet: 'Forty sacks, and not one of them split! They’ve gone very quiet. I expect they’re tired.' }],
  },
  'forum-nerva:passers-by': {
    role: ['plebeian-man', 'plebeian-woman', 'syrian'],
    idle: ['talk', 'talk', 'stand'],
    n: 3,
    name: 'A passer-by',
    greet: 'Would you call this a forum, or a street? I said I’d meet her in the forum, and I think I’m in the street.',
    members: [{}, { greet: 'I’m waiting for my husband. In the street, he said. There’s a man over there just like him, but he’s in the forum.' }, { greet: 'Those two have been back to back since I got here. I don’t know them. I didn’t like to say.' }],
  },
  'subura:vicomagister': {
    role: 'freedman',
    idle: 'stand',
    name: 'The street warden',
    greet: 'It’s gone again. The lamp, off the shrine. I put one out for the Lares every night, and every morning the Lares haven’t got a lamp.',
    topics: [
      { ask: 'Do you know who takes it?', answer: 'It’s the fourth floor. You can see it from here. It’s lit.' },
      { ask: 'Why don’t you go up there?', answer: 'I did go up, in March. They were ever so pleased to see me. They gave me my dinner. I could see to eat it, too.' },
    ],
  },
  'templum-pacis:librarian': {
    role: 'greek',
    idle: 'stand',
    name: 'The librarian',
    greet: 'Quietly, please. There’s a gentleman asleep on the Aristotle. He’s been there since the second hour, and there’s another gentleman waiting for it.',
    topics: [
      { ask: 'What else is there to see?', answer: 'The paintings, and the gold lamp from Jerusalem, that Titus brought back. A lady asked me this morning did we have it in a smaller one.' },
      { ask: 'Why don’t you wake him?', answer: 'We’ve never had to. They go home when they’re hungry. We don’t allow figs.' },
    ],
  },

  // ---- the Capitol
  'temple-jupiter-capitolinus:flamen': {
    role: 'priest',
    idle: 'pray',
    name: 'The priest of Jupiter',
    title: 'Flamen Dialis',
    greet: 'Have you any knots on you? You haven’t touched a goat? Or any of those, what are they, they’re small, you boil them? …I’m not allowed to say.',
    topics: [
      { ask: 'Beans?', answer: 'Yes! Thank you. I can’t touch them, and I can’t say them, and my wife asked me this morning what was in the pot, and it took us an hour.' },
      { ask: 'What else can’t you do?', answer: 'I can’t ride a horse. I can’t see an army. There was one went by on the Kalends, and I had to stand with my face to the wall. It was a very big army.' },
    ],
    gesture: 'pray',
  },
  'temple-jupiter-capitolinus:votive-seller': {
    role: 'plebeian-woman',
    idle: 'work',
    name: 'Votive seller',
    greet: 'Hands, eyes, ears, feet. You buy the part that hurts, and you leave it for the god. If you’re not sure, there’s a whole man for nine asses.',
    topics: [{ ask: 'What do you sell most of?', answer: 'Feet. It’s the hill. They come up here for all sorts of things, and then when they get to me it’s feet.' }],
    gesture: 'wave',
  },
  'temple-jupiter-capitolinus:gate-guard': { role: 'slave', idle: 'guard', name: 'Temple slave', greet: 'No swords out, no dogs, no selling. Geese are allowed. I didn’t say they were allowed. They came in.' },
  'temple-jupiter-capitolinus:forecourt-crowd': {
    role: ['egyptian', 'syrian', 'plebeian-woman', 'greek'],
    idle: ['stand', 'pray', 'stand', 'talk'],
    n: 4,
    name: 'A pilgrim',
    greet: 'We walked here from Ostia, to see the gold roof. We’ve seen it. It’s very nice. Now we have to walk to Ostia.',
    members: [
      {},
      { greet: 'I said that if I got here alive I’d give the god a goat. Do you know what they want for a goat, up here?' },
      { greet: 'There’s a road up? …There’s a road. We came by the steps. He’s carried his mother.' },
      { greet: 'They say that the gilding cost twelve thousand talents. I asked who had counted it, and the man said that he only sold the feet.' },
    ],
  },
  'temple-jupiter-capitolinus:haruspex': {
    role: 'priest',
    idle: 'work',
    name: 'A reader of entrails',
    title: 'Haruspex',
    greet: 'It’s good news. That’s as good a liver as I’ve seen. There was nothing wrong with that sheep at all.',
    topics: [{ ask: 'Can you read my future?', answer: 'Have you brought an animal? …No. Well, it’s got to be in something.' }],
  },
  'tarpeian-rock:lictor': { role: 'freedman', idle: 'guard', name: 'A lictor', greet: 'Don’t lean, please. I’ve had a man here all morning, trying to see if he could spit on the vegetable market. He’s hit it twice, and they’ve sent somebody up.' },

  // ---- the Asylum and the Arx
  'asylum:suppliant': {
    role: 'slave',
    idle: 'sitGround',
    name: 'A runaway',
    greet: 'Is this it? They said that if you got here you were safe. I’ve been sat on it since last night, and I don’t know where the edge is.',
    topics: [{ ask: 'Who’s after you?', answer: 'My master. He stands at the bottom of the steps and he shouts up that he isn’t angry. He’s been shouting it for an hour.' }],
  },
  'asylum:priest': { role: 'priest', idle: 'sweep', name: 'The keeper of the shrine', greet: 'I sweep it, and it all comes down again. It’s the trees. There’s a wood on that side, and a wood on this side, and they’re both sacred, so I can’t say anything.' },
  'asylum:benchW': { role: 'elderly', idle: 'sit', name: 'An old man', greet: 'I come up here in the afternoons, for the quiet. My wife comes up as well, for the quiet. That’s her, over there. We don’t wave.' },
  'temple-juno-moneta:arx-guard': { role: 'slave', idle: 'guard', name: 'Temple slave', greet: 'Get behind me. Slowly. The one on the left bit a praetor.' },
  'temple-juno-moneta:geese': {
    role: 'slave',
    idle: 'work',
    name: 'Keeper of the geese',
    greet: 'Don’t run! If you run, they run. They saved the city from the Gauls, and nobody’s been able to tell them anything since.',
    topics: [{ ask: 'What did they do?', answer: 'They made a noise, and the dogs didn’t. So once a year there’s a dog gets killed for it, and a goose goes round the city on a purple cushion. I have to lift him on. He knows what day it is.' }],
  },
  'auguraculum:augur': {
    role: 'priest',
    idle: 'stand',
    name: 'An augur',
    greet: 'That’s the sky, from that tree to that roof. I’ve just marked it out. Now nobody’s to move until there’s a bird. …That was one. You were in front of it.',
    topics: [{ ask: 'Does it matter which bird?', answer: 'It matters which side. The left’s good. It’s bad if you’re Greek. I had a pigeon this morning come straight down the middle, and it sat on me.' }],
  },
  'insula-aracoeli:insula-shopDoor*': SHOP.general,

  // ---- Sant'Omobono and the Porta Carmentalis
  'sant-omobono-temples:cake-seller': { role: 'plebeian-woman', idle: 'work', name: 'Cake seller', greet: 'Honey cakes for the goddess! They buy two, one for her and one for them, and then they go round the corner, and I hear her not getting one.' },
  'sant-omobono-temples:matron': { role: 'matron', idle: 'pray', name: 'A married lady', greet: 'You’re only allowed to put the wreath on her if you’ve been married once. I’ve been married once. My sister’s on her third, so she holds the ladder.' },
  'porta-carmentalis:superstitious': {
    role: 'plebeian-man',
    idle: 'stand',
    name: 'A careful man',
    greet: 'Not that arch! The left! Three hundred and six Fabii went out by the right-hand one, and they were all killed. My wife went through it this morning, to save time. I’m waiting to see.',
  },
  'porta-carmentalis:greens-seller': GREENS,
};

/** One of a list, by the number at the end of the spot's id (the first when it has none). */
const byNumber = (v: PersonDef | PersonDef[], spotId: string): PersonDef => (Array.isArray(v) ? v[Number(/(\d+)\D*$/.exec(spotId)?.[1] ?? 0) % v.length] : v);

/** The person (or group) for a spot, or null. */
export function personFor(lmId: string, spot: CapSpot): PersonDef | null {
  const key = `${lmId}:${spot.id}`;
  const exact = PEOPLE[key];
  if (exact) return byNumber(exact, spot.id);
  for (const [k, def] of Object.entries(PEOPLE)) {
    if (!k.endsWith('*') || !key.startsWith(k.slice(0, -1))) continue;
    // Shops in the Forum of Caesar: the money-changers, a cloth seller, a wine seller.
    if (k === 'forum-caesar:taberna-*' && spot.label && !/argentarius/i.test(spot.label)) return SHOP[/textile/.test(spot.label) ? 'textile' : 'wine'];
    if (k === 'insula-aracoeli:insula-shopDoor*' && spot.label && SHOP[spot.label]) return SHOP[spot.label];
    return byNumber(def, spot.id);
  }
  if (spot.kind === 'vendor' || spot.kind === 'stall') return { role: 'merchant', idle: 'stand', name: 'A trader', greet: 'Have a look. It’s free, looking. I’ve had nine looks today.' };
  if (spot.kind === 'npc') return { role: 'plebeian-man', idle: 'stand', name: spot.label ?? 'A Roman', greet: 'Yes?' };
  return null;
}

/** The k-th of a group, with their own name and words where they have them. */
function memberDef(def: PersonDef, k: number): PersonDef {
  const own = def.members?.[k];
  return own && Object.keys(own).length ? { ...def, topics: own.greet ? undefined : def.topics, ...own } : def;
}

const pick = <T>(v: T | T[], k: number): T => (Array.isArray(v) ? v[k % v.length] : v);

/**
 * Everyone at a landmark's spots (local space). A group stands in a loose arc round its spot, in
 * front of it, facing the way the spot faces; members of a seated group sit side by side.
 */
export function peopleAt(lmId: string, spots: readonly CapSpot[]): PersonPlace[] {
  const out: PersonPlace[] = [];
  for (const s of spots) {
    if (s.kind !== 'npc' && s.kind !== 'vendor' && s.kind !== 'stall' && !PEOPLE[`${lmId}:${s.id}`]) continue;
    const def = personFor(lmId, s);
    if (!def) continue;
    const n = def.n ?? 1;
    const h = s.heading ?? 0;
    const fx = Math.sin(h);
    const fz = Math.cos(h);
    for (let k = 0; k < n; k++) {
      const idle = pick(def.idle, k);
      let ax = 0;
      let az = 0;
      let hk = h;
      if (n > 1) {
        // Side by side for a seated row; an arc a step apart otherwise, each turned a little
        // towards the middle of the group.
        const t = k - (n - 1) / 2;
        const side = idle === 'sit' ? 0.75 * t : 0.95 * t;
        const fwd = idle === 'sit' ? 0 : 0.35 * Math.abs(t) - 0.3 * (k % 2);
        ax = -fz * side + fx * fwd;
        az = fx * side + fz * fwd;
        if (idle !== 'sit') hk = h - t * 0.35;
      }
      out.push({
        id: n > 1 ? `${s.id}:${k}` : s.id,
        position: s.position.clone().add(new THREE.Vector3(ax, 0, az)),
        heading: hk,
        role: pick(def.role, k),
        idle,
        def: memberDef(def, k),
      });
    }
  }
  return out;
}
