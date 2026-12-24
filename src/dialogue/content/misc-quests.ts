/**
 * Dialogue of the v0.1 misc quests (docs/CONTENT.md §3.3):
 *   misc-meta-sudans-rixa   Bassulus and Anicetus (dlg-rixa)
 *   misc-lemuria-fabae      Florus and Thallusa (dlg-fabae)
 *   misc-insula-nutans      Prima, Callistus (dlg-nutans), Dento, the tenants
 *   misc-venus-cloacina     Ianuarius (dlg-cloacina), the Rex Cloacae
 * plus Antiochus and Moschus at the Column (v0.1-Could). Quests react to node ids:
 *
 *   npc-rixa     sideScutarii, sideParmularii, peace, cupThrown, walked
 *   npc-fabae    accept, florusLie, florusPork, florusPersuaded, florusTold (Florus); the rite (r0 …) and Thallusa's throw (g0 …) are begun by the quest
 *   npc-prima    offer
 *   npc-callistus confronted, bribed
 *   npc-dento    ordered
 *   npc-nutans-tenants  warned
 *   npc-ianuarius accept, done
 *   npc-rex-cloacae  fight, leave
 */
import { completed, female, lemuriaWindow, notStarted, outcome, questVar, rotate, running, stage } from '../../content/talk';
import { person } from '../../content/people';
import { defineDialogue, type DialogueContext } from '../types';

const RIXA = 'misc-meta-sudans-rixa';
const FABAE = 'misc-lemuria-fabae';
const NUTANS = 'misc-insula-nutans';
const CLOACINA = 'misc-venus-cloacina';

// ------------------------------------------------------------------ the fans at the Meta Sudans

const bassulus = (c: DialogueContext) => c.npcId === 'npc-bassulus';

const rixa = defineDialogue({
  id: 'npc-rixa',
  npcs: ['npc-bassulus', 'npc-anicetus'],
  priority: 80,
  start: (c) => {
    const s = stage(c, RIXA);
    if (s === 'start') return 'n0';
    if (s === 'rixa') return 'fighting';
    return outcome(c, RIXA) ? 'after' : 'idle';
  },
  nodes: {
    // Bassulus the butcher and Anicetus the tanner are brothers-in-law, and have to eat together afterwards.
    n0: {
      text: (c) =>
        bassulus(c)
          ? 'You! It’s you, you fought today! Tell him! He’s my sister’s husband and he likes the small shield! What’s it for? You can’t even get under it in the rain!'
          : 'Don’t ask him. He cuts up cows, they don’t hit back. You were in there today. If you’ve got a small one you can see, haven’t you? Isn’t that so? You can see!',
      choices: [
        { text: 'The big shield wins.', goto: 'sideScutarii' },
        { text: 'The small one. You can see.', goto: 'sideParmularii' },
        { text: 'Who’s cooking tonight, if you two have black eyes?', check: { skill: 'rhetoric', difficulty: 25, pass: 'peace', fail: 'cupThrown' } },
        { text: 'I hit people for a living. Go home.', check: { skill: 'rhetoric', difficulty: 40, kind: 'intimidate', label: 'Intimidate', pass: 'peace', fail: 'cupThrown' } },
        { text: 'I’m not in this.', goto: 'walked' },
      ],
    },
    sideScutarii: { text: 'There! There! Did you hear that? Right. Hold my belt, somebody.', effects: (c) => c.setFlag('rixa-side', 'scutarii'), end: true },
    sideParmularii: { text: 'Thank you! Years I’ve been saying it. Now I’m going to hit him, and I want everybody to remember that I was right first.', effects: (c) => c.setFlag('rixa-side', 'parmularii'), end: true },
    peace: {
      text: (c) => (bassulus(c) ? 'My sister. …She’s doing the lamb. She said not to be late, she said it twice. What time is it? What time is it?' : 'My wife. …She’s doing the lamb. If he’s got a black eye, it’ll be my fault. It’ll be my fault till the Saturnalia! What time is it?'),
      effects: (c) => {
        c.game.factions?.addReputation('plebs', 3);
        c.setFlag('rixa-outcome', 'peace');
      },
      end: true,
    },
    cupThrown: {
      text: 'Who asked you? Who threw that? Who threw that cup?',
      effects: (c) => c.setFlag('rixa-side', bassulus(c) ? 'parmularii' : 'scutarii'),
      end: true,
    },
    walked: { speaker: 'narrator', text: 'They look at each other. One of them spits on his hands, and then has to wait while the other one finds somewhere to put his hat.', effects: (c) => c.setFlag('rixa-outcome', 'walked'), end: true },
    fighting: { text: 'Not now! I’ve got him by the ear!', end: true },
    after: {
      text: (c) =>
        c.flag('rixa-outcome') === 'won'
          ? bassulus(c) ? 'My sister saw his face, and then she saw mine. We had to eat outside.' : 'I can’t hear on this side. Was I right? What did you say?'
          : bassulus(c) ? 'He still likes the small one. He passed me the salt, though.' : 'We got there in time. He talked about shields till the lamb was cold.',
      end: true,
    },
    idle: {
      text: (c) =>
        bassulus(c)
          ? rotate(c, 'bassulusIdle', ['You could sleep under a big shield. You could keep a family under it.', 'Have you met Anicetus? My sister married him. We were all surprised.', 'He’s bringing it up at dinner. I know he is.'])
          : rotate(c, 'anicetusIdle', ['Auctus was robbed. He was robbed! He had the sun in his eyes.', 'I’m in hides. You get used to it. My wife got used to it. Her brother never has.', 'Look at him. He’s holding his bread like a shield.']),
      end: true,
    },
  },
});

/** After the brawl the watch arrives (dlg-rixa-law): Verecundus by day, Primigenius after sunset. */
const rixaLaw = defineDialogue({
  id: 'npc-rixa-law',
  npcs: ['npc-verecundus', 'npc-primigenius'],
  priority: 90,
  start: (c) => (stage(c, RIXA) === 'after' ? 'law0' : ''),
  nodes: {
    law0: {
      text: 'Who started it? Don’t all talk. You. You’re the only one standing up.',
      choices: [
        { text: 'I did.', if: (c) => !!c.flag('threw-first-punch'), goto: 'lawFine' },
        { text: 'They did. Ask anybody.', if: (c) => !c.flag('threw-first-punch'), goto: 'lawClear' },
        { text: 'It was about shields. They’re all friends now.', check: { skill: 'rhetoric', difficulty: 25, pass: 'lawClear', fail: 'lawFine' } },
      ],
    },
    lawFine: { text: 'Ten denarii. Or you can walk down with me and tell it to somebody who writes slowly.', end: true },
    lawClear: { text: 'Shields? Again? Go home. And somebody fish that one out of the fountain.', end: true },
  },
});

// ------------------------------------------------------------------ Black Beans

/*
 * Florus quarrels with his father as if he were in the next room, and wants you to take his side.
 * Thallusa gives orders: she has kept house for fifty years, and you are in the way of it. Nebris, her
 * daughter, says as little as she can. The girl counts, up to nine; the boy asks.
 */
const florus = (c: DialogueContext) => c.npcId === 'npc-florus';
const metAsGhost = (c: DialogueContext) => !!questVar(c, FABAE, 'met');
const beansKept = (c: DialogueContext) => Number(questVar(c, FABAE, 'beans') ?? 0);
const father = (c: DialogueContext) => !!c.flag('fabae-father');

const decide = (what: string) => (c: DialogueContext) => {
  c.setFlag('fabae', what);
  c.setFlag('fabae-decided', true);
};

const fabae = defineDialogue({
  id: 'npc-fabae',
  npcs: ['npc-florus', 'npc-thallusa'],
  priority: 85,
  start: (c) => {
    const s = stage(c, FABAE);
    if (florus(c)) {
      if (s === 'start' && questVar(c, FABAE, 'rite')) return 'r0';
      if (s === 'choice' && c.flag('fabae-decided')) return 'f0';
      if (s === 'start' || s === 'watch' || s === 'choice') return 'waiting';
      if (outcome(c, FABAE)) return 'florusAfter';
      return 'offer';
    }
    if (s === 'watch' && metAsGhost(c)) return 'g0';
    if (s === 'choice') return c.flag('fabae-decided') ? 'told' : 't0';
    return outcome(c, FABAE) ? 'thallusaAfter' : 'thallusaIdle';
  },
  nodes: {
    // ---- Florus offers the job
    offer: {
      text: 'Mind that one, it’s only just glued! You’re not from this street, are you? Good. Then you tell me. I throw out nine handfuls of beans for my father, every year, like you’re supposed to. And every year, in the morning, there’s not a bean. Not one! What’s he do with them?',
      choices: [
        { text: 'Maybe it isn’t him.', goto: 'notHim' },
        { text: 'Was he a big man?', goto: 'big' },
        { text: 'I couldn’t say.', end: true },
      ],
    },
    notHim: { text: 'That’s what my wife used to say. Rats, she said! But a rat leaves you something. You know when you’ve had a rat.', next: 'offer2' },
    big: { text: 'He came up to about there on me! And he ate for three, and he never once said it was nice. My mother used to stand there with the spoon.', next: 'offer2' },
    offer2: {
      text: 'Stand at my door tonight, would you? After midnight, when I throw them. I can’t look round, you’re not allowed to look round, or I’d have done it years ago. I’ll give you something for it.',
      choices: [
        { text: 'All right. I’ll look for you.', goto: 'accept' },
        { text: 'And if it is him?', goto: 'ifHim' },
        { text: 'Not tonight.', end: true },
      ],
    },
    ifHim: { text: 'Then don’t tell him I sold the hammer.', choices: [{ text: 'I won’t mention the hammer. I’ll be there.', goto: 'accept' }, { text: 'I’d sooner not meet him.', end: true }] },
    accept: { text: 'After midnight, then. It’s the door with the barrels. And bring something to eat, because I’ve only got the beans, and they’re his.', end: true },
    waiting: {
      text: (c) =>
        stage(c, FABAE) === 'start' ? 'After midnight! I throw, and you look. Come and stand by the door.' : stage(c, FABAE) === 'watch' ? 'They’ve gone again! Every one! Did you see him? …Well, go back and look!' : 'Have you found out? No, don’t tell me half of it. Come back when you know.',
      end: true,
    },

    // ---- midnight: he has thrown the beans, and he mustn't look round
    r0: {
      speaker: 'narrator',
      text: 'He doesn’t turn round. Most of the last handful hit you in the face.',
      choices: [
        { text: 'Ow.', goto: 'rOw' },
        { text: 'It’s only me, Florus.', goto: 'rMe' },
        { text: '(Say nothing.)', goto: 'rNothing' },
      ],
    },
    rOw: {
      text: '…Father?',
      choices: [
        { text: 'Yes.', goto: 'rYes' },
        { text: 'No.', goto: 'rNo' },
        { text: '(Say nothing.)', goto: 'rNothing' },
      ],
    },
    rYes: {
      text: 'You sound better. You had that chest. …Father, listen, I’ve sold the hammer.',
      effects: (c) => c.setFlag('fabae-father', true),
      choices: [
        { text: 'The good hammer?', goto: 'rHammer' },
        { text: 'I forgive you.', goto: 'rForgive' },
        { text: 'Speak up.', goto: 'rSpeakUp' },
      ],
    },
    rHammer: { text: 'I knew you’d say that! Eleven years, and it’s the first thing you say! It was a good price, and I’ve got another hammer, and I’m going to bed!', end: true },
    rForgive: { text: 'What? …Who’s that? My father never forgave anybody. Who is that, stood there in the dark? No! Don’t tell me! I’m going in!', effects: (c) => c.setFlag('fabae-father', false), end: true },
    rSpeakUp: { text: 'I SAID I’VE SOLD THE HAMMER! …Oh, now I’ve woken the Syrians.', end: true },
    rNo: { text: 'He’d say that, too. He’d stand there and say “no”. Well, I’ve thrown them, and that’s that, and I’m going in.', end: true },
    rMe: { text: 'Well, don’t stand there! That’s where he stands! …Did I get you? I’m sorry. Shout if you see him. No, don’t shout.', end: true },
    rNothing: { text: 'No. He never had anything to say to me before, either. Good night, Father. There’s plenty there.', end: true },

    // ---- Thallusa has thrown an apronful of beans at a ghost
    g0: {
      text: 'You’re not dead.',
      choices: [
        { text: 'No.', goto: 'gStanding' },
        { text: 'I’m not sure. That one got me in the eye.', goto: 'gEye' },
        { text: 'I’m going to tell Florus about this.', goto: 'gTell' },
      ],
    },
    gStanding: {
      text: 'Then don’t stand there! That’s four people’s dinner you’re standing on. Lift your foot. The other one.',
      choices: [
        { text: 'I’ll pick them up.', goto: 'gPick' },
        { text: 'Whose dinner?', goto: 'gWhose' },
      ],
    },
    gEye: { text: 'Let me look. …You’ll live. Now lift your foot up, you’re on them. The other one.', choices: [{ text: 'I’ll pick them up.', goto: 'gPick' }, { text: 'Whose dinner is it?', goto: 'gWhose' }] },
    gTell: { text: 'You tell him, then. He’s asleep, and he’ll be asleep till it’s light, and these have to be there before that, so mind out of my way.', next: 'gCome' },
    gPick: { text: 'Not that one, that’s a stone. Haven’t you ever picked up a bean?', next: 'gCome' },
    gWhose: { text: 'If I stop and tell you, it’ll be breakfast.', next: 'gCome' },
    gCome: { text: 'If you’re coming, come on. You can hold the lantern side. There’s a hole in this apron, and I’ve no more thread till the Ides.', end: true },

    // ---- at the lean-to
    t0: {
      text: (c) => (metAsGhost(c) ? 'That’s them. That’s my girl, and those two are hers. Say good evening. …They’ve never had anybody to say it to.' : 'Where did you come from? You never followed me all that way! I looked, I kept looking. Sit down, you’re frightening them.'),
      next: 't1',
    },
    t1: {
      text: 'She belonged to a man on the Caelian, and he let her go in March, and he was so pleased with himself. He gave a dinner. And then the children were hungry, and it was nobody’s business. Are you going to tell Florus?',
      choices: [
        { text: 'You dropped these on the way.', if: (c) => beansKept(c) > 0, once: true, goto: 'tBeans' },
        { text: 'Have some bread.', if: (c) => c.hasItem('panis'), once: true, goto: 'tBread', effects: (c) => void c.takeItem('panis') },
        { text: '(Give her 5 denarii.)', if: (c) => c.denarii() >= 5, once: true, goto: 'gift', effects: (c) => { if (c.pay(5)) c.game.devotion?.gainPietas(5); } },
        { text: 'I’ll tell him it was his father.', goto: 'lie' },
        { text: 'What if he cooked them first?', goto: 'cooked' },
        { text: 'Let me talk to him. He might just give them to you.', goto: 'persuade' },
        { text: 'He asked me who it was. I’ll have to say.', goto: 'truth' },
      ],
    },
    tBeans: { text: (c) => (beansKept(c) > 4 ? 'All those? You came along behind me in the dark, picking them up? …Here, put them in the pot. Not that one, that’s the clean one.' : 'Oh, I thought there were more. It’s this hole. Put them in the pot, would you?'), next: 'tAnd' },
    tBread: { text: 'Break it. No, in four, she’ll say she’s had some and she won’t have. …Four! Look at me when I’m counting.', next: 'tAnd' },
    gift: { text: 'That’s a month. What do you want for it? …Well, I’m not going to argue. Nebris, look, put that in your shoe.', next: 'tAnd' },
    tAnd: { text: 'And what about Florus?', next: 't1b' },
    t1b: {
      speaker: 'narrator',
      text: 'She has gone back to the beans. She turns them over with a finger and takes out the bad ones.',
      choices: [
        { text: 'I’ll tell him it was his father.', goto: 'lie' },
        { text: 'What if he cooked them first?', goto: 'cooked' },
        { text: 'Let me talk to him. He might just give them to you.', goto: 'persuade' },
        { text: 'He asked me who it was. I’ll have to say.', goto: 'truth' },
      ],
    },
    lie: { text: 'He’ll like that. He’ll be on at him all day. And then he’ll throw me twelve handfuls, and I’ll have to have a bigger apron.', effects: decide('lie'), end: true },
    cooked: {
      text: 'Florus? He’s never cooked a thing in his life, he can’t find the pot. …You mean, tell him the old man wants them hot?',
      choices: [
        { text: 'With a bit of pork.', goto: 'cooked2' },
        { text: 'No, it’s a silly idea. I’ll just say it was his father.', goto: 'lie' },
      ],
    },
    cooked2: { text: 'He did like pork! He did, the old man, he cried once over a ham! …You’ll never do it with a straight face. Do it when he’s got his head in a barrel.', effects: decide('cooked'), end: true },
    persuade: { text: 'Talk to him! I’ve been talking to him since he was four. All right, you do it. Do it after he’s eaten.', effects: decide('persuade'), end: true },
    truth: { text: 'Then say it nicely. Say it was me, and don’t say where they are. …He won’t sell me. Who’d find him his shoes?', effects: decide('truth'), end: true },
    told: { text: 'Have you seen him yet? No, don’t tell me. Tell me after I’ve done the floor.', end: true },
    thallusaIdle: { text: (c) => rotate(c, 'thallusaIdle', ['Not on the wet bit. Go round.', 'If it’s barrels, he’s in there. If it’s money, he’s out.', 'I’ve got the fire to do, and the water, and him.']), end: true },
    thallusaAfter: {
      text: (c) => {
        if (c.flag('florus-feeds-family') && c.flag('fabae') === 'persuade') return 'He came in with a ham, and he put it down on the table, and he went out again. He never said a word. Now I don’t know if I’m to cook it or send it.';
        if (c.flag('florus-feeds-family')) return 'He stood there and stirred it himself! He put it out on the step with a spoon in it. For the ghost! I had to go round the corner.';
        if (c.flag('fabae') === 'lie') return 'Twelve handfuls, he threw. I’m seventy-one, I can’t be bending down like that. But they had it for three days.';
        return 'He hasn’t said anything, and I haven’t. He asked me where his shoes were. I think that means it’s all right.';
      },
      end: true,
    },

    // ---- Florus, afterwards
    f0: {
      text: (c) => (father(c) ? 'He was here! He talked to me, he stood just there, and he had a go at me about the hammer! …But was it him that took them? Did you see him?' : 'Well? They’ve all gone again, look! Was it him? What did he look like?'),
      choices: [
        { text: 'It was your father. He was hungry.', if: (c) => c.flag('fabae') === 'lie', goto: 'florusLie' },
        { text: 'It was him. He says they’re hard. He wants them cooked.', if: (c) => c.flag('fabae') === 'cooked', goto: 'fCooked' },
        { text: 'It isn’t your father who’s eating them, Florus. It’s two children. Let them have it.', if: (c) => c.flag('fabae') === 'persuade', check: { skill: 'rhetoric', difficulty: 40, pass: 'florusPersuaded', fail: 'florusTold' } },
        { text: 'It was Thallusa. They’re for her grandchildren.', if: (c) => c.flag('fabae') === 'truth', goto: 'florusTold' },
      ],
    },
    florusLie: { text: 'Still? After nine handfuls? Right! Twelve, then! He can have twelve, and we’ll see who gives up first! …Here, that’s for your trouble.', effects: (c) => (c.receive(5), c.game.devotion?.gainPietas(5)), end: true },
    fCooked: {
      text: 'Cooked! He never… no, that’s true, he hadn’t the teeth. He hadn’t any on this side at all. Cooked with what?',
      choices: [
        { text: 'Pork.', goto: 'florusPork' },
        { text: 'He didn’t say. He just looked at me.', goto: 'florusPork2' },
      ],
    },
    florusPork2: { text: 'He would! That’s the look. That’s the pork look, I had that every feast day till I was thirty!', next: 'florusPork' },
    florusPork: {
      text: 'Pork, on my money! And he’s dead! …All right. I’ll put it out on the step for him in the big bowl. But he can bring the bowl back.',
      effects: (c) => {
        c.receive(5);
        c.game.devotion?.gainPietas(5);
        c.setFlag('florus-feeds-family', true);
      },
      end: true,
    },
    florusPersuaded: {
      text: 'Whose children? …Thallusa’s? I didn’t know she had any. Fifty years she’s been in this house, and all she’s ever said to me is “mind the floor”. How old are they? Would they eat ham?',
      effects: (c) => {
        c.receive(15);
        c.game.devotion?.gainPietas(10);
        c.game.standing?.addFame('dist-velabrum-boarium', 5);
        c.setFlag('florus-feeds-family', true);
      },
      end: true,
    },
    florusTold: {
      text: 'Out of my father’s mouth! I’ll sell her! I’ll have her down at the dealer’s tomorrow, and I’ll get… What did she say? Did she say anything about me? …No. I can’t do it this week. He’d hear.',
      effects: (c) => {
        c.receive(10);
        if (c.flag('fabae') === 'truth') c.game.standing?.addFame('dist-velabrum-boarium', -5);
      },
      end: true,
    },
    florusAfter: {
      text: (c) => {
        const how = c.flag('fabae');
        const fed = !!c.flag('florus-feeds-family');
        if (fed && how === 'persuade') return rotate(c, 'florusAfter', ['There’s a little girl of Thallusa’s comes in here now and counts the staves for me. She gets to nine and starts again. I’m making them all in nines.', 'Do you know what children eat? I thought it was less!']);
        if (fed) return rotate(c, 'florusAfter', ['He had the lot! Pork and all, and he brought the bowl back, and it was washed! He never washed a bowl in his life! I sat down on the step.', 'He’s been much better, my father, since I’ve been cooking for him.']);
        if (how === 'lie') return rotate(c, 'florusAfter', ['Twelve handfuls, and he’s had those, too! My arm hurts. Where’s he putting it?', 'Fuscus, up the road, only throws nine, and his are still there in the morning. So whose father is it that’s hungry? Mine!']);
        return rotate(c, 'florusAfter', ['I haven’t said anything to her. She hasn’t said anything to me. I leave the beans in a bowl on the shelf now, and there’s always some gone, and nobody’s said anything.', 'Where are my shoes?']);
      },
      end: true,
    },
  },
});

/** The three under the sheet by the crossroads shrine. */
const leanTo = defineDialogue({
  id: 'npc-fabae-compitum',
  npcs: ['npc-nebris', 'npc-nebris-puella', 'npc-nebris-puer'],
  priority: 85,
  start: (c) => (c.npcId === 'npc-nebris' ? 'm0' : c.npcId === 'npc-nebris-puella' ? 'g0' : 'b0'),
  nodes: {
    m0: {
      text: (c) => (c.flag('florus-feeds-family') ? 'We had meat. All of us.' : running(c, FABAE) || outcome(c, FABAE) ? 'She shouldn’t be out at night. I tell her.' : 'We’re not doing any harm here.'),
      choices: [
        { text: 'Are you ill?', once: true, goto: 'mIll' },
        { text: 'I’ll let you be.', end: true },
      ],
    },
    mIll: { text: 'It’s only the cough. It’s better when it’s dry.', end: true },
    g0: {
      text: 'Six, seven, eight, nine. One, two, three…',
      choices: [
        { text: 'What comes after nine?', goto: 'gTen' },
        { text: 'What are you counting?', goto: 'gWhat' },
        { text: 'Carry on.', end: true },
      ],
    },
    gTen: { text: 'One.', end: true },
    gWhat: { text: 'Beans. When we’ve got them. When we haven’t, I do it anyway, so I don’t forget.', end: true },
    b0: {
      text: (c) => (questVar(c, FABAE, 'met') ? 'Are you the ghost? Nonna said she got you in the eye.' : 'Are you a ghost? Nonna says there’s one at the cooper’s.'),
      choices: [
        { text: 'Yes.', goto: 'bYes' },
        { text: 'No.', goto: 'bNo' },
      ],
    },
    bYes: { text: 'You’ve got boots on.', end: true },
    bNo: { text: 'That’s all right. You can still sit here.', end: true },
  },
});

// ------------------------------------------------------------------ the Leaning Insula

// Iulia Prima talks low, because the house does not like noise, and has moved everybody to the good side of the room.
const prima = defineDialogue({
  id: 'npc-prima',
  npcs: ['npc-prima'],
  priority: 80,
  start: (c) => {
    const s = stage(c, NUTANS);
    if (s && ['start', 'callistus', 'aedile', 'evacuate'].includes(s)) return `p-${s}`;
    if (outcome(c, NUTANS) === 'done') return 'thanks';
    if (outcome(c, NUTANS) === 'bribed' || outcome(c, NUTANS) === 'collapsed') return 'cursed';
    return 'offer';
  },
  nodes: {
    offer: {
      text: 'Could you talk a bit lower? It doesn’t like noise. No, it’s not the baby. It’s the wall.',
      choices: [
        { text: 'What’s wrong with the wall?', goto: 'o1' },
        { text: 'I’ll be quiet, then.', end: true },
      ],
    },
    o1: {
      text: 'It goes out. We all eat on this side now, and if one of the children goes over there, somebody has to come back. My husband was a builder. He propped it with his own beam, and he said, two years. That’s four years ago.',
      choices: [
        { text: 'Have you told anybody?', goto: 'o2', once: true },
        { text: 'Let me look.', goto: 'offerAccept' },
        { text: 'You should move.', end: true },
      ],
    },
    o2: { text: 'I tell Callistus, he takes the rent. He says that it’s settling. I say, where is it settling to?', next: 'o1' },
    offerAccept: { text: 'Would you? Look at it from the street: behind the shop, and the prop under the stair, and the crack at the top. Three things. They might listen to three things. Don’t lean on any of them.', end: true },
    'p-start': { text: 'Behind the shop, under the stair, the crack at the top. And my floor, if you’ve got a coin. Put it down and see where it goes.', end: true },
    'p-callistus': { text: 'You’ve seen it. So it isn’t me. Go and tell Callistus, he’ll be across the road. He’s always across the road. He won’t stand on this side.', end: true },
    'p-aedile': { text: 'There’s an aediles’ man in the Forum, Dento, by the Rostra. I went once. He was having his lunch.', end: true },
    'p-evacuate': { text: 'Today? Before dark? …Get your shoes. No, not that way round. One at a time, and go down on the left. I’ve practised this with them. We called it the cat game.', end: true },
    thanks: {
      text: 'I stood in the street and I heard our side go. There was nobody in it. He’d have been so cross, he put that beam in himself. Here, this was his, he wore it to work. I’m shouting! Listen to me! I can shout!',
      effects: (c) => {
        if (!c.flag('prima-fascinum')) {
          c.giveItem('fascinum');
          c.setFlag('prima-fascinum', true);
        }
      },
      end: true,
    },
    cursed: { speaker: 'narrator', text: 'She sees you, and picks up the smaller child, and goes in. She does not say anything, not even quietly.', end: true },
  },
});

// Callistus takes the rent. It is always settling, somebody is always coming on market day, and he always stands across the road.
const callistus = defineDialogue({
  id: 'npc-callistus',
  npcs: ['npc-callistus'],
  priority: 80,
  start: (c) => (stage(c, NUTANS) === 'callistus' ? 'n0' : outcome(c, NUTANS) ? 'after' : 'idle'),
  nodes: {
    n0: {
      text: 'Lovely old house. It’s settling, that’s all. They all settle. Come over here, you get a much better view of it from here.',
      choices: [
        { text: 'It’s coming down. Get somebody in now.', check: { skill: 'rhetoric', difficulty: 40, pass: 'n1', fail: 'n2' } },
        { text: 'Come and stand under it with me.', check: { skill: 'rhetoric', difficulty: 40, kind: 'intimidate', label: 'Intimidate', pass: 'n1', fail: 'n2' } },
        { text: 'I’m telling the aediles.', goto: 'n3' },
      ],
    },
    n1: { text: 'There’s a man coming on market day. He’s very good. He was coming last market day, but he hurt his back, on another house.', next: 'n3' },
    n2: { text: 'No, no. I’ve got a knee. You go, if you like, I’ll watch.', next: 'n3' },
    n3: {
      text: 'You don’t want to bother the aediles with it. They’ll shut it, and then where do they all go? Ten denarii. That’s from me, out of my own pocket. Well, out of theirs.',
      choices: [
        { text: '(Take the money.)', goto: 'bribed', effects: (c) => { c.receive(10); c.setFlag('nutans-bribed', true); } },
        { text: 'Keep it.', goto: 'confronted' },
      ],
    },
    confronted: { text: 'Well, you’ve got to do what you think. Would you go round by the back? If you slam that door it sets it off.', end: true },
    bribed: { text: 'There. Now we can all sleep. I don’t sleep here, myself, I’m over by the river.', end: true },
    after: { text: (c) => (outcome(c, NUTANS) === 'bribed' ? 'I said market day. Everybody heard me say market day.' : 'I’m not Callistus. He’s moved.'), end: true },
    idle: {
      text: (c) => rotate(c, 'callistusIdle', ['Are you looking for a room? There’s one free at the top. Very airy.', 'It’s settling. You can hear it settle, at night, when it’s quiet.', 'There’s a man coming on market day.']),
      end: true,
    },
  },
});

// Dento, the aediles' man, is trying to eat. A wall is his once it is in the street, and not before.
const dento = defineDialogue({
  id: 'npc-dento',
  npcs: ['npc-dento'],
  priority: 80,
  start: (c) => (stage(c, NUTANS) === 'aedile' ? 'report' : 'idle'),
  nodes: {
    report: {
      text: (c) => (Number(questVar(c, NUTANS, 'evidence')) >= 4 ? 'Mm? Wait. …Is it down yet? If it’s in the street, it’s mine. If it’s still up, it’s his. How many cracks? Oh. That’s a lot of cracks. I’ve only just sat down.' : 'Mm? Wait. …Is it down yet? If it’s in the street, it’s mine. If it’s still up, it’s his. I’ve only just sat down.'),
      choices: [
        { text: 'There’s no brick in that wall. It’s rubble, with plaster on.', if: (c) => !!c.flag('nutans-fabrica'), goto: 'ordered' },
        { text: 'I counted them. And his man offered me ten denarii not to tell you.', if: (c) => Number(questVar(c, NUTANS, 'evidence')) >= 4 && !c.flag('nutans-fabrica'), check: { skill: 'rhetoric', difficulty: 10, pass: 'ordered', fail: 'refused' } },
        { text: 'It’s going to be in the street tonight.', if: (c) => Number(questVar(c, NUTANS, 'evidence')) < 4 && !c.flag('nutans-fabrica'), check: { skill: 'rhetoric', difficulty: 25, pass: 'ordered', fail: 'refused' } },
        { text: 'The Prefect of the City asked me to look at it.', check: { skill: 'rhetoric', difficulty: 40, kind: 'lie', label: 'Lie', pass: 'ordered', fail: 'refused' } },
        { text: 'Have your lunch on me.', bribe: { amount: 5, goto: 'ordered' } },
      ],
    },
    ordered: { text: 'All right. All right! There. “Everybody out before dark.” That’s cheese on it, it’s still an order. They won’t believe you. I had one who went back in for his hat.', effects: (c) => c.setFlag('dento-order', true), end: true },
    refused: { text: 'Then it’s up. If it’s up, it’s up. Come back when I’ve finished this.', end: true },
    idle: {
      text: (c) => rotate(c, 'dentoIdle', ['Is it on fire? That’s the watch. Is it wet? That’s the water board. Is it lunch? Go away.', 'I had a balcony yesterday. It was in the street, so it was mine.', 'Do you want this olive? I’ve gone off them.']),
      end: true,
    },
  },
});

/** The tenants who must be warned (the evacuation: four households, one of them Prima's own). */
const cobbler = (c: DialogueContext) => c.npcId === 'npc-sutor-nutans';
const tenants = defineDialogue({
  id: 'npc-nutans-tenants',
  npcs: ['npc-sutor-nutans', 'npc-senes-nutans', 'npc-syri-nutans'],
  priority: 80,
  start: (c) => (stage(c, NUTANS) === 'evacuate' ? (c.memory.warned ? 'gone' : c.npcId === 'npc-syri-nutans' ? 'syri' : 'warn') : outcome(c, NUTANS) === 'done' ? 'after' : 'idle'),
  nodes: {
    warn: {
      text: (c) =>
        cobbler(c)
          ? 'Mm. Wait, I’ve got nails in. Out? I can’t go out. I’ve got eleven left shoes here and I’m just starting on the rights.'
          : 'Gnaeus! There’s somebody here says we’ve got to go out! He says no. He says he’s been out.',
      choices: [
        { text: 'It’s an order from the aediles. Before dark.', if: (c) => !!c.flag('dento-order'), goto: 'warned' },
        { text: 'It’s coming down. Take what you can carry.', check: { skill: 'rhetoric', difficulty: 10, pass: 'warned', fail: 'unconvinced' } },
      ],
    },
    unconvinced: { text: (c) => (cobbler(c) ? 'That’s just the plaster. It gets in the glue, but you can pick it out.' : 'Gnaeus! He says it’s coming down! …He says, is it the rent?'), next: 'warn' },
    // Abdes is from Antioch, where the ground itself moves.
    syri: {
      text: 'Good morning. This? This is nothing. We are from Antioch. In Antioch the street goes up and down. You stand in the door, so, and you wait.',
      choices: [
        { text: 'There won’t be a door. Bring the children.', check: { skill: 'rhetoric', difficulty: 10, pass: 'warned', fail: 'unconvinced2' } },
        { text: '(Show him the aediles’ order.)', if: (c) => !!c.flag('dento-order'), goto: 'warned' },
      ],
    },
    unconvinced2: { text: 'My wife is asking if the street is moving. No? Then she is making the bread.', next: 'syri' },
    warned: {
      text: (c) =>
        cobbler(c)
          ? 'Who’s going to want eleven left shoes? All right. All right! Take the other end of this bench.'
          : c.npcId === 'npc-syri-nutans'
            ? `${c.flag('dento-order') ? 'In Antioch it does not come with a letter.' : 'In Antioch nobody comes to tell you.'} We will go. Thank you. She is bringing the bread as it is.`
            : 'Gnaeus, get up. Get up! We’re going to my sister’s. Yes, you do have to.',
      effects: (c) => (c.memory.warned = true),
      end: true,
    },
    gone: { text: (c) => (cobbler(c) ? 'I’m going! I’m counting them!' : c.npcId === 'npc-syri-nutans' ? 'We are going up for the bread. One minute. In Antioch it is over in one minute.' : 'We’re on our way. He’s putting on the other shoe.'), end: true },
    after: {
      text: (c) =>
        cobbler(c)
          ? 'All eleven, not a mark on them. Now I’ve only got the rights to do.'
          : c.npcId === 'npc-syri-nutans'
            ? 'We have found a room by the river. The floor is flat. My wife does not trust it.'
            : 'We’re at my sister’s now. He’s hung the door. She had a door.',
      end: true,
    },
    idle: {
      text: (c) =>
        cobbler(c)
          ? rotate(c, 'tenantCobbler', ['Mm. Nails. Sorry.', 'I put a shoe down there last night. It was over here this morning.'])
          : c.npcId === 'npc-syri-nutans'
            ? rotate(c, 'tenantSyri', ['It is a good house. It moves very little.', 'My wife asks if you have eaten. She will ask again.'])
            : rotate(c, 'tenantSenes', ['Forty years on this stair. Gnaeus! How many years? He says it’s the Nones.', 'Miss out the third step, dear. We all miss out the third step.']),
      end: true,
    },
  },
});

// ------------------------------------------------------------------ What Venus Hides

// Ianuarius is in love with a drain, and has stopped noticing the smell.
const ianuarius = defineDialogue({
  id: 'npc-ianuarius',
  npcs: ['npc-ianuarius'],
  priority: 80,
  start: (c) => {
    const s = stage(c, CLOACINA);
    if (s === 'cache') return 'd0';
    if (s) return 'busy';
    return completed(c, CLOACINA) ? 'after' : 'greet';
  },
  nodes: {
    greet: {
      text: 'You can come closer. People stand over there to talk to me, I don’t know what it is. Listen, somebody’s been at my grate!',
      choices: [
        { text: 'What’s happened to it?', goto: 'n0' },
        { text: 'I’m all right here.', end: true },
      ],
    },
    n0: {
      text: 'By the little Venus, there. The bolt’s been oiled. I never oil it! She doesn’t like oil. Somebody’s going up and down in the night, and not wiping their feet.',
      choices: [
        { text: 'I’ll watch it tonight.', goto: 'accept' },
        { text: 'What’s down there?', goto: 'n2' },
        { text: 'You call the drain “she”?', goto: 'n3', once: true },
      ],
    },
    n2: { text: 'Oh, it’s beautiful. It’s all one arch, you could drive a cart through. Three of them come together in the middle and you can hear it from the steps. I took my wife once.', next: 'n0' },
    n3: { text: 'You go down there every day for nineteen years and call her “it”.', next: 'n0' },
    accept: {
      text: 'They’ll come in the second watch, when the baths have shut. Don’t go down after them, go round by the river, where she comes out. There’s steps. This is my key. It’s my only key, I’ve had it since I started. And a torch. Say good evening to her when you go in. You needn’t, but I do.',
      effects: (c) => {
        if (!c.hasItem('clavis-cloacae')) c.giveItem('clavis-cloacae');
        if (!c.hasItem('fax')) c.giveItem('fax', 2);
      },
      end: true,
    },
    busy: { text: 'Have you seen them? Is she all right? There’s no hurry. I’ll just stand here.', end: true },
    after: { text: (c) => rotate(c, 'cloacinaAfter', ['She’s running lovely. I was down there till noon.', 'You can come closer, you know. You of all people.']), end: true },
    d0: {
      text: 'A throne? Out of benches? On my steps? And he’s had all that wool in the water, no wonder she’s been so slow. Here’s thirty. I was going to buy her a new grate, but there’s nothing wrong with the old one, is there?',
      effects: (c) => {
        if (!c.flag('cloacina-paid')) {
          c.receive(30);
          c.game.standing?.addFame('dist-forum-romanum', 10);
          c.setFlag('cloacina-paid', true);
        }
      },
      end: true,
    },
  },
});

// The king of the drain has manners, three subjects and a cold.
const rex = defineDialogue({
  id: 'npc-rex-cloacae',
  npcs: ['npc-rex-cloacae'],
  priority: 80,
  start: () => 'n0',
  nodes: {
    n0: {
      text: 'You bow. Not that low, mind the carpet. Saturninus the First. Have you brought anything? People bring something. Socks are good.',
      choices: [
        { text: 'I want the clothes back, and that crown.', check: { skill: 'rhetoric', difficulty: 55, kind: 'intimidate', label: 'Intimidate', pass: 'leave', fail: 'fight' } },
        { text: 'They’re going to flush it at dawn. All of it. Go up now.', check: { skill: 'rhetoric', difficulty: 55, pass: 'leave', fail: 'fight' } },
        { text: '(Draw steel.)', goto: 'fight' },
      ],
    },
    leave: { text: 'Can I tell you something? I’ve had this cough since the Kalends. Take it, take the lot, there’s a key in the box. Is it sunny in the Forum?', effects: (c) => c.setFlag('rex-cloacae-fate', 'parleyed'), end: true },
    // (the quest makes a fight of it)
    fight: { text: 'In my own throne room! With your boots on!', end: true },
  },
});

// ------------------------------------------------------------------ the Column (v0.1-Could)

// Antiochus looks at everybody as something to carve; Moschus wants them all the same height.
const antiochus = person({
  id: 'npc-antiochus',
  flow: true,
  greet: 'Turn your head. No, the other way. Who gave you that ear? I could use that ear. There’s a Dacian on the ninth turn who hasn’t got one yet.',
  again: ['It’s you. It’s the ear.', 'Hold still a moment. No, it’s gone, you moved.'],
  topics: [
    { ask: 'Did you carve the Column?', say: 'Some of the faces. They want them all alike, and I start out like that, and then it’s a man I bought a melon off.' },
    { ask: 'Is anybody you know up there?', say: 'My brother. Fourth turn, third from the left, he’s got a mule. You can’t see him from down here. Moschus can’t either, so don’t point.', once: true },
  ],
  bye: 'Goodbye.',
});

const moschus = person({
  id: 'npc-moschus',
  flow: true,
  greet: 'One of them’s laughing. I was up there with the string this morning, and there’s a man on the fourth turn, and he’s laughing. Nobody laughs in Dacia!',
  again: ['Same height. Is that so hard? Same height!', 'It isn’t a leg. It’s a spear.'],
  topics: [
    { ask: 'What will you do about him?', say: 'Have his mouth done again. Then he’ll look as if he’s got toothache, and that’s allowed.' },
    { ask: 'How do you know it’s straight?', say: 'String. I’ve got a hundred feet of string and I’ve never been out by more than a thumb. Look at it. Don’t put your head on one side!' },
  ],
  bye: 'Goodbye.',
});


export default [rixa, rixaLaw, fabae, leanTo, prima, callistus, dento, tenants, ianuarius, rex, antiochus, moschus];
