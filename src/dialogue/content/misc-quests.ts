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
    n0: {
      text: (c) =>
        bassulus(c)
          ? '(A big man in a blood-stained tunic, a painted rectangular shield tied round his arm.) You! You fought at the Ludus today. Tell this tanner the big shield wins. Scutarii!'
          : '(A thin man in a brown tunic that stinks of the tannery, a little square shield painted on a board at his neck.) Don’t listen to the butcher. Tell him Auctus was robbed! Parmularii!',
      choices: [
        { text: 'The big shield wins. Scutarii!', goto: 'sideScutarii' },
        { text: 'Auctus was robbed. Parmularii!', goto: 'sideParmularii' },
        { text: 'Both shields lost to me today. Drink to the winner, not the shield.', check: { skill: 'rhetoric', difficulty: 25, pass: 'peace', fail: 'cupThrown' } },
        { text: 'Shut up, both of you, or I’ll show you how I won.', check: { skill: 'rhetoric', difficulty: 40, kind: 'intimidate', label: 'Intimidate', pass: 'peace', fail: 'cupThrown' } },
        { text: 'Not my fight.', goto: 'walked' },
      ],
    },
    sideScutarii: { text: 'Ha! Then let’s teach them! Scutarii, to me!', effects: (c) => c.setFlag('rixa-side', 'scutarii'), end: true },
    sideParmularii: { text: 'Ha! Then let’s teach them! Parmularii, to me!', effects: (c) => c.setFlag('rixa-side', 'parmularii'), end: true },
    peace: {
      speaker: 'player',
      text: '(A pause. Then Bassulus laughs and slaps Anicetus on the back.) “The winner! Wine for the winner!”',
      effects: (c) => {
        c.game.factions?.addReputation('plebs', 3);
        c.setFlag('rixa-outcome', 'peace');
      },
      end: true,
    },
    cupThrown: {
      text: 'Who asked you? (Someone throws a cup. The brawl starts around you.)',
      effects: (c) => c.setFlag('rixa-side', bassulus(c) ? 'parmularii' : 'scutarii'),
      end: true,
    },
    walked: { text: '(They shrug, spit on their hands and start without you.)', effects: (c) => c.setFlag('rixa-outcome', 'walked'), end: true },
    fighting: { text: 'Get out of the way or get in it!', end: true },
    after: {
      text: (c) =>
        c.flag('rixa-outcome') === 'won'
          ? bassulus(c) ? 'Scutarius! Wine for the scutarius!' : 'The parmularii owe you a drink. And a cheer.'
          : 'Big shield, small shield. It doesn’t matter. It’s Rome.',
      end: true,
    },
    idle: {
      text: (c) =>
        bassulus(c)
          ? rotate(c, 'bassulusIdle', ['Big shield, big heart! Scutarii!', 'A thraex is a rat with a hat.', 'The murmillo stands. The thraex runs. Which would you marry?'])
          : rotate(c, 'anicetusIdle', ['Small shield, quick feet! Parmularii!', 'The murmillo is a fish in a pot. We eat fish.', 'Did you see Auctus today? Robbed, I tell you. Robbed!']),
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
      text: 'Brawling at the Meta. In front of the amphitheatre. Who started it?',
      choices: [
        { text: 'I did.', if: (c) => !!c.flag('threw-first-punch'), goto: 'lawFine' },
        { text: 'They did. Ask anyone.', if: (c) => !c.flag('threw-first-punch'), goto: 'lawClear' },
        { text: 'Fans being fans, officer. Nobody’s hurt.', check: { skill: 'rhetoric', difficulty: 25, pass: 'lawClear', fail: 'lawFine' } },
      ],
    },
    lawFine: { text: 'Ten denarii for the peace of the city. Pay, or walk with me.', end: true },
    lawClear: { text: 'Fine. Go home. All of you.', end: true },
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
      text: '(A slight woman in a blue-green tunic, a grey palla over her head, stands on the stair with a distaff and a look that could crack plaster.) Another crack. Sleep easy, says Callistus. I’ll sleep easy in my tomb. Children! Away from that wall!',
      choices: [
        { text: 'This wall is cracked?', goto: 'o1' },
        { text: 'Vale.', end: true },
      ],
    },
    o1: {
      text: 'From the cellar to the roof. The floors slope. The props are oak and the oak is bowing. My husband built half the Forum; he couldn’t afford to live in a wall that stands. Callistus says it has been like this since Domitian. I say that’s exactly the trouble.',
      choices: [
        { text: 'Let me look.', goto: 'offerAccept' },
        { text: 'It’s not my business.', end: true },
      ],
    },
    offerAccept: { text: 'Then look. Find me something I can carry to the aediles. The ground-floor wall behind the taberna, the bowed prop on the stair, the crack in the top flat you can put a hand into. Find three, and I’ll find the nerve.', end: true },
    'p-start': { text: 'The wall behind the taberna, the prop on the stair, the crack on the top floor. Three, and we have something to show. Please hurry; it’s getting worse.', end: true },
    'p-callistus': { text: 'You found enough? Then take it to Callistus. He’ll laugh. Let him.', end: true },
    'p-aedile': { text: 'Dento, the aediles’ man, in the Forum by the Rostra. He hates scandal more than he hates work. Tell him everything.', end: true },
    'p-evacuate': { text: 'They won’t believe me. They won’t believe you. But they will move, if it’s dusk and the plaster’s coming down. Hurry!', end: true },
    thanks: {
      text: '(Her eyes are red but her voice is steady.) The back of the insula came down in the first watch, and nobody was under it. You did that. Take this: my husband’s fascinum. He wore it every day he worked on the Forum. It never helped. It might help you.',
      effects: (c) => {
        if (!c.flag('prima-fascinum')) {
          c.giveItem('fascinum');
          c.setFlag('prima-fascinum', true);
        }
      },
      end: true,
    },
    cursed: { text: '(She turns her back. A child coughs, somewhere in the dust.)', end: true },
  },
});

const callistus = defineDialogue({
  id: 'npc-callistus',
  npcs: ['npc-callistus'],
  priority: 80,
  start: (c) => (stage(c, NUTANS) === 'callistus' ? 'n0' : outcome(c, NUTANS) ? 'after' : 'idle'),
  nodes: {
    n0: {
      text: 'Cracks? Every wall in Rome has cracks. It’s how you know it’s a wall. Sleep easy.',
      choices: [
        { text: 'Fix it now, before you’re explaining corpses to the aediles.', check: { skill: 'rhetoric', difficulty: 40, pass: 'n1', fail: 'n2' } },
        { text: 'Fix it, or I’ll fix you.', check: { skill: 'rhetoric', difficulty: 40, kind: 'intimidate', label: 'Intimidate', pass: 'n1', fail: 'n2' } },
        { text: 'I’m taking this to the aediles.', goto: 'n3' },
      ],
    },
    n1: { text: '…I’ll send for the builders. After the Ides. Possibly.', next: 'n3' },
    n2: { text: 'Do. The aediles love a story.', next: 'n3' },
    n3: {
      text: 'Listen. Ten denarii, and you never climbed these stairs. The master is a senator; you don’t want to know which.',
      choices: [
        { text: '(Take the money.)', goto: 'bribed', effects: (c) => { c.receive(10); c.setFlag('nutans-bribed', true); } },
        { text: 'Keep it.', goto: 'confronted' },
      ],
    },
    confronted: { text: 'Suit yourself. Nobody likes a hero. They get hurt at the wrong end of the stair.', end: true },
    bribed: { text: 'A sensible person. Sleep easy.', end: true },
    after: { text: (c) => (outcome(c, NUTANS) === 'bribed' ? 'Sleep easy. Sleep easy. The master is a senator.' : '(He looks past you, at the dust, and keeps walking.)'), end: true },
    idle: {
      text: (c) => rotate(c, 'callistusIdle', ['Sleep easy, sleep easy. The props are oak.', 'The rent is due on the Kalends. The repairs are due on the Greek Kalends.', 'The master is a senator. Senators don’t do walls.']),
      end: true,
    },
  },
});

const dento = defineDialogue({
  id: 'npc-dento',
  npcs: ['npc-dento'],
  priority: 80,
  start: (c) => (stage(c, NUTANS) === 'aedile' ? 'report' : 'idle'),
  nodes: {
    report: {
      text: (c) => `Short measure? … No. The Leaning Insula, you say. (He sighs like a man being asked to lift something.) I’ve eleven walls to inspect and a toga to keep clean. ${Number(questVar(c, NUTANS, 'evidence')) >= 4 ? 'You’ve brought … a good deal of evidence, citizen.' : 'What have you got?'}`,
      choices: [
        { text: 'The ground-floor wall is rubble with no bonding course. Cheap work. I’ve seen better in a pigsty.', if: (c) => !!c.flag('nutans-fabrica'), goto: 'ordered' },
        { text: 'I’ve found more than three cracks, and the owner’s man tried to pay me off. Do you want that on your aedile’s tablet?', if: (c) => Number(questVar(c, NUTANS, 'evidence')) >= 4 && !c.flag('nutans-fabrica'), check: { skill: 'rhetoric', difficulty: 10, pass: 'ordered', fail: 'refused' } },
        { text: 'It will fall on the public. The aediles answer for that.', if: (c) => Number(questVar(c, NUTANS, 'evidence')) < 4 && !c.flag('nutans-fabrica'), check: { skill: 'rhetoric', difficulty: 25, pass: 'ordered', fail: 'refused' } },
        { text: 'The Prefect of the City has taken an interest in the insula. (A lie.)', check: { skill: 'rhetoric', difficulty: 40, kind: 'lie', label: 'Lie', pass: 'ordered', fail: 'refused' } },
        { text: 'For the paperwork. (Bribe)', bribe: { amount: 5, goto: 'ordered' } },
      ],
    },
    ordered: { text: '…All right, all right. I’ll see the order cut. Empty it before dark. The tenants won’t believe it; they never do. (He writes, grimacing.) If it falls down, it’s my aedile’s fault. If it’s my aedile’s fault, it’s mine.', effects: (c) => c.setFlag('dento-order', true), end: true },
    refused: { text: 'It’s late, citizen, and a wall has never yet fallen on the day it was reported. Come back with something I can read.', end: true },
    idle: {
      text: (c) => rotate(c, 'dentoIdle', ['Short measure? Show me. No, show me with witnesses.', 'Taverns, brothels, weights and walls. The aediles do everything, and I do it for them.', 'If it falls down, it’s my aedile’s fault. If it’s my aedile’s fault, it’s mine.']),
      end: true,
    },
  },
});

/** The tenants who must be warned (the evacuation: four households, one of them Prima's own). */
const tenants = defineDialogue({
  id: 'npc-nutans-tenants',
  npcs: ['npc-sutor-nutans', 'npc-senes-nutans', 'npc-syri-nutans'],
  priority: 80,
  start: (c) => (stage(c, NUTANS) === 'evacuate' ? (c.memory.warned ? 'gone' : c.npcId === 'npc-syri-nutans' ? 'syri' : 'warn') : 'idle'),
  nodes: {
    warn: {
      text: (c) => (c.npcId === 'npc-sutor-nutans' ? '(A cobbler at his last, his mouth full of nails.) Out? Out of where? I’ve eleven pairs to finish by the Ludi. What wall?' : '(An old couple on the stair, a lamp and a bundle between them.) The aedile’s man says empty the building? Wife, did you hear? He says the wall will fall.'),
      choices: [
        { text: 'The aediles ordered it. Out, before dark.', if: (c) => !!c.flag('dento-order'), goto: 'warned' },
        { text: 'It’s coming down. Take what matters and go.', check: { skill: 'rhetoric', difficulty: 10, pass: 'warned', fail: 'unconvinced' } },
      ],
    },
    unconvinced: { text: 'Every wall in Rome has a crack. I’m not leaving my last.', next: 'warn' },
    syri: {
      text: '(A man in a long striped tunic, his wife behind him, two children clinging to her skirts. He speaks little Latin and holds up both hands.) Wall? What wall? We stay.',
      choices: [
        { text: '(Point at the crack, then at the children, then at the street.) Out. Now.', check: { skill: 'rhetoric', difficulty: 10, pass: 'warned', fail: 'unconvinced2' } },
        { text: '(Show him the aediles’ order.)', if: (c) => !!c.flag('dento-order'), goto: 'warned' },
      ],
    },
    unconvinced2: { text: '(He shakes his head, but looks at the crack twice.) We… stay.', next: 'syri' },
    warned: { text: '…All right. All right. Gods keep you.', effects: (c) => (c.memory.warned = true), end: true },
    gone: { text: 'We’re going. Leave us.', end: true },
    idle: { text: (c) => rotate(c, 'tenantIdle', ['The stairs are a bit steep, but you get used to them.', 'It creaks. Houses creak. Don’t they?', 'Mind the third step. It’s not a step so much as a suggestion.']), end: true },
  },
});

// ------------------------------------------------------------------ What Venus Hides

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
      text: '(A stocky man in leather leggings to the thigh with a long iron hook and a lantern.) The old lady’s been here since the kings. She’ll outlast the lot of us. Someone’s been lifting my grate. My grate!',
      choices: [
        { text: 'Tell me about the grate.', goto: 'n0' },
        { text: 'Vale.', end: true },
      ],
    },
    n0: {
      text: 'My grate! The one by the little Venus. Scratches on the iron, and the bolt oiled, and I never oil it. Someone’s using my lady as a front door.',
      choices: [
        { text: 'I’ll watch it tonight.', goto: 'accept' },
        { text: 'What’s down there?', goto: 'n2' },
      ],
    },
    n2: { text: 'The oldest drain in the world. Kings built it. Venus guards the gate. And lately, somebody’s kingdom.', next: 'n0' },
    accept: {
      text: 'Second watch is when the bath-thieves come home. Take my key if you go down. And a torch. The rats respect a torch.',
      effects: (c) => {
        if (!c.hasItem('clavis-cloacae')) c.giveItem('clavis-cloacae');
        if (!c.hasItem('fax')) c.giveItem('fax', 2);
      },
      end: true,
    },
    busy: { text: 'Mind the rats. And the king. They say there’s a king down there, can you imagine.', end: true },
    after: { text: 'The old lady’s quiet. Bless you, whoever you are. Mind the grate when you pass.', end: true },
    d0: {
      text: 'You came up out of her mouth in one piece? Then she let you out. She doesn’t always.',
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

const rex = defineDialogue({
  id: 'npc-rex-cloacae',
  npcs: ['npc-rex-cloacae'],
  priority: 80,
  start: () => 'n0',
  nodes: {
    n0: {
      text: 'Welcome to my kingdom. Leave the way you came and keep your purse, or stay and lose both.',
      choices: [
        { text: 'You’ll hand over the stolen clothes and the king’s crown, or I’ll take them.', check: { skill: 'rhetoric', difficulty: 55, kind: 'intimidate', label: 'Intimidate', pass: 'leave', fail: 'fight' } },
        { text: 'The curators want their drain back. Surrender, and you’ll live.', check: { skill: 'rhetoric', difficulty: 55, pass: 'leave', fail: 'fight' } },
        { text: '(Draw steel.)', goto: 'fight' },
      ],
    },
    leave: { text: 'Above, Caesar. Below, me. Take the key and go, and tell the old lady I paid my rent.', effects: (c) => c.setFlag('rex-cloacae-fate', 'parleyed'), end: true },
    fight: { text: 'Open the sluice and we’ll all go swimming!', effects: (c) => c.attack(), end: true },
  },
});

// ------------------------------------------------------------------ the Column (v0.1-Could)

const antiochus = person({
  id: 'npc-antiochus',
  greet: '(A slight man with marble dust in his grey-flecked curls and a drill bow.) Four hundred soldiers on that spiral, and one of them is my brother. Antiochus of Aphrodisias. Marble remembers everything. That’s the trouble with it.',
  topics: [
    { ask: 'You carved the frieze?', say: 'I carve faces. The master wants a hundred identical faces. The army didn’t have identical faces. Mine is a good one. It’s the third from the left on the fourth turn, and he is not going to survive the recut.' },
    { ask: 'Your brother?', say: 'Philon. A carter, once. He joined the army to see the world and the world gave him a spear. He’s carved in the marble now, and the foreman wants him recut by dawn.', once: true },
  ],
});

const moschus = person({
  id: 'npc-moschus',
  greet: '(A heavy man with a chalk line and a mallet.) Recut by dawn. Those are the orders, and orders don’t have brothers. The dedication waits for no chisel.',
  topics: [{ ask: 'What are you recutting?', say: 'A face. One of four hundred. Too individual, they say. Every face the same height, every shield the same size. That’s discipline. That’s Rome.' }],
});


export default [rixa, rixaLaw, fabae, leanTo, prima, callistus, dento, tenants, ianuarius, rex, antiochus, moschus];
