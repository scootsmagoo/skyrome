/**
 * The colourful Romans of the v0.1 core (docs/CONTENT.md §2.B and §2.E): Juvenal (a Rhetoric check
 * catches him saying one good thing about Rome), Apollodorus at the Forum of Trajan, the Vestalis
 * Maxima, the senator Vettius (a check for a patron, the seed of the Clientela line), the dice
 * idler, the pearl-seller and his climbing son, the cattle dealer and the Tiber diver, and the
 * night vigil Primigenius. Trajan himself has no dialogue (§2.B: he is only ever overheard).
 *
 * Ends of the chains that start in street.ts and vendors.ts (docs/design/story-street-2026-12.md):
 * the cow (Juvenal sleeps under it, Lurco sold it; flag cow-known), the senator's toga (Talarius is
 * sitting on it; toga-known → toga-sat, and Vettius is congratulated), the baker's loaf (Primigenius).
 * Own flags: pusio-ear ('knee' | 'told' | 'backed').
 */
import { person, sees } from '../../content/people';
import { columnEve, female, hourNow, rotate, stage } from '../../content/talk';
import { defineDialogue, type DialogueContext } from '../types';

const MQ4 = 'mq-04-columna';

const AS = 1 / 16;

/** He writes against Rome for a living (Satire 3) and today nothing has gone wrong. He wants a complaint, and yours will do. */
const juvenal = person({
  id: 'npc-iuvenalis',
  priority: 60,
  flow: true,
  greet: (c) =>
    hourNow(c) < 8
      ? 'I’ve been up since the fourth watch, to say good morning to a man who was asleep. That was very good. That’s all I’ve got.'
      : 'Has anything awful happened to you today? Take your time.',
  again: ['I sat in a draught on purpose. Nothing.', 'A man gave up his seat for me this morning. I could have wept.', 'Go on. Anything. A smell.'],
  choices: [
    { text: 'I trod in something.', once: true, goto: 'trod' },
    { text: 'My landlord’s put the rent up.', once: true, goto: 'rent' },
    { text: 'Somebody was murdered at the gate.', if: (c) => !!c.flag('festus-dead'), once: true, goto: 'murder' },
    { text: 'There’s a cow on the sixth floor, up the road.', if: (c) => !!c.flag('cow-known'), once: true, goto: 'cow' },
    { text: 'The crier says you keep putting him right.', once: true, goto: 'crier' },
    { text: 'What did you have for breakfast?', if: (c) => !c.memory.good, check: { skill: 'rhetoric', difficulty: 40, pass: 'good', fail: 'bad' } },
  ],
  nodes: {
    trod: { text: 'What was it? Was it a rich man’s? …You could say it was. Who’s going to check?' },
    rent: { text: 'Is that all? Mine put it up, and the same night the stair fell down. I was so pleased, I got four pages out of it.' },
    murder: { text: 'I know. I went down there. There was a man with a mop. I haven’t written anything.' },
    cow: { text: 'I’m on the fifth. She goes from the bed to the window, all night, and then she goes back. I’ve had to leave it out. Nobody’d believe the rest.' },
    crier: { text: 'He said there were “less Dacians”. To four hundred people! They all went home saying it.' },
    good: {
      text: 'Figs. They were very good. She does them by the Circus, twelve for two… Oh, now look. Here, you’d better have this one. I’ll never finish it now.',
      effects: (c) => {
        c.memory.good = true;
        if (!c.hasItem('schedae-iuvenalis')) c.giveItem('schedae-iuvenalis');
        c.changeDisposition(10);
      },
    },
    bad: { text: 'Bread. It was yesterday’s. …No, that’s no good to me, everybody has that. You’re wasting my morning.' },
  },
  bye: 'Goodbye.',
});

const apollodorus = person({
  id: 'npc-apollodorus',
  flow: true,
  greet: 'Come here. Count the legs on that horse. No, the next one up.',
  again: (c) => (columnEve(c) ? rotate(c, '_again', ['Don’t look at it. If you look, they’ll look.', 'I dreamed about it. It had six.']) : rotate(c, '_again', ['Somebody was pointing up there this morning. It was only a bird.', 'I’ve started on a bridge. It’s only got the one leg, in the middle. It’s a great relief.'])),
  topics: [
    { ask: 'Will the Column stay up?', say: 'Of course it’ll stay up. There’s eleven hundred tons of it. That’s not what I lie awake over.', once: true },
    { ask: 'Can’t you have it taken off?', say: 'Where from? It’s holding a leg up. No, it’s thirty feet off the ground, nobody’s ever going to see it. …You saw it.', if: (c) => !!c.memory.legs, once: true },
    { ask: 'Did the emperor notice the horse?', say: 'He stood there a long time. I could feel my hair. And he said, “That’s a good strong horse.”', if: (c) => !columnEve(c), once: true },
  ],
  choices: [
    { text: 'Four.', if: (c) => !c.memory.legs, goto: 'four' },
    { text: 'Five.', if: (c) => !c.memory.legs, goto: 'five' },
    // mq-04 (12 May, the dedication): the door, while the Column is being sealed and guarded.
    {
      text: 'What happened to the Column’s door?',
      if: (c) => ['dawn', 'post'].includes(stage(c, MQ4) ?? '') && !c.flag('mq04-apollodorus-door'),
      goto: 'door',
    },
  ],
  nodes: {
    four: { text: 'Thank you! …Which four?', effects: (c) => { c.memory.legs = 4; } },
    five: { text: 'That’s what I get. Moschus says one of them’s a spear. It’s got a hoof on it.', effects: (c) => { c.memory.legs = 5; } },
    door: {
      text: 'Sealed with lead at first light. Moschus did it himself. The hoist gang were on the stair before that, getting the last ropes down. Dacians, mostly. They came out, and he shut it.',
      choices: [{ text: 'Did they all come out?', goto: 'door2' }],
    },
    door2: {
      text: 'Yes. …Moschus counted them. He counted the horse as well.',
      effects: (c) => c.setFlag('mq04-apollodorus-door', true),
      next: 'hub',
    },
  },
  bye: 'Goodbye.',
});

const vestalis = person({
  id: 'npc-vestalis-maxima',
  flow: true,
  greet: 'You’re not condemned to death, are you? I’m sorry. I have to ask.',
  again: ['There was another one this morning, round the corner. He’d brought his lunch.', 'Would you mind walking on that side of me? It’s so that they can see it’s only you.', 'I’m going in. It’s my turn with the fire.'],
  topics: [
    { ask: 'Do you meet a lot of condemned people?', say: 'If one meets me by chance, he goes free. So I come out of that door at the third hour, and by chance there he is, with his mother.', once: true },
    { ask: 'Couldn’t you go out by another door?', say: 'I did. They’d found it by the second day. I have to swear it was chance, you see, and I can’t swear to what isn’t so. I had to say that to his mother.', if: (c) => !!c.memory['_once:t0'], once: true },
    { ask: 'What do you do all day?', say: 'We keep the fire in. You put a log on, and you don’t go to sleep. It’s thirty years.', once: true },
  ],
  bye: 'Goodbye.',
});

const WRONG_HIM = ['Marcus! How’s your father?', 'Ah, Decimus. You’ve grown.', 'Lucius! No. Lucius is dead. I was at it.'];
const WRONG_HER = ['Cornelia! How’s your mother?', 'Ah, Tertia. You’ve grown.', 'Fulvia! No. Fulvia’s dead. I was at it.'];

const vettius = person({
  id: 'npc-patron-vettius',
  priority: 60,
  flow: true,
  greet: (c) => (female(c) ? 'Ah! Cornelia. No, don’t tell me. The other one.' : 'Ah! Publius. No, don’t tell me. Gaius.'),
  again: (c) => rotate(c, '_again', female(c) ? WRONG_HER : WRONG_HIM),
  topics: [
    { ask: 'What do you think of the war?', say: 'My father made a speech against it. I’ve still got it. It was a different war, but you only have to change the names.', once: true },
    { ask: 'That’s not your own toga, is it?', say: 'My brother’s. Mine’s at the fuller’s, it’s been there nine days. And yet everybody tells me how well I spoke in the widow’s case! One word, they say. I don’t remember it at all.', if: (c) => !!c.flag('toga-known'), once: true, effects: (c) => { c.memory.court = true; } },
    { ask: 'You said “no”.', say: 'Did I? Good. I generally do.', if: (c) => !!c.memory.court && c.flag('toga-sat') === true, once: true },
  ],
  choices: [{ text: 'I’m looking for a patron.', if: (c) => !c.flag('clientela-vettius'), check: { skill: 'rhetoric', difficulty: 55, pass: 'patron', fail: 'notYet' } }],
  nodes: {
    patron: {
      text: (c) => `Are you? I thought I was him already. Come to the house at dawn, in ${female(c) ? 'a stola' : 'a toga'}, three mornings together, so that I learn the face. Bring something to say. I don’t mind what.`,
      effects: (c) => c.setFlag('clientela-vettius', true),
      end: true,
    },
    notYet: { text: 'But you’ve got one. You have, I saw you with him. Tall fellow. Do give him my best.', end: true },
  },
  bye: 'Goodbye.',
});

const THROWS = [
  'Four ones. That’s the Dog. Everybody starts with the Dog.',
  'That’s nothing. I don’t mean it’s bad, I mean there isn’t a name for it.',
  'All four different! That’s the Venus! …I’ve been here since March, and I’ve never had one. It’s three asses. Take it, take it. Don’t show me.',
];

const talarius = person({
  id: 'npc-talarius',
  flow: true,
  greet: 'I can’t get up. Don’t ask me to get up. Do you want a throw?',
  again: ['Is he coming? The fuller?', 'Stand there. No, there. You’re keeping the sun off it.', 'My leg’s gone. It went about noon yesterday.'],
  topics: [
    { ask: 'What are you sitting on?', say: 'A toga. A very good one. It was raining, and I went in the law court to get it dry, and a man said, “What does the senator think?” So I said, “No.”', once: true, effects: (c) => c.setFlag('toga-known', true) },
    { ask: 'And then what?', say: 'They wrote it down! A widow kissed my hand. I think she’s got a farm.', if: (c) => !!c.memory['_once:t0'], once: true },
    { ask: 'Couldn’t you just give it back?', say: 'I was going to. Only they’ve asked me for the nineteenth. It’s a will, there’s four brothers. I’ve been thinking about it, and I’m not sure it’s “no”.', if: (c) => !!c.memory['_once:t1'], once: true, effects: (c) => c.setFlag('toga-sat', true) },
  ],
  choices: [{ text: '(Throw the bones. 1 as.)', if: (c) => c.denarii() >= AS, goto: 'throw', effects: (c) => { if (c.pay(AS)) { const n = Number(c.memory.throws ?? 0); c.memory.throws = n + 1; if (n % THROWS.length === 2) c.receive(3 * AS); } } }],
  nodes: { throw: { text: (c) => THROWS[(Number(c.memory.throws ?? 1) - 1) % THROWS.length] } },
  bye: 'Goodbye.',
});

const hilario = person({
  id: 'npc-hilario',
  flow: true,
  greet: 'Don’t breathe in, please. I lost one like that. It was a man with a cold.',
  again: (c) => (c.flag('pusio-ear') === 'told' ? rotate(c, '_again', ['The knee. I’ve been telling people about that ear since April.', 'There’s one rolled under there. No, don’t move your feet.']) : rotate(c, '_again', ['Did I tell you about my son? Did I tell you which ear?', 'There’s one rolled under there. No, don’t move your feet.'])),
  topics: [{ ask: 'I heard you have a son.', say: 'Pusio! He went up the Colossus and touched the ear. I was furious. I’ve told everybody.', once: true }],
  choices: [
    { text: 'It was the knee.', if: (c) => c.flag('pusio-ear') === 'knee', goto: 'knee' },
    { text: 'I saw him do it. The ear.', if: (c) => c.flag('pusio-ear') === 'knee', goto: 'ear' },
  ],
  nodes: {
    knee: { text: 'The knee? …I had two men from the Porticus in here to dinner about that ear.', effects: (c) => c.setFlag('pusio-ear', 'told') },
    ear: { text: 'You saw it! What did he do, when he got there?', choices: [{ text: 'He waved.', goto: 'waved' }, { text: 'He shouted something in it.', goto: 'waved' }], effects: (c) => c.setFlag('pusio-ear', 'backed') },
    waved: { text: 'He never told me that! He’s modest, that’s what it is. He’s been off his food, he’s so modest.' },
  },
  bye: 'Goodbye.',
});

const pusio = person({
  id: 'npc-pusio',
  flow: true,
  greet: 'You see the ear? That’s how far I got. …Don’t look where I’m pointing, look where I’m looking.',
  again: (c) =>
    c.flag('pusio-ear') === 'told'
      ? rotate(c, '_again', ['My father came and stood just there. He said, “Show me.” So I’ve hurt my leg.', 'It’s this leg. …It’s that one.'])
      : c.flag('pusio-ear') === 'backed'
        ? rotate(c, '_again', ['He gave me a whole denarius! I can’t spend it. I feel sick.', 'He’s bringing my uncle. My uncle’s going to want to see.'])
        : rotate(c, '_again', ['The others are getting a longer rope.', 'It’s the wind. You don’t feel it down here.']),
  choices: [{ text: 'That’s the knee.', if: (c) => !c.flag('pusio-ear'), goto: 'knee' }],
  topics: [
    { ask: 'Are you going up again?', say: 'No! …I mean, I’ve done it now.', once: true },
    { ask: 'What was it like up there?', say: 'You can’t hear anybody. There’s a nest. I held on to a bolt and I said all my cousins, in order, and then I came down.', if: (c) => !!c.flag('pusio-ear'), once: true },
  ],
  nodes: { knee: { text: 'It’s above the knee! It’s a good bit above the knee. …Did you tell my father?', effects: (c) => c.setFlag('pusio-ear', 'knee') } },
  bye: 'Goodbye.',
});

const lurco = person({
  id: 'npc-lurco',
  flow: true,
  greet: (c) => (hourNow(c) >= 12 ? 'I sold eleven this morning, and I bought twelve. I can’t see where it went wrong.' : 'If it’s walking it’s for sale. If it’s lying down, it’s having a rest, and it’s for sale.'),
  again: ['That one’s looking at you. That’s a good sign, in a cow.', 'You’ve got it on your shoe. No, that’s all right, no charge.', 'She’s seven. She’s been seven a while.'],
  topics: [
    { ask: 'Did you sell a calf to a man called Sextus?', say: 'In March! How’s she doing? …Is she? What’s he feeding her?', if: (c) => !!c.flag('cow-known'), once: true },
    { ask: 'Would you buy her back?', say: 'At the bottom of the stairs, two hundred. At the top I’d want paying.', if: (c) => !!c.memory['_once:t0'], once: true },
    { ask: 'I heard your slave was ill.', say: 'He was dying. I left him on the island, with the god, like people do. And he got better! And then he’s free, that’s the law. I saw him on the bridge on market day. He waved.', once: true },
  ],
  bye: 'Goodbye.',
});

const today = (c: DialogueContext) => c.game.time?.dayIndex ?? 0;

const mergus = person({
  id: 'npc-mergus',
  flow: true,
  greet: 'Is that rope tied to anything? …It’s meant to be tied to me.',
  again: ['Did it pull? I thought I saw it pull.', 'I can’t hear on that side. There’s river in it.', 'I found the other sandal.'],
  topics: [
    { ask: 'What’s it like down there?', say: 'Black. You go by your hands. There’s a bed under the Aemilian bridge, a good one. When I get to the bed I go left.', once: true },
    { ask: 'What do you find?', say: 'Pots, mostly. And knives, off the wooden bridge, a whole heap in the one place. You’d drop one by accident. You wouldn’t drop eleven.', once: true },
    { ask: 'Do you find the straw men, from the fourteenth?', say: 'They throw in twenty-seven. I count them, I go along the bottom. I’ve never got more than twenty-six.', once: true },
  ],
  choices: [{ text: '(Hold the rope for him.)', if: (c) => hourNow(c) >= 4.9 && hourNow(c) < 12 && c.memory.rope !== today(c), goto: 'rope' }],
  nodes: {
    rope: { text: 'Twice is pull. Once is nothing, once is only me moving. The last boy went for his dinner.', effects: (c) => { c.memory.rope = today(c); }, next: 'rope1' },
    rope1: {
      speaker: 'narrator',
      text: 'He goes in with hardly a splash. The rope runs out and stops. After a while, it pulls once.',
      choices: [{ text: '(Pull him up.)', goto: 'early' }, { text: '(Wait.)', goto: 'wait' }],
    },
    early: { text: 'Once! I said once is nothing! I had my hand on it!', next: 'early2' },
    early2: { text: '…No. It’s all right. I’d sooner that than the dinner.' },
    wait: {
      speaker: 'narrator',
      text: 'You count to thirty. Bubbles come up, and stop coming up. You get to forty-four, and it pulls twice.',
      choices: [{ text: '(Pull.)', goto: 'up' }],
    },
    up: sees('He comes up under a jar as big as he is, and it’s a while before he can say anything.', 'up2'),
    up2: { text: 'It’s whole. It’s still got the stopper in. That’s four asses, for the rope. How far did you get?', effects: (c) => { c.receive(4 * AS); c.changeDisposition(6); }, choices: [{ text: 'Forty-four.', goto: 'far' }, { text: 'I wasn’t counting.', goto: 'far' }] },
    far: { text: 'My brother used to stop at sixty.' },
  },
  bye: 'Goodbye.',
});

const primigenius = person({
  id: 'npc-primigenius',
  flow: true,
  greet: 'Is that your brazier? No? Whose is it? I’ll just put a drop of water on it.',
  again: ['All out? Good. I’ll just make sure.', 'Is something burning? …No? Not to worry, it’s early.', 'Mind the bucket. No, the other bucket.'],
  topics: [
    { ask: 'Any trouble tonight?', say: 'There’s three or four with knives, in the burned shop off the Vicus Tuscus. We say it’s the cohort’s business, because of the knives. The cohort says it’s ours, because it’s burned.', once: true, effects: (c) => c.setFlag('hideout-known', true) },
    { ask: 'The baker gives you a loaf.', say: 'Every morning! Nobody else does that. So I look in on him twice now.', if: (c) => !!c.flag('baker-loaf'), once: true },
    { ask: 'Is it a good job?', say: 'Six years with the bucket, and they make you a citizen. I’ve done four. That baker’s doing it in three, and he’s in the warm.', once: true },
    { ask: 'Have you seen a bad one?', say: 'In the Subura, last August. You go up as far as you can stand it and you shout. We got nine. …You get so you like a wet street.', once: true },
  ],
  bye: 'Goodbye.',
});

/** The emperor is never addressed (docs/CONTENT.md §2.B): the cordon answers. */
const traianus = defineDialogue({
  id: 'npc-traianus',
  npcs: ['npc-traianus'],
  priority: 100,
  start: () => 'cordon',
  nodes: {
    cordon: { speaker: 'narrator', text: 'There is a man in a toga in front of you. He wasn’t there before, and one of his hands is inside it.', next: 'cordon2' },
    cordon2: { speaker: 'A guardsman', text: (c) => rotate(c, '_cordon', ['Back a bit, please. Twenty-five paces. …That’s twenty.', 'You again. It’s still twenty-five.']), end: true },
  },
});

export default [traianus, juvenal, apollodorus, vestalis, vettius, talarius, hilario, pusio, lurco, mergus, primigenius];
