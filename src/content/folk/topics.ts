/**
 * What the people of Rome talk about in May 113, and how each kind of person answers
 * (docs/research/folk.md). Every unnamed NPC is offered a handful of these, picked by who they are
 * (persona.ts): who they are and what they do, a question or two about their own life, and one or
 * two about the city. The same question gets a different answer from a senator, a slave and a
 * beggar.
 *
 * Money in the lines: 1 denarius = 4 sestertii = 16 asses. A pound loaf is 2 asses, a cup of house
 * wine 1 as (Hedone's tavern at Pompeii: one as, two for the better, four for Falernian), a
 * labourer's day 3–4 sestertii, the client's sportula 100 quadrantes (6¼ sestertii, Martial), a
 * legionary's pay 1,200 sestertii a year, the grain dole five modii a month for citizens with a
 * token, freedom taxed at a twentieth of a slave's price (the vicesima libertatis).
 */
import { vary, type Persona } from './persona';

/** "born in Smyrna", "born a slave in this very house". */
function born(p: Persona): string {
  return p.origin.startsWith('born') ? p.origin : `born in ${p.origin.replace(/^here, in /, '')}`;
}

export type Group = 'elite' | 'plebs' | 'slave' | 'poor' | 'foreign' | 'rural' | 'soldier' | 'religious' | 'child' | 'reveler' | 'gladiator';

export function groupOf(p: Persona): Group {
  switch (p.status) {
    case 'elite':
      return 'elite';
    case 'slave':
      return 'slave';
    case 'poor':
      return 'poor';
    case 'foreign':
      return 'foreign';
    case 'rural':
      return 'rural';
    case 'soldier':
    case 'watch':
      return 'soldier';
    case 'religious':
    case 'vestal':
      return 'religious';
    case 'child':
      return 'child';
    case 'reveler':
      return 'reveler';
    case 'gladiator':
      return 'gladiator';
    default:
      return 'plebs';
  }
}

export interface TopicContext {
  hour: number;
  lemuria: boolean;
  /** The day before the Column's dedication. */
  columnEve: boolean;
}

export interface Topic {
  id: string;
  kind: 'self' | 'work' | 'life' | 'city';
  /** What the player asks. */
  ask: string | ((p: Persona) => string);
  /** Who can be asked this (default: everyone). */
  who?: (p: Persona, t: TopicContext) => boolean;
  answer: (p: Persona, t: TopicContext) => string;
}

/**
 * How an ordinary citizen talks, for as long as you stand there: it follows their mood, so that ten
 * people on one street are not one person ten times. Curt; won't stop; frightened; boasts, and
 * can't keep it up; bored; and plainly kind.
 */
export type Voice = 'curt' | 'talker' | 'scared' | 'boaster' | 'bored' | 'kind';
const VOICE: Record<Persona['mood'], Voice> = { grumpy: 'curt', gossip: 'talker', wary: 'scared', proud: 'boaster', weary: 'bored', cheerful: 'kind', pious: 'kind' };
export const voiceOf = (p: Persona): Voice => VOICE[p.mood];

type Lines = Partial<Record<Exclude<Group, 'plebs'>, readonly string[]>> & { plebs?: readonly string[] | Record<Voice, string>; all?: readonly string[] };

/** The line for this person's group (or the shared one), the same every time they say it. */
function by(p: Persona, key: string, lines: Lines): string {
  const own = lines[groupOf(p)] ?? lines.all ?? lines.plebs ?? ['…'];
  return Array.isArray(own) ? vary(p, key, own as readonly string[]) : (own as Record<Voice, string>)[voiceOf(p)];
}

const isG = (...gs: Group[]) => (p: Persona) => gs.includes(groupOf(p));
const notG = (...gs: Group[]) => (p: Persona) => !gs.includes(groupOf(p));

// ---------------------------------------------------------------- self

// How each group talks, so that a street is not one voice (docs/design/story-street-2026-12.md):
// the rich run on and talk to somebody else in the middle; slaves are quick and careful of blame;
// foreigners use whole polite sentences; country people compare it with home; soldiers ask and
// order; children say "and then"; the drunk exclaim. Ordinary citizens, the most of
// the street, have six voices between them (VOICE, below). Most answers are plain and are not jokes.

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

const WHO: Topic = {
  id: 'who',
  kind: 'self',
  ask: 'Who are you?',
  answer: (p) => {
    switch (p.status) {
      case 'elite':
        return vary(p, 'who', [
          `${p.name}. Now, don’t tell me, I know your face, it was at the Calpurnii, wasn’t it? With the oysters. How is your father?`,
          `${p.name}. ${p.female ? 'If it’s a petition, give it to the girl there, my husband sees them after dinner.' : 'If it’s about the road, my secretary has the papers, he’s the tall one. Do walk along with us.'}`,
          `${p.name}, and I’m so sorry, but we’re dreadfully late. Is that the litter? No, ours has the green curtains.`,
        ]);
      case 'slave':
        return vary(p, 'who', [
          `${p.name}. I’m ${p.tradeLabel}, at ${p.master}’s. Is it him you wanted? He’s just gone in.`,
          `${p.name}, ${p.tradeLabel}. I can’t be long, they’ll say I was standing about.`,
          `${p.name}. I was ${born(p)}, and I’m ${p.tradeLabel} for ${p.master} now.`,
        ]);
      case 'freed':
        return vary(p, 'who', [
          `${p.name}. All of it, if you don’t mind. I’m ${p.tradeLabel}, and I’m my own master, and I’ve been that since the week before Saturnalia.`,
          `They call me ${p.short}, but it’s ${p.name} if you’re writing it down. ${cap(p.tradeLabel)}.`,
          `${p.name}, ${p.tradeLabel}. I was with ${p.master} for twenty years, and we still send each other something at the Saturnalia.`,
        ]);
      case 'poor':
        return vary(p, 'who', [
          `${p.short}. I’m not in your way, am I? I can move along.`,
          `${p.short}. I’m here most days, on this side while there’s sun.`,
          `${p.short}. I had a trade, before.`,
        ]);
      case 'foreign':
        return vary(p, 'who', [
          `My name is ${p.name}, and I come from ${p.origin}. I am ${p.tradeLabel}. Please tell me if my Latin is not clear.`,
          `I am ${p.name}, but you may say ${p.female ? 'Prima' : 'Marcus'}, as my landlady does. I am ${p.tradeLabel}, from ${p.origin}.`,
          `${p.name}, ${p.tradeLabel}, at your service. I came from ${p.origin} for one summer, and it is now four years.`,
        ]);
      case 'rural':
        return vary(p, 'who', [
          p.trade === 'farmer' ? `${p.name}, from ${p.origin}. I come in with the vegetables, and I like to be on the road again by noon.` : `${p.name}, from ${p.origin}. I’m ${p.tradeLabel}. We’re stopping four nights, and then it’s home.`,
          `${p.short}, from ${p.origin}. You haven’t seen my cousin, have you? He’s got a brown cloak on, and he said he’d be by the fountain.`,
        ]);
      case 'soldier':
      case 'watch':
        return vary(p, 'who', [
          `${p.name}, ${p.tradeLabel}. Something to report? Where was it, and who saw it?`,
          `${p.short}. I’m ${p.tradeLabel}. ${p.status === 'watch' ? 'On again at dusk.' : 'Twelve years in, eight to go.'}`,
        ]);
      case 'vestal':
        return 'The lady doesn’t stop in the street, I’m afraid. If there’s a message I can take it in for her.';
      case 'religious':
        return vary(p, 'who', [`${p.name}. I’m at the temple. If it’s about a vow, come round to the side door after the sacrifice, and bring whatever it was you promised.`, `${p.name}. I serve the god, as my father did, and his uncle before him.`]);
      case 'child':
        return vary(p, 'who', [`I’m ${p.name} and I’m seven and I’m nearly eight, and that’s my house, the one with the pot.`, `${p.name}. I’m not supposed to talk to people. What’s your name?`]);
      case 'elder':
        return vary(p, 'who', [
          `${p.name}. I was ${born(p)}, when Claudius was emperor, and I’ve lived round here ever since.`,
          `${p.name}. ${p.trade === 'veteran' ? 'I was twenty-five years in the Fifth. My daughter has me now.' : 'I’ve given up work. It was my hands. My daughter has me now.'}`,
        ]);
      case 'reveler':
        return vary(p, 'who', [`${p.short}! I’m ${p.short}! And this is… where’s he gone? He was here! He’s my best friend!`, `${p.name}, at your service, and I’m going home, I promised her I’d go straight home!`]);
      case 'gladiator':
        return vary(p, 'who', [`${p.name}, from the school. I’ve got to be back in by the trumpet.`, `${p.name}, from the Ludus. I’ve been on twice. I won the second one.`]);
      default:
        switch (voiceOf(p)) {
          case 'curt':
            return `${p.short}. ${cap(p.tradeLabel)}. Why?`;
          case 'talker':
            return `${p.name}! I’m ${p.tradeLabel}, I live ${p.home}, and I know everybody, only I don’t know you! Who are you stopping with?`;
          case 'scared':
            return `${p.short}. I’m ${p.tradeLabel}. You can ask anybody. …I’d sooner you didn’t ask them, though.`;
          case 'boaster':
            return `${p.name}. You’ll have heard the name. I’m ${p.tradeLabel}, and I’ve done work for the palace. …Near the palace.`;
          case 'bored':
            return `${p.short}. I’m ${p.tradeLabel}. That’s all there is, really.`;
          default:
            return vary(p, 'who', [
              `${p.name}. I’m ${p.tradeLabel}, and I live ${p.home}.`,
              `${p.name}, ${p.tradeLabel}. Have we met? You’re not Tertia’s boy’s friend, are you, the one who went to Capua?`,
            ]);
        }
    }
  },
};

const FAMILY: Topic = {
  id: 'family',
  kind: 'self',
  ask: 'Do you have family?',
  who: (p) => !!p.family,
  answer: (p) =>
    groupOf(p) === 'elite'
      ? vary(p, 'fam', ['Two sons in the courts, and a daughter in Verona, who has married a man with marshes. Do you know Verona? You must know the Pomponii.', 'Oh, a great many of us. My aunt keeps the list. We’re all to be at Tibur in June, and I can’t think where she means to put everybody.'])
      : `${cap(p.family)}.`,
};

const HOME_SAY: Record<Voice, string> = {
  curt: 'It’s dear.',
  talker: 'Next door keeps a cock, and the man over us has written to the landlord about it, and I have to read them each other’s letters!',
  scared: 'If the landlord’s man asks, you haven’t seen me. It’s only till the Ides.',
  boaster: 'It’s very large. …It’s a large building.',
  bored: 'It’s got a window. You can see a wall.',
  kind: 'It’s noisy, but they’re nice people.',
};

const HOME: Topic = {
  id: 'home',
  kind: 'self',
  ask: 'Where do you live?',
  who: notG('religious'),
  answer: (p) => {
    const h = `${cap(p.home)}.`;
    switch (groupOf(p)) {
      case 'plebs':
        return `${h} ${HOME_SAY[voiceOf(p)]}`;
      case 'reveler':
        return `${h} I’ve got a key! I had a key!`;
      case 'elite':
        return `${h} ${vary(p, 'home', ['You must come and see the fish ponds, when they’ve found out what is wrong with the fish.', 'We’ve had the builders in since last spring, and I have dined in four different rooms.'])}`;
      case 'slave':
        return `${h} ${vary(p, 'home', ['It’s dry.', 'There’s four of us in there.', 'I don’t mind it.'])}`;
      case 'poor':
        return `${h} ${vary(p, 'home', ['It’s all right till November.', 'You have to get there early for a place.'])}`;
      default:
        return h;
    }
  },
};

// ---------------------------------------------------------------- work

const WORK_LINES: Record<string, readonly string[]> = {
  pistor: ['Bread. I light the oven before the second watch, and it’s all gone by the time most people are up. Two asses a loaf.', 'I bake. White and brown, and I’ll do your own dough for you if you put a mark on it.'],
  tonsor: ['Hair and beards. Sit down, if you like. There’s two in front of you, but he only wants the back done, and he’s asleep.', 'I’m a barber, so I’m on my feet all day, and I hear about everybody’s brother-in-law.'],
  fullo: ['I tread the washing. That vat first, then that one, and then it’s rinsed, and it goes up on the roof if it’s dry out.', 'Togas, mostly. They want them back white by the next market day, and they all want them on the same day.'],
  librarius: ['I sell books. Those are new, those have been read, and the box on the floor got wet, so you can have anything in there for an as.', 'Books. Were you looking for anything? The poets are on the left.'],
  sutor: ['Shoes. I make them, but it’s mostly mending. Lift your foot up. Yes, that’ll want doing before the winter.', 'I’m a cobbler. New soles are two sesterces, and you can wait, if you don’t mind sitting there with one shoe on.'],
  thermopolium: ['Hot dinners. They can’t have a fire upstairs, you see, so they come down to me. It’s lentils today, or there’s chickpeas.', 'I keep the counter. Mind, that pot’s hot. What’ll you have?'],
  vinarius: ['I sell wine by the jug. There’s Campanian, there’s Sabine, and there’s a Spanish one that’s very reasonable.', 'Wine. It comes up on the barges from Ostia, and we get it in through that hatch, and it’s a job, I can tell you.'],
  caseus: ['Cheese. We smoke it out at the back, over straw. You can try a bit.'],
  lanius: ['I’m a butcher. It’s pork, mostly. There’s beef when there’s been a sacrifice. Do you want that boned?'],
  piscator: ['Fish. It comes up from Ostia overnight. The mullet’s good. I wouldn’t have the eel today, not between ourselves.'],
  balneator: ['I’m at the baths. I take the money and I mind the towels. It’s a quadrans, and we’re open from the eighth hour.'],
  magister: ['I teach the boys their letters, from before it’s light until noon. Sit up, Lucius. And then sums, until they have had enough, and then I go on a little longer.'],
  scriba: ['I write things out for people. Letters, wills, complaints to the landlord. It’s a sesterce a page, and I’ll read it back to you.'],
  margaritarius: ['Pearls. These came from the Red Sea, by way of Alexandria. Would you like to see one in the light?'],
  piperarius: ['Pepper, ginger, cinnamon. It’s all come from India, and it’s all been paid for at every port on the way, which is why it’s that price.'],
  saepta: ['Furniture, bronzes, good tableware. That one’s citrus wood. Please don’t put your cup on it.'],
  nauta: ['I’m off the ships, at Misenum. They keep a hundred of us up here for the awnings, at the amphitheatre. It’s ropes, same as at sea.'],
  libelli: ['I sell the lists on show days, with all the pairs on. And cushions. The rest of the time it’s just the cushions.'],
  botularius: ['Sausages. I’ve got the one tray, and I go round by the baths about the ninth hour, when they come out.'],
  frumentum: ['I check the tokens for the grain. Five measures a month each. You need your own token, on your own day, at your own window.'],
  haruspex: ['I read the livers, at the sacrifices. There are sixteen parts to it, and each part belongs to a different god. It takes about ten years to learn.'],
  tibicen: ['I play the pipes at the sacrifices, so nobody hears anything unlucky. I’ve got two tomorrow, and then a funeral.'],
  ostiarius: ['I’m on the door. I ask the name, and I go in, and I come back and say he’s not at home.'],
  portitor: ['Customs. Two and a half in the hundred, on anything you’re bringing in to sell. Have you got anything to declare?'],
  sortilega: ['I tell fortunes, my dear, palms and lots, and I’ve got a feeling about you, I had it when you came round the corner. Is there a dark man?'],
  argentarius: ['I change money. Greek, Egyptian, old silver. I weigh it, and I give you the weight in ours, less my bit.'],
  factio: ['I’m with the Greens! I do the flags, and I hold a horse if they’re short. It’s not a trade, exactly. My mother says that as well.'],
  smith: ['I’m a smith. It’s nails, nearly all of it, for the emperor’s builders. I do hinges as well, if you’ve a door wants hanging.'],
  carpenter: ['Carpenter. It’s been scaffolding this year. There’s roofs to do after that, so I can’t complain.'],
  mason: ['I cut stone, for the emperor’s works. I was two years on the Column. We’re on the paving now.'],
  potter: ['I make pots. The clay comes up the river, and I throw all morning and fire at night.'],
  tanner: ['I tan hides, across the river. It’s good work, but you do have to wash.'],
  dyer: ['I dye cloth. This is madder, on my hands. It’ll be woad after the Ides, and then I’m blue to the elbow till July.'],
  lampmaker: ['Lamps. It’s a mould, look, top and bottom, and you press them together. An as for a plain one, and two with a picture.'],
  oil: ['Oil. There’s cooking oil, and lamp oil, and a nice one for the baths. That’s from Spain. Have you brought a jar?'],
  wine: ['I sell wine, by the jar or the jug. You can taste it first. Most people do.'],
  cloth: ['Cloth. That’s wool, from Tarentum, feel the weight of that, and that’s linen, and if it’s for a tunic you’ll want four cubits, or five for him.'],
  fruit: ['Fruit. It’s cherries just now, and the first figs. I’m up at the market before it’s light.'],
  pottery: ['Dishes and lamps. The red ware’s from Gaul, it comes packed in straw. They’re stronger than they look.'],
  perfume: ['Scent. Rose, lily, a little nard. Give me your wrist. No, don’t rub it, let it dry, and tell me in an hour.'],
  merchant: ['I buy off the barges and sell up here. It was sponges last month, and it’s rope now.'],
  weaver: ['I weave, at home. I do about a hand’s breadth in a day, if the light’s good and nobody wants feeding.'],
  midwife: ['I’m a midwife. I’ve been up since midnight with one on the Argiletum. It’s a girl. They’re both asleep.'],
  seamstress: ['Sewing. Hems and patches, mostly, and I let things out after the Saturnalia.'],
  laundress: ['I take in washing. I’ve got my own place at the fountain, as long as I’m there first.'],
  nurse: ['I nurse other people’s babies. I’ve got one of my own as well, so there’s two of them at me. She’s good. He isn’t.'],
  barmaid: ['I work in a tavern, down there. I pour, I wash up, I put them out at the end.'],
  greens: ['Cabbages and leeks, and beans when there are beans. My husband grows them, out past the wall, and I bring them in.'],
  porter: ['I’m a porter. I’ve got to get this up to the fourth floor, and I’ve got to go back for the other one.', 'I carry. Oil today, it was tiles yesterday.'],
  stevedore: ['I unload the barges, at the wharf. Three sesterces a day, if there’s a barge.', 'I’m on the wharf. It’s been grain since the Kalends, and it gets in your ears.'],
  litter: ['I’m on the litter. There’s eight of us. I’m at the back, on the left.'],
  water: ['I take water up for people. An as a jar. It’s the stairs you’re paying for.'],
  pedisequus: ['I go out with him, and carry what wants carrying. I’ve got his other shoes here, in case.'],
  ornatrix: ['I do my mistress’s hair. It takes about three hours, with the frame, and then she can’t lie down.'],
  cook: ['I cook. It was going to be nine for dinner, and now they’ve sent to say fourteen, so I can’t stop, I’ve got to find some more fish.'],
  copyist: ['I copy books. There’s one reads it out, and ten of us write it down.'],
  clerk: ['I do the accounts, for a man at the wharves. In on that side, out on this side, and every quarter day we stay till it matches.'],
  dole: ['There’s not much on. I get my grain, and I do a day here and there, carrying, or I hold a ladder.', 'This and that. I was on the roads till March.'],
  client: ['I’ve got a patron, up on the Esquiline. I go round every morning to say good day, and he gives me my six sesterces, and then I walk along behind him till noon.'],
  carter: ['I drive a cart. It’s all night work, they don’t have us in by day. It’s stone, mostly.'],
  farmer: ['I grow vegetables. I load up at midnight, and I’m here by light, and I’m sold out by the fourth hour if it’s a good day.'],
  tutor: ['I teach Greek, to the two sons of a senator. The elder one is very willing. The younger one is under the table.'],
  doctor: ['I am a doctor. I trained in the Greek manner, for six years. Do you have a pain? Please show me where it is.'],
  astrologer: ['I read the stars. I must have the day of your birth, and the hour, and it is better if it is not a guess.'],
  trader: ['I buy and I sell. At present I am waiting for some bales, which I am told will arrive tomorrow. I was told this also yesterday.'],
  pilgrim: ['We’ve come up to see it all. We did the Capitol this morning, and my wife wants to do the big temples before her feet go.'],
  courier: ['I carry letters, for a merchant’s house. I’ve got one here for the Vicus Longus. It is this way, is it?'],
  senator: ['I sit in the Senate, for my sins, and this morning it was grain, and I understand that tomorrow it is to be grain again, unless old Priscus gets up, in which case it will be Germany.'],
  matron: ['I’ve sixty people to see fed and a dinner on the Ides. Not that basket, Chloe, the other one. I’m so sorry. What did you ask me?'],
  priest: ['I’m at the temple. I open the doors, I see to the fire and the wood, I write down the vows, and I have to be very careful about who has washed.'],
  vestal: ['She has the care of the fire. There are six of them, and they take it in turns, day and night.'],
  soldier: ['We keep the streets clear and we keep them quiet. Is that your bag? Then pick it up.'],
  vigil: ['I’m on the night watch. We go round, we look at braziers, we knock people up. Have you got water on your landing?'],
  beggar: ['I sit here, and some people are kind.'],
  child: ['I fetch the water and then I mind my sister and then I’m allowed out, but I’ve got to stay where the shop can see me.'],
  veteran: ['I was a soldier, twenty-five years. Now I go for the bread in the mornings, and I sit here.'],
  gladiator: ['I train. It’s the post in the morning, and sparring, and then it’s barley and beans and bed.'],
  idler: ['Nothing just now. I’ve got a game at noon, on the steps. Do you play?'],
  reveler: ['Work? Tomorrow! I’ve got to be up at dawn tomorrow! Don’t remind me!'],
};

const WORK: Topic = {
  id: 'work',
  kind: 'work',
  ask: (p) => (groupOf(p) === 'child' ? 'What do you do all day?' : groupOf(p) === 'poor' ? 'How do you get by?' : 'What do you do?'),
  answer: (p) => vary(p, 'work', WORK_LINES[p.trade] ?? WORK_LINES.dole),
};

// ---------------------------------------------------------------- life (by kind of person)

const LIFE: Topic[] = [
  // ---- slaves
  {
    id: 'freedom',
    kind: 'life',
    ask: 'Will you ever be free?',
    who: isG('slave'),
    answer: (p) =>
      vary(p, 'freedom', [
        'I hope so. I’ve got four hundred put by, and he wants two thousand. He keeps it for me.',
        'He said when I’m thirty. I was thirty in March, and I haven’t liked to bring it up. If I ask on the wrong day, that’s that.',
        'It’s in his will, he says. Please don’t ask me that where people can hear, it sounds as if I’m waiting.',
        'One of ours was freed at the Saturnalia. He’s got a shop now, on the Argiletum, and he came round and brought us all a cake.',
      ]),
  },
  {
    id: 'master',
    kind: 'life',
    ask: 'What is your master like?',
    who: isG('slave'),
    answer: (p) =>
      vary(p, 'master', [
        'He’s all right, if he’s slept. You find out early, and then you tell the others.',
        'He’s fair. He knows all our names. We get wine on feast days.',
        'I’d rather not say. It gets back, and then it’s me that said it.',
        'It’s the mistress who runs the house. He’s mostly at his books, and we go past quietly.',
      ]),
  },
  // ---- the freed
  {
    id: 'wasSlave',
    kind: 'life',
    ask: 'Were you a slave once?',
    who: (p) => p.status === 'freed',
    answer: (p) =>
      vary(p, 'wasSlave', [
        'Twenty years. He freed me in his will. I still go round to the son in the mornings, because it’s right, and I take him a melon.',
        'I was, and I bought myself out, eighteen hundred sesterces, and I’ve got the paper to prove it, and nobody gave me any of it. Who told you to ask me that?',
        'Yes. My boy wasn’t, though. He was born free, on the second of June, at about breakfast time.',
      ]),
  },
  // ---- the plebs
  {
    id: 'dole',
    kind: 'life',
    ask: 'Do you get the grain dole?',
    who: (p) => groupOf(p) === 'plebs' && !p.female,
    answer: (p) =>
      by(p, 'dole', {
        plebs: {
          curt: 'Yes. Five measures. I carry it home myself.',
          talker: 'I did, but I lost my token, and I’ve been to three different windows about it, and they all say it’s one of the others!',
          scared: 'I do, and it’s all in order! It’s my own name on it! Why, are they checking?',
          boaster: 'Me? I don’t need it! I only go to keep my name on the list. …It’s gone by the twentieth.',
          bored: 'Once a month. You stand there till noon, and they give you a sack, and you go home.',
          kind: 'Yes, and we’d be in trouble without it, with the children. The baker does it for us for a share.',
        },
      }),
  },
  {
    id: 'patron',
    kind: 'life',
    ask: 'Do you have a patron?',
    who: (p) => groupOf(p) === 'plebs' && (p.trade === 'client' || p.trade === 'dole' || p.trade === 'clerk'),
    answer: (p) =>
      vary(p, 'patron', [
        'I do, on the Esquiline. There’s sixty of us, and we’re there before it’s light, and it’s a long time to stand if it’s raining.',
        'Yes, and a good one. He got my brother off, when there was that business about the wall.',
        'I had one, but he died, and the son cut the list down. I’m asking about.',
      ]),
  },
  // ---- the poor
  {
    id: 'fall',
    kind: 'life',
    ask: 'How did you come to this?',
    who: isG('poor'),
    answer: (p) =>
      vary(p, 'fall', [
        'There was a fire. We got out. My tools didn’t.',
        'I borrowed fifty, and then I borrowed seventy to pay back the fifty. It went on like that for a few years.',
        'I came off a scaffold, up at the baths. It’s the leg. I can’t kneel, and it’s all kneeling, my trade.',
        'My wife died, and I stopped going in to work. I don’t know. I’d meant to go back.',
      ]),
  },
  {
    id: 'charity',
    kind: 'life',
    ask: 'Do people help you?',
    who: isG('poor'),
    answer: (p) =>
      vary(p, 'charity', [
        'Some do. There’s a woman on that corner who brings soup when it’s cold.',
        'More on feast days. And after a funeral, people are kind after a funeral.',
        'The baker gives me yesterday’s. He’s a good man. Don’t tell him I said, or they’ll all come.',
      ]),
  },
  // ---- the elite
  {
    id: 'senate',
    kind: 'life',
    ask: 'What is happening in the Senate?',
    who: (p) => groupOf(p) === 'elite',
    answer: (p) =>
      vary(p, 'senate', [
        'We’re voting thanks to Caesar, and somebody has proposed making it warmer, so there’s to be a second vote on how much. Are you coming in? No, of course, you can’t.',
        'There’s a governor on trial for robbing his province, and it’s too awkward for words, because everybody has dined with him. We had the turbot. Is that my man? Tell him I’m here.',
        'The war, and who’s to pay for it, and who’s to go. My cousin wants to go. I said, my dear Gaius, at your age, with your chest?',
      ]),
  },
  {
    id: 'elitecity',
    kind: 'life',
    ask: 'What do you think of the city?',
    who: (p) => groupOf(p) === 'elite',
    answer: (p) =>
      vary(p, 'elitecity', [
        'It’s so full now, isn’t it? One used to be able to get across the Forum in no time at all. Mind that man, he’s got a ladder.',
        'We go to Tibur in June, for the air, and we come back when it rains. You should, you know. Haven’t you people at Tibur?',
        'I like what Caesar has done with that hill. My wife’s family had some of it, and they were paid extremely well.',
      ]),
  },
  // ---- foreigners
  {
    id: 'whyRome',
    kind: 'life',
    ask: 'What brought you to Rome?',
    who: isG('foreign'),
    answer: (p) =>
      vary(p, 'whyRome', [
        'The work is better paid here. I send some of it home to my mother, every month, with a man I trust.',
        'My cousin wrote to me that he had a large house in Rome. It is true that the house is large. He has a room in it, and now I am also in the room.',
        'I was travelling to Spain, and I became ill at Ostia, and the people there were very kind to me. So I have stayed.',
      ]),
  },
  {
    id: 'romans',
    kind: 'life',
    ask: 'How do the Romans treat you?',
    who: isG('foreign'),
    answer: (p) =>
      vary(p, 'romans', [
        'Well, thank you. They speak to me very loudly, so that I will understand, and I do not like to tell them that I understood the first time.',
        'Some are friendly and some are not. I think that is so in every city.',
        'My neighbours were cold for a year, and then I helped to carry a bed upstairs, and since then I am invited to everything.',
      ]),
  },
  // ---- the countryside
  {
    id: 'harvest',
    kind: 'life',
    ask: 'How is the harvest?',
    who: isG('rural'),
    answer: (p) =>
      vary(p, 'harvest', [
        'It’ll be all right if it stays dry till July. The barley’s well on.',
        'The vines have done well, and we’ve lost most of the beans. It was a black sort of fly. Have you had it here? No, I suppose you wouldn’t.',
        'We had a frost in March, and my father sat up with the pear trees, with little fires, four nights. We’ll have pears.',
      ]),
  },
  {
    id: 'cityFolk',
    kind: 'life',
    ask: 'What do you make of the city?',
    who: isG('rural'),
    answer: (p) =>
      vary(p, 'cityFolk', [
        'I started off saying good morning to everybody, the way you would at home, and I’d only got as far as the bridge and my throat had gone.',
        'It’s a lot to pay for a bed. We’ve got four beds at home and nobody in two of them.',
        'It’s very fine. I couldn’t live here. There’s nowhere to put anything down.',
      ]),
  },
  // ---- soldiers and the watch
  {
    id: 'served',
    kind: 'life',
    ask: 'Where have you served?',
    who: isG('soldier'),
    answer: (p) =>
      p.status === 'watch'
        ? vary(p, 'served', ['Just here. Four years. Two more, and I get my citizenship.', 'This district and the one next to it. Why, have you seen smoke? Where?'])
        : vary(p, 'served', ['Dacia, both times. First Italica, second cohort. Who’s asking?', 'On the Rhine, nine years, and then they posted me here. Mind the kerb, there’s a cart.']),
  },
  {
    id: 'parthiaSoldier',
    kind: 'life',
    ask: 'Will you go east to the war?',
    who: (p) => p.status === 'soldier',
    answer: (p) =>
      vary(p, 'parthiaSoldier', [
        'Not us. City cohorts stop in the city. I put in for a transfer, and I haven’t told my wife that, so keep it down.',
        'If we’re sent, we go. Nobody’s told us anything, and if you hear something, come and tell me.',
      ]),
  },
  // ---- priests
  {
    id: 'omens',
    kind: 'life',
    ask: 'What do the omens say?',
    who: isG('religious'),
    answer: (p) =>
      vary(p, 'omens', [
        'They were favourable this morning, at the second sheep. The first sheep was not clear, so it does not count, and we washed everything and began again.',
        'You would have to ask the augurs, it is quite a separate college. I may only tell you that the sacred chickens have eaten.',
        'All quiet, I’m glad to say. If you have seen something yourself, you must report it before noon, and say which hand it was on.',
      ]),
  },
  // ---- children
  {
    id: 'play',
    kind: 'life',
    ask: 'What are you playing?',
    who: isG('child'),
    answer: (p) =>
      vary(p, 'play', [
        'Nuts! You put three like that and one on top and you’ve got to knock it down from here, and I’ve got thirty, and he’s only got six!',
        'Knucklebones. Do you want a go? You throw them up and you’ve got to catch them on the back, like that. No, like that!',
        'Gladiators! I’m the one with the net and he’s dead but he keeps talking!',
        'We’re following that lady, and we’ve been following her since the fountain, and she doesn’t know!',
      ]),
  },
  {
    id: 'school',
    kind: 'life',
    ask: 'Do you go to school?',
    who: isG('child'),
    answer: (p) =>
      vary(p, 'school', [
        'Yes, and it’s dark when we go and we have to take our own lamp, and Quintus set fire to his tablet.',
        'I did but I’ve finished. I can write my name and “goat”.',
        'When Father’s paid. Twelve twelves are a hundred and forty-four! Ask me another one! Not a seven.',
      ]),
  },
  // ---- elders
  {
    id: 'oldDays',
    kind: 'life',
    ask: 'What was Rome like when you were young?',
    who: (p) => p.status === 'elder',
    answer: (p) =>
      vary(p, 'oldDays', [
        'I was small when we had the great fire. My mother put me up on a cart with the chickens, and we went out along the Appian Way, and we slept in a tomb, all of us, until it stopped.',
        'There were four emperors in the one year, when I was a lad. We kept the shutters up and my father went out for bread at night. You didn’t ask who was who.',
        'I went when they opened the amphitheatre. I was with my wife, before she was my wife. There was a hundred days of it, and we went to nine.',
        'That was all a lake, where the amphitheatre is. Nero’s lake. We used to climb over the wall, my brother and me, and try to hit the swans.',
      ]),
  },
  // ---- revelers
  {
    id: 'bestWine',
    kind: 'life',
    ask: 'Where’s the best wine?',
    who: isG('reveler'),
    answer: (p) =>
      vary(p, 'bestWine', [
        'There’s a place! It’s just down there, it’s got a door! Come on, I’ll show you! It was there earlier!',
        'The Silver Pig, on the Vicus Tuscus! She’s lovely, she’s a lovely woman, and she’s got my hat!',
        'Oh, all of it! It’s all lovely! Do you want this one? I can’t finish this one!',
      ]),
  },
  // ---- gladiators
  {
    id: 'death',
    kind: 'life',
    ask: 'Are you afraid of dying?',
    who: isG('gladiator'),
    answer: (p) =>
      vary(p, 'death', [
        'Not once it’s started. It’s before. There’s a bench, and you can hear the pair in front of you.',
        'Most of us don’t die, you know. We cost too much. It’s knees that finish you.',
        'I’d rather you didn’t ask me that. I’m on in nine days.',
      ]),
  },
];

// ---------------------------------------------------------------- the city (anyone, in their own voice)

const CITY: Topic[] = [
  {
    id: 'prices',
    kind: 'city',
    ask: 'How are prices?',
    who: notG('child', 'religious'),
    answer: (p) =>
      by(p, 'prices', {
        plebs: {
          curt: 'Up. What did you think?',
          talker: 'Up, up, up, and he says it’s the war, and what have leeks got to do with Parthia? They’re from Aricia! And the man on the corner’s put his up as well, and he grows them on the roof!',
          scared: 'I paid for this! I did! He didn’t give me anything to say so, but you can go and ask him! It was four asses!',
          boaster: 'I never pay what they ask. I walk away, and they call me back. …They’re a bit slow calling, today.',
          bored: 'Bread’s two asses. It’s always two asses.',
          kind: 'Not so bad, now that the grain’s come in. Try the Holitorium if it’s greens you want. Go late on, when they’re packing up.',
        },
        slave: ['I’ve been given ten for fish, and it’s twelve everywhere. I’ve been round twice, and I’ll have to go back and say so.', 'High. I have to bring back the change and say what each thing was.'],
        poor: ['I don’t buy much. Bread’s two asses. He’ll do me a half.'],
        elite: ['My steward says they’re shocking. He comes in with a list, and I say, is it as bad as last year, and he says it’s worse, and I sign it.', 'What does one pay for a loaf now? As much as that? Marcus, did you know it was as much as that?'],
        foreign: ['For the same thing I am told three prices, and I have learned to wait until somebody else asks.'],
        rural: ['Dear, if you’re buying. I paid an as for a drink of milk, and it was goat’s, and I’ve got goats.'],
        soldier: ['Too high. It’s twelve hundred a year, and they stop the boots out of it, and the food, and the burial club.'],
        reveler: ['An as a cup! It’s nothing! It’s nothing, and you have another one!'],
        gladiator: ['We’re fed, so I don’t see much of it. I bought a pear last week.'],
      }),
  },
  {
    id: 'column',
    kind: 'city',
    ask: 'What do you think of the Column?',
    answer: (p, t) =>
      by(p, 'column', {
        plebs: {
          curt: 'Tall. I had a room where that is.',
          talker: 'Have you found the mule? You go twice round, and it’s over the boats, next to a man being sick, and it’s our mule! It’s got his ears! You go and look, and come back and tell me that it isn’t!',
          scared: 'It’s very nice! I’ve nothing against it! …Does it look straight to you? It’s only that I have to walk past it.',
          boaster: 'I’m on it, you know. Half-way up, third from the left, with a shield in front of his face. …That’s me. Behind the shield.',
          bored: 'I’ve seen it. It goes round and round, and it’s all Dacians.',
          kind: `I like it. You have to keep walking round to follow it, though, and I got giddy at the second bridge.${t.columnEve ? ' Tomorrow the emperor dedicates it. Get there while it’s dark, if you want a place.' : ''}`,
        },
        slave: ['I helped haul one of the drums. Eight days, for the one. It’s the fourth from the bottom, that one.', 'I’ve not been. It’s not on the way to anything I get sent for.'],
        poor: ['It’s good for shade. You move round with it.'],
        elite: ['Oh, very fine. My cousin is on it, about half-way, with a scroll, and he has written to them about his nose.', 'I’m told one ought to see it from the library roof. Have you been up? Somebody was going to arrange it for us.'],
        foreign: ['It is beautiful work. I went to see it with a friend who is from Dacia, and we did not stay very long.'],
        rural: ['I got as far as the boats and then I had to sit down. It’s all so small, up there. Can the emperor see it from his house?'],
        soldier: ['It’s mostly us building camps. That’s right, too. Have you seen the one with the pegs?'],
        religious: [t.columnEve ? 'The rite is in the morning, at first light, and there is an ox to be washed, and its horns to be done, and nobody has yet told me where it is.' : 'It was all done correctly, I am glad to say. There was one small matter with a ladle, and we began that part again.'],
        child: ['There’s stairs inside and I asked the man if I could go up and he said no and I asked him again and he said no!'],
        reveler: ['It’s so tall! Look at it! Is it moving? It’s moving!'],
        gladiator: ['There’ll be games for it, so they’ve had us all measured for new straps.'],
      }),
  },
  {
    id: 'parthia',
    kind: 'city',
    ask: 'Is there going to be a war?',
    who: notG('child'),
    answer: (p) =>
      by(p, 'parthia', {
        plebs: {
          curt: 'Yes. They’re buying mules.',
          talker: 'They’ve opened the doors of Janus, and it’s all about who’s to be king of Armenia, and there’s nobody on our stairs can tell me where Armenia is, and we’ve got a man who’s been to Egypt!',
          scared: 'Don’t! My boy’s seventeen. Every time a soldier goes past he stands up straight, and I pull him down again.',
          boaster: 'I’d go tomorrow! They came round for names, and I’d have been the first, only I was out. …I was on the roof.',
          bored: 'There’s always one on. They shout about it for a month, and then it’s a long way off.',
          kind: 'So they say. We’re giving a supper on our street, for the ones who are going. They’re only lads.',
        },
        slave: ['My master’s going, and he’s taking twelve of us. He hasn’t said who yet. Nobody likes to be seen doing nothing, just now.'],
        poor: ['There’s a lot of lads about with new boots. One of them gave me two asses this morning.'],
        elite: ['It’s Armenia, you see, it’s always Armenia, and Caesar means to go himself, and he’s sixty, and we all say how well he looks. He does look well. Doesn’t he look well?'],
        foreign: ['I hope that there will not be. My brother is a trader on the other side, and we have had no letter since the winter.'],
        rural: ['They came round for the mules. They paid for them. They took my boy’s name down while they were there, and he’s pleased as anything.'],
        soldier: ['Who told you that? …Yes. Probably.'],
        religious: ['The doors of Janus have been opened, with the proper words. They stick, and it needed four of us, but the words were quite correct.'],
        reveler: ['Don’t! Don’t say that! My cousin’s going! He’s only little!'],
        gladiator: ['If there is, they’ll send us prisoners. Then you’ve got to teach them everything, and they don’t know what you’re saying.'],
      }),
  },
  {
    id: 'emperor',
    kind: 'city',
    ask: 'What do you think of Caesar?',
    who: notG('child'),
    answer: (p) =>
      by(p, 'emperor', {
        plebs: {
          curt: 'Better than Domitian.',
          talker: 'I’ve seen him twice! Once he was as near as that door, and he looked straight at me, and I had my mouth full! I’ve told everybody that he nodded. I think he did nod!',
          scared: 'I’ve no complaints! None at all! Why, who are you with?',
          boaster: 'We’ve spoken. He said, “Excuse me.” …I was in front of a door.',
          bored: 'He’s all right. You get a day off when he comes back from somewhere.',
          kind: 'He’s been good for us. There’s the baths, and the water, and there’s been work.',
        },
        slave: ['I’ve nothing to say about him. I’ve never said anything about him.', 'Which one? …Oh, the emperor. I thought you meant ours.'],
        poor: ['He looks after the children, in the country towns. I think that’s right.'],
        elite: ['He got up when I came into the room. An emperor! I didn’t know where to put myself, I said something about the weather. You can’t imagine what it was like before, you’re too young.', 'We’re all extremely fond of him. He eats very plainly, you know. One goes home and has dinner.'],
        foreign: ['He has built a proper harbour at Ostia. Before that my uncle lost two ships within sight of the beach.'],
        rural: ['He’s from Spain, did you know that? My grandfather would never have had it. A Spaniard! And he’s the best we’ve had.'],
        soldier: ['He marched on foot with us, in Dacia. All the way. He knew the names of the centurions.'],
        religious: ['We pray for him every morning, by all his names, in the right order. There are now nine, and one must not take a breath before the seventh.'],
        reveler: ['He’s lovely! Here’s to him! Has anyone got a cup?'],
        gladiator: ['He gave a hundred and twenty-three days, after Dacia. I knew a lot of the men on that.'],
      }),
  },
  {
    id: 'heir',
    kind: 'city',
    ask: 'Who will rule after Trajan?',
    who: notG('child', 'religious'),
    answer: (p) =>
      by(p, 'heir', {
        plebs: {
          curt: 'Don’t know. Don’t ask.',
          talker: 'It’s Hadrian, and don’t tell anybody. Only I’ve also been told that it’s Servianus, and I’ve been told that it’s Neratius, and it was all in confidence, and it was all the same barber!',
          scared: 'You can’t go asking that! Not out here! He’s very well, everybody says he’s very well!',
          boaster: 'I know who it is. I’ve been told, and I can’t say. …It’s got an H in it. Or it may have been an N.',
          bored: 'Somebody. They’ll change the head on the coins, and it’ll still be two asses for a loaf.',
          kind: 'I don’t think he’s said. I hope we don’t need to know for a long time.',
        },
        slave: ['Please, I can’t be heard talking about that.'],
        poor: ['I couldn’t tell you. They generally give something out, the first day.'],
        elite: ['My dear, one doesn’t. Now, look, there’s Servianus, over there, and I had Hadrian’s wife to dinner on the Nones, so do let’s talk about something else. How is your father?'],
        foreign: ['In the East we hope that it will be Hadrian. He has visited our city, and he was very interested in the drains.'],
        rural: ['Is he ill? Nobody told us he was ill!'],
        soldier: ['What do you want to know that for? What’s your name?'],
        reveler: ['Shh! Shhh! …What was it?'],
        gladiator: ['We don’t hear about that. We just get told the name to shout.'],
      }),
  },
  {
    id: 'games',
    kind: 'city',
    ask: 'Do you go to the games?',
    who: notG('religious'),
    answer: (p) =>
      by(p, 'games', {
        plebs: {
          curt: 'No. It’s the smell.',
          talker: 'Did you see Nereus last autumn? He had the man’s shield off him, like that, and he let him pick it up again! And we all stood up, and when I sat down somebody had had my cushion!',
          scared: 'I went once. The man next to me was shouting “Kill him!”, and he looked round to see why I wasn’t. So I shouted it as well.',
          boaster: 'I could have been one. I went and stood at the gate of the school, and their man looked me up and down. …He asked if I’d brought the beans.',
          bored: 'If I get a token. You’re right up at the top, and it’s two people the size of your thumb.',
          kind: 'I do, but I can’t look when it’s the animals. I look at the people instead.',
        },
        slave: ['I carry the cushions in, and I wait on the stairs. You can see a bit from the stairs.', 'They go, and we get the house to ourselves. We sit down.'],
        poor: ['It’s free, up in the top seats, and it’s out of the wind.'],
        elite: ['One has to. I take my letters. My wife tells me when to look up, and she tells me when it’s somebody we know who has paid for it.'],
        foreign: ['I went once, so that I could say I had been. I have not gone again.'],
        rural: ['We saw a lion! It just lay down. The man had come all that way to fight it, and it lay down.'],
        soldier: ['On duty. I stand facing the seats, and I look at you lot.'],
        child: ['Father took me and there was a man with a net and he missed and he missed and then he got him, and I had a honey cake!'],
        reveler: ['Is it today? Is it on? Let’s go! Which way is it?'],
        gladiator: ['I hear it from my room when I’m not on. You can tell from the feet how it’s going.'],
      }),
  },
  {
    id: 'races',
    kind: 'city',
    ask: 'Greens or Blues?',
    who: notG('religious', 'gladiator'),
    answer: (p) =>
      by(p, 'races', {
        plebs: {
          curt: 'Green.',
          talker: 'Blue! And we were robbed! He dropped the cloth before they were level, everybody saw it, ask anybody on our side! And then it rained, and that was the Greens as well!',
          scared: 'Which are you? No, you say first. …I like them both. I like the Whites, too. They’re all very good.',
          boaster: 'I’ve got a man who tells me which horse. I’ve had it from him all season! …I’ve sold my good cloak. But he’s due to be right.',
          bored: 'Whichever. They go round seven times.',
          kind: 'Green. We’re all Green, in our family. We’ve one Blue, by marriage, and we give him the good chair, so he won’t feel it.',
        },
        slave: ['The house is Green. I like the Reds, but I don’t say so indoors.', 'Whichever he says. He asks us at dinner, for a joke, and you’ve got to get it right.'],
        poor: ['Green, I suppose. They gave out sausages once.'],
        elite: ['I take no interest in it whatever. It was the inside horse, he was tired, anybody could see that he was tired, and they would not change him.'],
        foreign: ['I was advised to say Green in this street, and Blue on the other side of the market.'],
        rural: ['That grey of theirs is a lovely animal. She’s too thin, though. I’d like to see her with some oats in her.'],
        soldier: ['Neither. I’m on the stairs between the two of you.'],
        child: ['Greens! Greens! Greens! I’ve got a green stone, look!'],
        reveler: ['Yes! Come on! Come ON!'],
      }),
  },
  {
    id: 'baths',
    kind: 'city',
    ask: 'Which baths do you go to?',
    who: notG('religious'),
    answer: (p) =>
      by(p, 'baths', {
        plebs: {
          curt: 'Titus. Eighth hour, while it’s clean. Take a towel.',
          talker: 'Trajan’s, up on the Oppian, they’re enormous! I go in to get clean, and I meet everybody I’ve ever known, one after the other, and last time I came out and I’d forgotten to wash!',
          scared: 'I don’t, now. They had my clothes. I had to come down off the Oppian behind a bush. …I was carrying the bush.',
          boaster: 'Caesar’s own. They let me in by the front. …Well, yes. It’s a quadrans. They let everybody in by the front.',
          bored: 'The nearest. You get wet, and then you get dry.',
          kind: 'Just the little ones on our street. They’re not very hot, but I know everybody.',
        },
        slave: ['I go with him, and I sit on the clothes. If anything’s taken, it’s me that lost it.', 'We go after they’ve been, in the same water. It’s still warm.'],
        poor: ['I stand in the porch when it’s cold. They don’t mind, if you’re quiet.'],
        elite: ['We’ve our own, at home, but it takes two days to heat, and then half the street wants to come. You must come. Do you like it very hot?'],
        foreign: ['I have been to all of them. In my opinion they are the best thing in this city, and I have written to my brother about the floors.'],
        rural: ['I tried it yesterday. A man came up and started scraping me. I thought he was with somebody.'],
        soldier: ['The nearest. Straight off duty.'],
        child: ['I can go right under and I can stay under for ages and Mother screams!'],
        reveler: ['Oh, that’s a good idea! Let’s go! Are they open?'],
        gladiator: ['We’ve one at the school. The rubber there has got thumbs like tent pegs.'],
      }),
  },
  {
    id: 'fire',
    kind: 'city',
    ask: 'Are you afraid of fire?',
    who: notG('child', 'religious'),
    answer: (p) =>
      by(p, 'fire', {
        plebs: {
          curt: 'I’ve got a bucket. Get a bucket.',
          talker: 'There’s an old man under us who fries things at midnight! We’ve all been down to speak to him about it, and he gives you some, and it’s so good that there’s six of us now, on the stairs, round a fire!',
          scared: 'Yes. I get up in the night to look at the lamp, and I’ve already put it out. And then I lie there, and I think, what about next door’s?',
          boaster: 'Me? I’d be the first out. …To help people! I’d help them from outside.',
          bored: 'It burns down, and they build it again, and it’s the same stairs.',
          kind: 'We’ve got water on the landing, and a rope, and we practise. The old lady on the top floor asks when we’re doing it again.',
        },
        slave: ['We go round twice, last thing. If anything caught, it’d be whoever went round last.'],
        poor: ['I was in one. I don’t like to be upstairs now.'],
        elite: ['I own two of those buildings, and I don’t sleep at all when there’s a wind. I get up and walk about. My steward says I should sell. Would you buy one?'],
        foreign: ['At home the houses are stone and have one floor. Here I live on the fifth, and I pray more than I used to.'],
        rural: ['We had a barn go, two summers back. You could see it from the next valley, and they all came over with buckets, and there was nothing left to do, so we gave them supper.'],
        soldier: ['Have you got water upstairs? Is it full? Go and look.'],
        reveler: ['She won’t let me have a lamp! I’ve got to feel my way up!'],
        gladiator: ['They lock us in at night. So yes, I think about it.'],
      }),
  },
  {
    id: 'sleep',
    kind: 'city',
    ask: 'Can anyone sleep in this city?',
    who: notG('child', 'religious', 'elite'),
    answer: (p) =>
      by(p, 'sleep', {
        plebs: {
          curt: 'No.',
          talker: 'It’s carts till it gets light, and then it’s the school! And in between there’s the two of them across the way, at it with the plates, and I’m on her side, and they’ve never even met me!',
          scared: 'I hear somebody on the stairs. Every night. It’s always somebody who lives there, but you don’t know that till they’ve gone past your door.',
          boaster: 'I’ve got the best room in the building. It’s over the yard, and there’s not a sound. …There’s the pigs. But that’s breathing, mostly.',
          bored: 'You get used to it. I put wool in my ears.',
          kind: 'I do, I’m lucky. I’m on the inside, away from the carts. It’s six sesterces more.',
        },
        slave: ['I sleep across his door. If he turns over, I’m up.', 'When I’m let.'],
        poor: ['I sleep in the daytime, more. It’s safer.'],
        foreign: ['For the first month I did not. Now, when I visit my mother, it is too quiet, and I walk about, and I wake everybody up.'],
        rural: ['Not a wink. There was a man under the window singing to a mule, and then the mule started.'],
        soldier: ['Anywhere. Standing up, if there’s a wall.'],
        reveler: ['Who’s asleep? Is somebody asleep? Shh! Sorry! SORRY!'],
        gladiator: ['Yes. You’ve been hitting a post all day.'],
      }),
  },
  {
    id: 'gods',
    kind: 'city',
    ask: 'Do you believe in omens?',
    answer: (p) =>
      by(p, 'gods', {
        plebs: {
          curt: 'No. …I don’t do business the day after the Kalends. That’s different.',
          talker: 'The woman under us saw an owl in the daytime! She’s been to three temples, and they’ve each told her something different, and now the whole building’s looking out for the owl!',
          scared: 'I tripped on the step, coming out. Left foot. So I went back in, and I came out again with the right one, and I’ve been careful since. Don’t make me jump.',
          boaster: 'I dreamed every winner once, all seven races, with the colours! …No, I’d no money on them. It came back to me on the way home.',
          bored: 'It thunders, and somebody tells you what it means. It means that it’s raining.',
          kind: 'I put something out for the Lares before I open the shutters, and a bit extra on the Kalends. You feel better for it.',
        },
        slave: ['There’s a goddess we have at home, for journeys. I still say the words. Nobody here minds, if I’ve finished the floor.'],
        poor: ['I say a prayer, mornings. It doesn’t cost anything.'],
        elite: ['I am an augur, so I’d better, hadn’t I? One stands on a hill at dawn, with a stick, and it’s always raining, and one’s secretary counts the birds.'],
        foreign: ['I keep the feasts of my own gods, and I also give a cake to yours. I think it is only polite.'],
        rural: ['If the swallows go in low we get the hay in. If there’s a hare on the path my wife won’t let me out at all.'],
        soldier: ['I touch the door-post going out. Left hand. Everybody does it.'],
        religious: ['It is not a matter of believing. If it thunders on the left you write it down, and the hour, and which way you were facing, and you bring it to us before noon.'],
        child: ['There’s a ghost on our stairs and it coughs and Mother says it’s Publius from the second floor but he says it isn’t!'],
        reveler: ['There was a dog! It looked at me! It looked right at me!'],
        gladiator: ['Left foot first, going out on the sand. And I don’t shave that day.'],
      }),
  },
  {
    id: 'lemuria',
    kind: 'city',
    ask: 'What will you do for the Lemuria tonight?',
    who: (p, t) => t.lemuria && groupOf(p) !== 'religious',
    answer: (p) =>
      by(p, 'lemuria', {
        plebs: {
          curt: 'Beans. Midnight. Go home.',
          talker: 'We’re short of beans! I’ve been up and down the stairs asking, and nobody’s got nine, and you can’t do it with lentils, because the man on the fourth floor did, and he’s had nothing but trouble!',
          scared: 'I’ve got a stool against the door, and I’ve been saying the words over since noon. Have you got somewhere to go tonight? You shouldn’t be out.',
          boaster: 'They don’t frighten me. Everybody says you mustn’t look round, and I look round. …I looked at the wall. I looked a bit round.',
          bored: 'You throw the beans, you say it nine times, and then it’s you that sweeps up the beans.',
          kind: 'The old man always did it for us, and he died in the winter. So it’s me, this year. I’ve been practising the words.',
        },
        slave: ['The master does it for the whole house. We stand in the kitchen, and we’re not to make a sound, and the little ones always do.'],
        poor: ['There’s a few of us sit up together, and one of them says the words.'],
        elite: ['One does it barefoot, you know, the whole length of the house, on marble, with one’s mouth full of beans. My father did it at eighty. I shall have a cold until June.'],
        foreign: ['My landlady has given me nine beans and explained it to me twice. I do not want to do it wrongly, because she will hear.'],
        rural: ['The same as at home. We bang the big pan. I don’t know if they’ve got a big pan, where we’re stopping.'],
        soldier: ['I’m on duty. It’s every pan in the city at midnight, all at once. Don’t run about in the dark.'],
        child: ['You throw them and you mustn’t look and if you look they get you, and last year my brother looked!'],
        reveler: ['I’ve got my beans! They’re here! They were… I’ve eaten them!'],
        gladiator: ['We put a cup out at the end of the table. There’s always somebody.'],
      }),
  },
  {
    id: 'water',
    kind: 'city',
    ask: 'Is the water good here?',
    who: notG('elite', 'religious'),
    answer: (p) =>
      by(p, 'water', {
        plebs: {
          curt: 'It’s cold. Mind my jar.',
          talker: 'That’s the Marcia, that’s the coldest! And there’s a lady comes down from the Esquiline with her own jar, because she says that ours is sweeter, and it’s the same pipe! It goes past her house!',
          scared: 'It was all right yesterday. …Why? What have you heard?',
          boaster: 'I’ve got my own, indoors. It runs all day. …It’s next door’s pipe. It comes through my wall.',
          bored: 'It’s water.',
          kind: 'It’s lovely. Hold your cup right up to the spout, that’s where it’s cold.',
        },
        slave: ['It’s good. I do six trips before breakfast.', 'It’s heavy.'],
        poor: ['It’s good, and nobody can move you on for having a drink.'],
        foreign: ['It is excellent. It comes forty miles, on arches. I wrote this to my father, and I do not think he believed me.'],
        rural: ['It’s cold, I’ll give it that. It doesn’t taste of anything. Ours tastes of iron.'],
        soldier: ['It’s fine. Don’t wash your feet in it.'],
        child: ['If you put your thumb on it like that it goes on people!'],
        reveler: ['Water! Where? Oh, yes, please! Oh, that’s wonderful!'],
        gladiator: ['It’s all right. They give us ashes in it, after a bout. It’s good for the bones.'],
      }),
  },
  {
    id: 'foreigners',
    kind: 'city',
    ask: (p) => (groupOf(p) === 'foreign' ? 'Are there many of your people here?' : 'What do you think of all the foreigners?'),
    who: notG('child', 'religious'),
    answer: (p) =>
      by(p, 'foreigners', {
        plebs: {
          curt: 'They say good morning. That’s more than some do.',
          talker: 'There’s a family from Syria on our landing, and she does chickpeas with something in them, and I asked her what it was, and she told me, and I’ve been round every stall in the market saying it!',
          scared: 'I’ve nothing against anybody. …Are you one? You don’t look like one. No, I meant that nicely.',
          boaster: 'I speak Greek, you know. I had a long talk with one of them on the bridge, and he was amazed. …He was from Ostia, it turned out.',
          bored: 'They come here, they open a shop, and it’s onions.',
          kind: 'I don’t mind them. My grandfather was one. He was from Capua.',
        },
        slave: ['I’m one. Most of us are, in our kitchen. You learn “hot” and “quick” first.'],
        poor: ['The Syrians by the bridge give me bread. They sit down with you.'],
        elite: ['But I couldn’t do without them! The doctor’s a Greek, the cook’s a Syrian, the boys’ tutor’s from Rhodes, and there’s a man who does the pond, and I’ve no idea what he is, but he’s marvellous.'],
        foreign: ['There is a whole street of us, across the river. On feast days I go there to eat, and they ask me why I am not married.'],
        rural: ['I couldn’t tell you which they are. Everybody talks strange here. They’ve been very civil.'],
        soldier: ['Half my barracks is from the Danube. They’re all right. They sing.'],
        reveler: ['I love them! Are you one? I love you!'],
        gladiator: ['We’re nearly all from somewhere else. There’s two in my row who can’t talk to anybody but each other, and they’ve fallen out.'],
      }),
  },
  {
    id: 'christiani',
    kind: 'city',
    ask: 'What are Christians?',
    who: (p) => ['elite', 'foreign', 'plebs'].includes(groupOf(p)) && (p.mood === 'gossip' || p.status === 'elite' || p.status === 'foreign'),
    answer: (p) =>
      by(p, 'christiani', {
        plebs: ['I think there’s one on our stairs. She goes out before it’s light, and she comes back singing. She’s very good with the baby, so I haven’t said anything.'],
        elite: ['Pliny wrote to Caesar about them, from Bithynia. He’d had some of them questioned, and it seems that they get up early and sing, and they won’t sacrifice. Caesar told him not to go looking for them.'],
        foreign: ['There are some in my city. They will not buy the meat from the temples, and my uncle, who is a butcher, has written to the governor.'],
      }),
  },
  {
    id: 'doctors',
    kind: 'city',
    ask: 'Where would I find a doctor?',
    who: notG('child'),
    answer: (p) =>
      by(p, 'doctors', {
        plebs: {
          curt: 'The island. Over the bridge.',
          talker: 'Is it your stomach? It’s cabbage you want! Boil it, drink the water, lie on your left side, and don’t let them bleed you! They bled a man on our stairs, and he’s not been able to whistle since!',
          scared: 'Is it catching? …No, stay there. You want the island. It’s over that bridge. Go round by the wall, would you?',
          boaster: 'I know a bit about that myself. Let me see it. …Oh. Oh, no. No, you want the island for that.',
          bored: 'There’s a Greek in the Subura. You pay him, and you get better, or you don’t.',
          kind: 'Is it bad? Go to the island, over the bridge. You sleep in the porch, and you give what you can. Do you want me to come with you?',
        },
        slave: ['Ours lives in the house, and he only does the family. We go to the island. They’re kind there.'],
        poor: ['On the island. They don’t turn you away.'],
        elite: ['You must have mine! He’s from Pergamon, and he’s a perfect tyrant, no wine, no sauces, and I’m to walk to the Forum. I’m walking now. Do you see how I’m walking?'],
        foreign: ['If it is the stomach, it is probably the oil. I was ill for a year. Take only bread and boiled water for two days, and then write to your mother.'],
        rural: ['We’ve got an old woman by the spring who’s very good. It’s two days, though. Can you walk?'],
        soldier: ['Cohort’s got one. You’re not in the cohort. Go to the island. Over that bridge.'],
        religious: ['You should go to Aesculapius, on the island. Bring a cake and sleep in the porch. If a snake comes to you, it is a very good sign, and you must keep still.'],
        reveler: ['Why? What have I done? Is it bleeding?'],
        gladiator: ['Hermippus, at the school. Vinegar on everything. He’s good, though. He did my hand, look, that all opens.'],
      }),
  },
  {
    id: 'love',
    kind: 'city',
    ask: 'Are you in love?',
    who: (p) => p.age !== 'old' && !['elite', 'religious', 'child', 'soldier'].includes(groupOf(p)),
    answer: (p) =>
      by(p, 'love', {
        plebs: {
          curt: 'I’ve got bread to get.',
          talker: 'Oh, don’t! Does it show? I’ve only said good morning. Twice. Well, once, and once I think it was to somebody behind me.',
          scared: 'Who told you? Nobody knows about that! Come away from there, that’s the window!',
          boaster: 'They all want me, round here. I’ve had to change to another fountain. …Some of that was about money.',
          bored: 'I’m married. Twelve years. Yes, I’d say so.',
          kind: 'I am, as it happens. You needn’t laugh. We’re saving up for a bed.',
        },
        slave: ['There’s somebody. We go to the fountain at the same time. Please don’t say anything.', 'No. They’d sell one of us.'],
        poor: ['I was. She did the hem on this.'],
        foreign: ['Yes. I have spoken to her father, and he asked what I do, and I told him, and he said he would think about it. That was in February.'],
        rural: ['There’s a girl on the next farm. I took her a duck.'],
        reveler: ['Yes! I’m going to go and tell her! Which way’s the Aventine?'],
        gladiator: ['People throw me things, with their names on. I’ve never met any of them. There’s one girl who does the washing.'],
      }),
  },
  {
    id: 'alimenta',
    kind: 'city',
    ask: 'Does Caesar really give money for children?',
    who: (p) => ['plebs', 'poor', 'rural'].includes(groupOf(p)),
    answer: (p) =>
      by(p, 'alimenta', {
        plebs: {
          curt: 'In the towns. Not here.',
          talker: 'Out in the towns, yes! Sixteen sesterces a month for a boy, and twelve for a girl! And a man comes out and counts them, so everybody washes theirs, and one woman washed two of next door’s!',
          scared: 'I never said I had any! …Oh, the money. No, that’s in the towns. They don’t come here. Do they?',
          boaster: 'That was my idea. I said it in a tavern, years ago. “Somebody ought to feed those children.” And there was a man listening. …He’d a good cloak on.',
          bored: 'In the towns. You stand in a line, and they write down how many you’ve got.',
          kind: 'Out in the towns, yes. It’s sixteen sesterces a month for a boy, and twelve for a girl. It keeps them in shoes.',
        },
        poor: ['In the country towns, he does. I’m glad of that.'],
        rural: ['He does, in ours. There’s a man comes with a list every month, and they all line up. Next door’s boy has shot up like a bean.'],
      }),
  },
  {
    id: 'flood',
    kind: 'city',
    ask: 'Does the river ever come up?',
    who: notG('child', 'religious'),
    answer: (p) =>
      by(p, 'flood', {
        plebs: {
          curt: 'Yes. Don’t rent low.',
          talker: 'It had our counter, right up to there, you can still see the line! I found it in the Forum Boarium, and there was a woman selling eggs off it, and I had to buy some before she’d get up!',
          scared: 'It comes up the drains first. It sounds like somebody clearing his throat. That one there’s been doing it on and off all day. Can you hear that?',
          boaster: 'I crossed it once in a flood, from one side right to the other! …On a door. But I steered.',
          bored: 'Every few years. It’s all wet, and then it’s all mud.',
          kind: 'Every few years, and there’s fever after. If you’ve a room low down, I’d move before the winter.',
        },
        slave: ['Yes. We carry everything upstairs, and then we carry it all down again, and something’s always been broken, and they want to know who.'],
        poor: ['It does. You go up by the temples till it’s gone down.'],
        elite: ['Oh, dreadfully. I’ve warehouses down there, and I had a letter from my man that said, “The oil is floating, and it is all right, but it is not ours.”'],
        foreign: ['Yes. I had a very cheap room by the river, and in January I understood the price.'],
        rural: ['It took half my uncle’s bottom field one winter. He goes down and looks at it.'],
        soldier: ['Every few years. We get the boats out. When you’re told to leave, leave, and don’t go back in for the hens.'],
        reveler: ['It’s wet, that river! I’ve been in it! Tonight!'],
        gladiator: ['Not as far as the school. We watch it from the roof.'],
      }),
  },
];

export const TOPICS: readonly Topic[] = [WHO, WORK, FAMILY, HOME, ...LIFE, ...CITY];
export const TOPIC_BY_ID: Record<string, Topic> = Object.fromEntries(TOPICS.map((t) => [t.id, t]));

/**
 * The topics this person will talk about: who they are and what they do always; then, picked for
 * them (the same every time), two from their own life (their family, their home, their freedom, the
 * dole…) and two about the city. A Vestal and her attendant say only a little.
 */
export function topicsFor(p: Persona, t: TopicContext): Topic[] {
  const ok = (x: Topic) => !x.who || x.who(p, t);
  const W = (list: Topic[]) => list.map((x) => TOPIC_BY_ID[x.id]);
  if (p.status === 'vestal') return W([WHO, WORK]);
  const life = [FAMILY, HOME, ...LIFE].filter(ok);
  const city = CITY.filter(ok);
  const pick = (list: Topic[], n: number, key: string): Topic[] => {
    const own = list.filter((x) => LIFE.includes(x));
    const out: Topic[] = [];
    // A slave asked about freedom, a beggar about how he fell: their own subject first.
    if (own.length && key === 'life') out.push(own[pickIndex(p, `${key}:own`, own.length)]);
    const rest = list.filter((x) => !out.includes(x));
    while (out.length < n && rest.length) out.push(rest.splice(pickIndex(p, `${key}:${out.length}`, rest.length), 1)[0]);
    return out;
  };
  const tonight = t.lemuria && city.find((x) => x.id === 'lemuria');
  const cityPicks = pick(city.filter((x) => x.id !== 'lemuria'), tonight ? 1 : 2, 'city');
  return W([WHO, WORK, ...pick(life, 2, 'life'), ...(tonight ? [tonight] : []), ...cityPicks]);
}

function pickIndex(p: Persona, key: string, n: number): number {
  let h = p.seed ^ 0x9e3779b9;
  for (let k = 0; k < key.length; k++) h = Math.imul(h ^ key.charCodeAt(k), 2654435761) >>> 0;
  return h % n;
}

/** The text of a question for this person. */
export function askText(topic: Topic, p: Persona): string {
  return typeof topic.ask === 'function' ? topic.ask(p) : topic.ask;
}
