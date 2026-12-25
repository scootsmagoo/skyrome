/**
 * The colourful Romans of the v0.1 core (docs/CONTENT.md §2.B and §2.E): Juvenal (a Rhetoric check
 * catches him saying one good thing about Rome), Apollodorus at the Forum of Trajan, the Vestalis
 * Maxima, the senator Vettius (a check for a patron, the seed of the Clientela line), the dice
 * idler, the pearl-seller and his climbing son, the cattle dealer and the Tiber diver, and the
 * night vigil Restitutus. Trajan himself has no dialogue (§2.B: he is only ever overheard).
 *
 * Ends of the chains that start in street.ts and vendors.ts (docs/design/story-street-2026-12.md):
 * the cow (Juvenal sleeps under it, Lurco sold it; flag cow-known), the senator's toga (Talarius is
 * sitting on it; toga-known → toga-sat, and Vettius is congratulated), the baker's loaf (Restitutus).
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
      ? 'I’ve been up since the fourth watch, to say good morning to a man who was asleep. “And Rome’s best legs stand shivering in the hall…” No. Not legs. What do you want?'
      : 'Has anything awful happened to you today? Don’t hurry. Begin with where you were standing, and if there was a smell, put the smell in.',
  again: ['I sat in a draught on purpose, in the worst cookshop in the Subura, and the woman came and shut the window for me and asked after my chest! What am I to do with that?', 'A man gave up his seat for me. A rich one! I’ve been round the corner trying to write it down as if he’d pushed me, and it won’t go. It keeps coming out polite.', 'Go on, anything. A wheel, a drain, somebody’s cousin. I’ve got “O city of…”, and after that I’ve got a whole clean page.'],
  choices: [
    { text: 'I trod in something.', once: true, goto: 'trod' },
    { text: 'My landlord’s put the rent up.', once: true, goto: 'rent' },
    { text: 'Somebody was murdered at the gate.', if: (c) => !!c.flag('festus-dead'), once: true, goto: 'murder' },
    { text: 'There’s a cow on the sixth floor, up the road.', if: (c) => !!c.flag('cow-known'), once: true, goto: 'cow' },
    { text: 'The crier says you keep putting him right.', once: true, goto: 'crier' },
    { text: 'What did you have for breakfast?', if: (c) => !c.memory.good, check: { skill: 'rhetoric', difficulty: 40, pass: 'good', fail: 'bad' } },
  ],
  nodes: {
    trod: { text: 'What was it? Was it a rich man’s? “And from the gilded litter, as it passed…” Can it come from a litter? You’d have to lean right out. …Was it warm?' },
    rent: { text: 'Is that all he did? Mine put it up, and that same night the stair fell down with the cobbler on it. The cobbler was all right. I got four pages out of it, and one of them’s only the noise.' },
    murder: { text: 'I know. I went down there with my tablets out. There was a man with a mop, and he asked me to lift my feet. …I haven’t written anything.' },
    cow: { text: 'I’m on the fifth! She goes from the bed to the window all night, and then she goes back. I’ve put in the landlord, I’ve put in the stairs, and I’ve had to leave her out. Nobody would believe the rest.' },
    crier: { text: 'He said there were “less Dacians”. Less! To four hundred people! I only shouted the once. I shouted “fewer”. They thought I was against the war, and a man hit me with a cushion.' },
    good: {
      text: 'Figs. A woman by the Circus does them, twelve for two, with a leaf round them, so they’re still cold, and you sit on the step and… Oh, now look what you’ve done. Here, take this one. I’ll never finish it now.',
      effects: (c) => {
        c.memory.good = true;
        if (!c.hasItem('schedae-iuvenalis')) c.giveItem('schedae-iuvenalis');
        c.changeDisposition(10);
      },
    },
    bad: { text: 'Bread. It was yesterday’s. “Stale crusts for honest…” No, no, everybody has stale crusts. You come here, you waste my morning, and you haven’t even been robbed.' },
  },
  bye: 'Goodbye.',
});

const apollodorus = person({
  id: 'npc-apollodorus',
  flow: true,
  greet: 'Come here, please, and don’t point. Up there, to the left of the man with the ladder, there’s a horse. Would you count the legs on it? Under your breath.',
  again: (c) => (columnEve(c) ? rotate(c, '_again', ['Don’t look at it! If you look up, then they’ll look up, and there are six thousand of them coming tomorrow.', 'I dreamed about it again. It had six, and the emperor was counting them out loud, on his fingers, and he had to go on to the other hand.']) : rotate(c, '_again', ['Somebody was pointing up there this morning, and I went and stood behind a pillar till they’d gone. It was a bird. They were pointing at a bird.', 'I’ve begun on a bridge. One pier, in the middle of the river, and that’s the only leg there is. I’ve slept four nights running.'])),
  topics: [
    { ask: 'Will the Column stay up?', say: 'Of course it will stay up. Eleven hundred tons, and you couldn’t get a knife in the joins. I don’t give that a thought. It’s the horse I get up for, at night.', once: true },
    { ask: 'Can’t you have it taken off?', say: 'Where from? There’s a man next to that leg, and he’s got the rope for the next boat. If I take off the leg I lose the whole of the Danube. It’s thirty feet up, nobody’s ever going to see it. …You saw it.', if: (c) => !!c.memory.legs, once: true },
    { ask: 'Did the emperor notice the horse?', say: 'He stood in front of it a long time. I’d had my answer ready since the winter, I’d practised it on my wife. And he said, “That’s a good strong horse.”', if: (c) => !columnEve(c), once: true },
  ],
  answers: [
    { text: 'Four.', if: (c) => !c.memory.legs, goto: 'four' },
    { text: 'Five.', if: (c) => !c.memory.legs, goto: 'five' },
  ],
  choices: [
    // mq-04 (12 May, the dedication): the door, while the Column is being sealed and guarded.
    {
      text: 'What happened to the Column’s door?',
      if: (c) => ['dawn', 'post'].includes(stage(c, MQ4) ?? '') && !c.flag('mq04-apollodorus-door'),
      goto: 'door',
    },
  ],
  nodes: {
    four: { text: 'Thank you. Thank you! …Which four?', effects: (c) => { c.memory.legs = 4; } },
    five: { text: 'Yes. That’s what I get. Moschus says one of them’s a spear, and I’ve tried it as a spear, I’ve stood over there and tried it with my eyes half shut. It’s got a hoof on it.', effects: (c) => { c.memory.legs = 5; } },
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
  greet: 'Good day. Forgive me, but you’re not condemned to death, are you? I do have to ask, and I’ve never found a nicer way to put it.',
  again: ['There was another one just now, by the spring, between two guards. He’d brought his lunch, so I’m afraid he’d been waiting for some time.', 'Would you be so kind as to walk on that side of me? Then they can all see that it’s only you, and nobody gets up.', 'I must go in, I’m afraid. It’s my turn with the fire. Junia has had it since midnight, and she’s only twelve, and she won’t say when she’s tired.'],
  topics: [
    { ask: 'Do you meet a lot of condemned people?', say: 'If one of them meets me by chance on the way, he goes free. It’s a very old law. So I come out of that door at the third hour, and there he is, by chance, with his mother, who’s been told to look surprised.', once: true },
    { ask: 'Couldn’t you go out by another door?', say: 'I did, and they had found it by the second day. You see, I have to swear that it was chance, and I can’t swear to what isn’t so. I had to say that to one of the mothers. She was very polite about it.', if: (c) => !!c.memory['_once:t0'], once: true },
    { ask: 'What do you do all day?', say: 'We keep the fire in. One puts on a log, and sits with it, and then it’s the next one’s turn. They bring you when you’re seven or so, and it’s for thirty years. I’ve done forty-one. I didn’t like to leave it.', once: true },
  ],
  bye: 'Goodbye.',
});

const WRONG_HIM = ['Marcus! How’s your father? Splendid man. We were in the army together, in, where was it. Hot. He had that thing with his ear.', 'Ah, Decimus, you’ve grown! They all do it now, I’ve noticed. Everybody’s grandson comes up to here.', 'Lucius! …No. Lucius is dead. I was at it. Very decent lunch.'];
const WRONG_HER = ['Cornelia! How’s your mother? Splendid woman. She threw a plate at me once, at the Saturnalia, and perfectly right too.', 'Ah, Tertia, you’ve grown! They all do it now, I’ve noticed. Everybody’s granddaughter comes up to here.', 'Fulvia! …No. Fulvia’s dead. I was at it. Very decent lunch.'];

const vettius = person({
  id: 'npc-patron-vettius',
  priority: 60,
  flow: true,
  greet: (c) => (female(c) ? 'Ah! Cornelia! No, don’t tell me, I never forget a face. The other one. You had that aunt at Tibur, with the parrot. Wonderful aunt. Is she dead?' : 'Ah! Publius! No, don’t tell me, I never forget a face. Gaius. You had the place at Tibur, with the steps. Wonderful steps. My wife fell down them.'),
  again: (c) => rotate(c, '_again', female(c) ? WRONG_HER : WRONG_HIM),
  topics: [
    { ask: 'What do you think of the war?', say: 'My father made a speech against it, and it went very well, and I’ve still got it, in a box. It’s the wrong war, of course, but you only have to change the names, and there’s a bit about a river that does for anybody.', once: true },
    { ask: 'That’s not your own toga, is it?', say: 'My brother’s. Mine’s been at the fuller’s nine days, so I’ve been nowhere, I’ve been in bed. And yet everybody tells me how well I spoke in the widow’s case! One word, they say. I don’t remember it at all.', if: (c) => !!c.flag('toga-known'), once: true, effects: (c) => { c.memory.court = true; } },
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
  'Four ones, that’s the Dog. Don’t look like that, everybody starts with the Dog. Have another go. Go on, I’ve got nobody else till the lamps are lit.',
  'That’s nothing. I don’t mean it’s bad, I mean I’ve been playing since I could sit up, and there isn’t a name for it.',
  'All four different! That’s the Venus! …I’ve been here since March, and I’ve never had one. It’s three asses. Take it, take it. Don’t show me.',
];

const talarius = person({
  id: 'npc-talarius',
  flow: true,
  greet: 'I can’t get up, so please don’t ask me. I’ll give you a throw, I’ll give you the time, I’ll give you anything I can reach. But I’m not getting up.',
  again: ['Is he coming? The fuller? Big man, says nothing, and there’s a smell. …No? Then stand there a minute, would you, and be in the way.', 'Stand there, would you? A bit left. You’re keeping the sun off it. It goes yellow in the sun, and then he’d know, wouldn’t he, he’d say, “Where’s that been?”', 'My leg’s gone. It went about noon yesterday, and I thought, I’ll just move it, and then I thought, what if I move it and there’s a crease?'],
  topics: [
    { ask: 'What are you sitting on?', say: 'It’s a toga. It’s a very good one. I only put it on because it was raining, and I went in the law court to get dry, and a man turned round and said, “And what does the senator think?” So I said, “No.”', once: true, effects: (c) => c.setFlag('toga-known', true) },
    { ask: 'And then what?', say: 'They wrote it down! And a widow kissed my hand, and I think I’ve given her a farm, or I’ve taken it off somebody, I don’t know, I was looking for the door.', if: (c) => !!c.memory['_once:t0'], once: true },
    { ask: 'Couldn’t you just give it back?', say: 'I was going to, I was on my way! Only they’ve asked me back for the nineteenth. It’s a will, there are four brothers. I’ve lain awake, and I’ve thought about all four of them, and I’m not sure it’s “no”.', if: (c) => !!c.memory['_once:t1'], once: true, effects: (c) => c.setFlag('toga-sat', true) },
  ],
  answers: [{ text: '(Throw the bones. 1 as.)', if: (c) => c.denarii() >= AS, goto: 'throw', effects: (c) => { if (c.pay(AS)) { const n = Number(c.memory.throws ?? 0); c.memory.throws = n + 1; if (n % THROWS.length === 2) c.receive(3 * AS); } } }],
  nodes: { throw: { text: (c) => THROWS[(Number(c.memory.throws ?? 1) - 1) % THROWS.length] } },
  bye: 'Goodbye.',
});

const hilario = person({
  id: 'npc-hilario',
  flow: true,
  greet: 'Good day, do come in, sit down, and would you mind very much not breathing in? That one’s four hundred. I lost his brother to a man with a cold.',
  again: (c) => (c.flag('pusio-ear') === 'told' ? rotate(c, '_again', ['It’s the knee. It’s a very high knee. I’ve been round there and looked at it, and I’ve told my wife, there’s plenty of boys wouldn’t try that knee.', 'There’s one rolled under there. No, don’t move your feet.']) : rotate(c, '_again', ['Did I tell you about my son? I’ve only told this side of the street so far. And the ones across the way. And the man with the water.', 'There’s one rolled under there. No, don’t move your feet.'])),
  topics: [{ ask: 'I heard you have a son.', say: 'Pusio! He went up the Colossus and touched the ear. He might have been killed! I shouted at him for an hour, I was shaking, and then I went out and told everybody as far as the fountain.', once: true }],
  choices: [
    { text: 'It was the knee.', if: (c) => c.flag('pusio-ear') === 'knee', goto: 'knee' },
    { text: 'I saw him do it. The ear.', if: (c) => c.flag('pusio-ear') === 'knee', goto: 'ear' },
  ],
  nodes: {
    knee: { text: 'The knee? …The knee. I had two men from the Porticus in here to dinner about that ear. I gave them the big oysters.', effects: (c) => c.setFlag('pusio-ear', 'told') },
    ear: { text: 'You saw it! You saw him! Sit down. No, not on that, that’s the tray. What did he do, when he got there?', choices: [{ text: 'He waved.', goto: 'waved' }, { text: 'He shouted something in it.', goto: 'waved' }], effects: (c) => c.setFlag('pusio-ear', 'backed') },
    waved: { text: 'And he never told me! That’s modesty, that is, that’s his mother’s side. He’s been off his food, he’s so modest. He can hardly look at me.' },
  },
  bye: 'Goodbye.',
});

const pusio = person({
  id: 'npc-pusio',
  flow: true,
  greet: 'You see the ear? That’s how far I got, and I’d have gone on, only it got dark. …Don’t look where I’m pointing, I’m pointing at the wrong bit. Look where I’m looking.',
  again: (c) =>
    c.flag('pusio-ear') === 'told'
      ? rotate(c, '_again', ['My father came and stood there and he said, “Show me, then,” and I said I would, only I’ve hurt my leg, and he said which leg, and I said this one. …That one.', 'He’s telling everybody it’s a very high knee. He’s been round and looked. I wish he’d just hit me.'])
      : c.flag('pusio-ear') === 'backed'
        ? rotate(c, '_again', ['He gave me a whole denarius, and he cried, and he said it was for the ear. I can’t spend it. I’ve put it under a brick, and I can feel it from my bed.', 'He’s bringing my uncle! And my uncle’s been up the mast on a grain ship, and he’s going to ask me what I held on to.'])
        : rotate(c, '_again', ['The others are only getting a longer rope. They said wait here and don’t let anybody else go up, so I’m doing that. That’s what I’m doing.', 'It’s the wind. You don’t feel it down here, but up there it goes the other way, and it’s full of pigeons.']),
  choices: [{ text: 'That’s the knee.', if: (c) => !c.flag('pusio-ear'), goto: 'knee' }],
  topics: [
    { ask: 'Are you going up again?', say: 'No! …I mean, I’ve done it now, and it wouldn’t be fair on the others, because they haven’t had a go, and I’ve got to be home.', once: true },
    { ask: 'What was it like up there?', say: 'You can’t hear anybody. And there’s a nest. And there’s a bolt, and I held on to the bolt and said all my cousins, oldest first, and when I ran out of cousins I came down.', if: (c) => !!c.flag('pusio-ear'), once: true },
  ],
  nodes: { knee: { text: 'It’s above the knee! It’s a good bit above the knee, there’s the knee, and then there’s a whole other bit, and that’s where I… Did you tell my father?', effects: (c) => c.setFlag('pusio-ear', 'knee') } },
  bye: 'Goodbye.',
});

const lurco = person({
  id: 'npc-lurco',
  flow: true,
  greet: (c) => (hourNow(c) >= 12 ? 'Seven I’ve sold since it got light, and eight I’ve bought, every one of them a bargain, and I’m going home with less than I came with! You’ve an honest face. Where did it go?' : 'Look at the back on her! You could lay a table on that! If it’s walking, it’s for sale. If it’s lying down, it’s having a rest, and it’s for sale after.'),
  again: ['She’s taken to you, that one! Look, she’s looking! They don’t do that with everybody. Two hundred and forty. I’d say two-fifty, only she’d miss you.', 'You’ve got some on your shoe. No, no, that’s good stuff, that is, there’s gardeners pay for that. You take it.', 'Seven years old, that one, lovely age. She was seven when I bought her off my cousin, and he’d had her a good while.'],
  topics: [
    { ask: 'Did you sell a calf to a man called Sextus?', say: 'In March! Lovely little thing, one white foot, sweet as a nut! How’s she getting on? …Is she? On bread?', if: (c) => !!c.flag('cow-known'), once: true },
    { ask: 'Would you buy her back?', say: 'I’d have her back tomorrow! Two hundred, at the bottom of the stairs. At the top I’d want two hundred off him, and eight men, and somebody’s door.', if: (c) => !!c.memory['_once:t0'], once: true },
    { ask: 'I heard your slave was ill.', say: 'He was dying! So I left him on the island with the god, like people do, and I left him a good blanket. And he got better! And then he’s free, that’s the law! I saw him on the bridge. He waved. He’d got my blanket.', once: true },
  ],
  bye: 'Goodbye.',
});

const today = (c: DialogueContext) => c.game.time?.dayIndex ?? 0;

const mergus = person({
  id: 'npc-mergus',
  flow: true,
  greet: 'What? Other side, I’ve got river in that ear. …No, I can see it’s a rope. Is it tied to anything? It’s meant to be tied to me.',
  again: ['Good what? …Oh, good day. I thought you said “gone away”. I thought, who has?', 'You’ll have to come round. That’s the bad one, that one’s only good for water.', 'I found the other sandal! …The sandal. I told you about the first one. No? Then there’s somebody else going about with that.'],
  topics: [
    { ask: 'What’s it like down there?', say: 'Beer? No, thank you, not before I’ve been in. …Oh, down there. Black. You go by your hands. There’s a bed under the Aemilian bridge, a good one, and when I get to the bed I go left.', once: true },
    { ask: 'What do you find?', say: 'I don’t mind. …Oh, find! Pots. And knives, off the wooden bridge, a whole heap in the one place. You’d drop one knife by accident. I’d got to fifteen when I stopped feeling about.', once: true },
    { ask: 'Do you find the straw men, from the fourteenth?', say: 'Twenty-seven, they throw in. I go along the bottom after, because it’s good rope they’re tied with, and I’ve never had more than twenty-six. I’ve been over it and over it. I don’t know who’s got the other one.', once: true },
  ],
  choices: [{ text: '(Hold the rope for him.)', if: (c) => hourNow(c) >= 4.9 && hourNow(c) < 12 && c.memory.rope !== today(c), goto: 'rope' }],
  nodes: {
    rope: { text: 'Twice is pull. Once is nothing, once is only me moving. The last boy went for his dinner.', effects: (c) => { c.memory.rope = today(c); }, next: 'rope1' },
    rope1: {
      speaker: 'narrator',
      text: 'He goes in with hardly a splash. The rope runs out and stops. After a while, it pulls once.',
      choices: [{ text: '(Pull him up.)', goto: 'early' }, { text: '(Wait.)', goto: 'wait' }],
    },
    early: { text: 'That was once! Once is nothing, once is me moving my foot! I had my hand on it! I had it by the handle!', next: 'early2' },
    early2: { text: 'No, it’s all right. It’s all right. I’d sooner have you than the one who went for his dinner.' },
    wait: {
      speaker: 'narrator',
      text: 'You count to thirty. Bubbles come up, and stop coming up. You get to forty-four, and it pulls twice.',
      choices: [{ text: '(Pull.)', goto: 'up' }],
    },
    up: sees('He comes up under a jar as big as he is, and it’s a while before he can say anything.', 'up2'),
    up2: { text: 'It’s whole! It’s still got the stopper in! Here, that’s four asses, that’s for the rope. How far did you get? Everybody counts.', effects: (c) => { c.receive(4 * AS); c.changeDisposition(6); }, choices: [{ text: 'Forty-four.', goto: 'far' }, { text: 'I wasn’t counting.', goto: 'far' }] },
    far: { text: 'My brother used to stop at sixty.' },
  },
  bye: 'Goodbye.',
});

const primigenius = person({
  id: 'npc-primigenius',
  flow: true,
  greet: 'Evening. Don’t get up. Is that your brazier? No? Only it’s lit, you see. I’ll just put a drop of water on it, and you carry on, you won’t know I’m here.',
  again: ['All out, are we? I’ll just have a feel of the wall, if it’s all the same to you. …No, that’s all right. That’s only a warm wall. That’s next door’s supper.', 'You go on talking, I’m listening, I’m only smelling. …Is that onions? That’s onions. That’s all right, then.', 'Mind the bucket, it’s just behind you. No, that’s the other bucket, that’s the sand. I do like to have a bit of sand with me.'],
  topics: [
    { ask: 'Any trouble tonight?', say: 'Nothing to worry about. There’s three or four with knives, in the burned shop off the Vicus Tuscus. We say it’s the cohort’s, because of the knives, and the cohort says it’s ours, because it’s burned.', once: true, effects: (c) => c.setFlag('hideout-known', true) },
    { ask: 'The baker gives you a loaf.', say: 'Every morning, and it’s still hot! I’ve six bakers on my round, and the others hide the wood when they see me. So I look in on him twice now. I sit by the oven with him.', if: (c) => !!c.flag('baker-loaf'), once: true },
    { ask: 'Is it a good job?', say: 'Six years with the bucket, and they make you a citizen, and I’ve done four. Now that baker, he can do it in three, just baking. And he’s in the warm. I do think about that, on a wet night.', once: true },
    { ask: 'Have you seen a bad one?', say: 'In the Subura, last August. You go up as far as you can stand it, and you shout, and you listen. We got nine down. …I do like a wet night, really.', once: true },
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
