/**
 * Dialogue of the QUESTS II crew's side quests (docs/design/world-life.md §4.8 Q4-Q6). Quests react to
 * node ids (the first line is the dialogue id, then the nodes):
 *
 *   dlg-tess-eutychus   eAccept                                   (misc-tesserae-falsae)
 *   dlg-tess-curator    cAccept, cGive, cFurPaid, cRufusPaid      the curator of the dole (a keeper)
 *   dlg-tess-lucrio     lPersuaded, lStakeWin, lFollow
 *   dlg-tess-caught     kSack, kTold                              Pothinus, caught
 *   dlg-tess-yard       yTake, yFur, yRuf                         the heap of lead (nobody speaks)
 *   dlg-tess-crispina   sSell                                     the fence (the QUESTS I crew's keeper, if she exists)
 *   dlg-merc-clerk      mAccept, mTold, mGive, mReport            (misc-mercuralia)
 *   dlg-merc-lucius     lShort, lSqueezed, lWarned                Lucius Septimius (a keeper)
 *   dlg-daos            dAccept, dFree                            (misc-servus-aesculapii)
 *   dlg-daos-witnesses  aProof, pProof, cProof
 *   dlg-daos-steward    sPersuaded, sBribed, sFight
 *
 * The keepers' own conversations (src/life/keepers.ts, priority 10) stay underneath: a quest dialogue
 * here, at a higher priority, answers only while its quest has something to say and returns '' the
 * rest of the time, so the shop and the small talk are never lost.
 */
import { between } from '../../content/hours';
import { LIFE } from '../../life/registry';
import { completed, hourNow, notStarted, outcome, questVar, rotate, stage } from '../../content/talk';
import { defineDialogue, type DialogueChoice, type DialogueContext } from '../types';

const TESS = 'misc-tesserae-falsae';
const MERC = 'misc-mercuralia';
const SERVUS = 'misc-servus-aesculapii';
const OPENING = 'mq-01-madida-capena';

const CURATOR = 'keeper-minucia-curator';
const LUCRIO = 'npc-lucrio-plumbarius';
const EUTYCHUS = 'npc-eutychus-libertus';
const RUFUS = 'npc-rufus-pistor';
const CRISPINA = 'keeper-subura-receptatrix';
const CLERK = 'npc-clericus-aedilium';
const LUCIUS = 'keeper-boarium-olearius';
const DAOS = 'npc-daos';
const STEWARD = 'npc-stichus-actor';
const MEN = ['npc-daos-man-a', 'npc-daos-man-b'];

const MOULDS = 'forma-tesserarum';
const MEASURE = 'mensura-aedilicia';

const opened = (c: DialogueContext) => completed(c, OPENING);
/** Throws lost at Pothinus's table today (the count starts again with each game day). */
const lostToday = (c: DialogueContext): number => (c.memory._lostDay === c.game.time.dayIndex ? Number(c.memory._lost) || 0 : 0);
const proofs = (c: DialogueContext): string[] => {
  const v = questVar(c, SERVUS, 'proofs');
  return typeof v === 'string' && v ? v.split(',') : [];
};

// ------------------------------------------------------------------ Forged Tokens: Eutychus

const eutychus = defineDialogue({
  id: 'dlg-tess-eutychus',
  npcs: [EUTYCHUS],
  priority: 80,
  start: (c) => {
    const s = stage(c, TESS);
    if (s === 'start') return 'e0';
    if (s === 'minted' && questVar(c, TESS, 'read')) return 'eRead';
    if (s === 'rufus') return 'eRufus';
    if (s) return 'eWait';
    const o = outcome(c, TESS);
    if (o === 'done-curator') return 'eNew';
    if (o === 'done-sold') return 'eSold';
    if (o === 'done-fur') return 'eRead';
    if (o === 'done-rufus') return 'eAfterRufus';
    return opened(c) ? 'e0' : 'eIdle';
  },
  nodes: {
    e0: {
      text: 'He said it was false. I said, what’s wrong with it? He said, nothing. So I said, give me the grain, then.',
      choices: [
        { text: 'Show me the token.', goto: 'eToken' },
        { text: 'Who sold it to you?', goto: 'eWho' },
        { text: 'I’ll find out who is making these.', goto: 'eAccept' },
        { text: 'I can’t help you.', end: true },
      ],
    },
    eToken: {
      text: 'Look at it. It’s got a little ear of wheat on it. It says FRVMENTVM. My neighbour’s looks like something off a drain, and he’s gone home with five modii.',
      next: 'e0',
    },
    eWho: {
      text: 'Pothinus. He dices in the Subura after dark, down from the cookshop. He’s got a grey thumb. He said it was the last one he had, and then he took it off a string of them.',
      next: 'e0',
    },
    eAccept: {
      text: 'Would you? Then take it, I can’t look at it any more. Ask that man at the table what’s wrong with it. He won’t tell me.',
      effects: (c) => {
        if (!c.memory._given && !c.hasItem('tessera-falsa')) c.giveItem('tessera-falsa');
        c.memory._given = true;
      },
      end: true,
    },
    eWait: {
      text: (c) => (stage(c, TESS) === 'curator' ? 'Has he told you what’s wrong with it?' : 'Six denarii. I could have bought the grain.'),
      end: true,
    },
    eNew: {
      text: 'I’m the only man on the list with a good one now. It’s the same one. He gave it back to me. There are four hundred people behind me who want to know what’s wrong with theirs.',
      end: true,
    },
    eSold: {
      text: (c) => rotate(c, 'eSold', ['He’s stopped looking at them. He just asks if there’s an N in it. People have started saying no.', 'My wife has bought one now. She got it for four.']),
      end: true,
    },
    eRead: { text: 'Mine doesn’t say it. I bought mine before. I went all round the edge twice with my thumb.', end: true },
    eRufus: { text: 'They’ve got the man who did it. He’s a baker. You’d think he had enough to do.', end: true },
    eAfterRufus: { text: 'They let that baker go. He signed them! With his own name!', end: true },
    eIdle: {
      text: (c) => rotate(c, 'eIdle', ['I’m just sitting here. He can’t say that I can’t sit here.', 'Six denarii.']),
      end: true,
    },
  },
});

// ------------------------------------------------------------------ Forged Tokens: the curator of the dole

const curator = defineDialogue({
  id: 'dlg-tess-curator',
  npcs: [CURATOR],
  priority: 60,
  start: (c) => {
    const s = stage(c, TESS);
    if (s === 'curator') return 'c0';
    if (s === 'choose') return 'cChoose';
    if (s === 'start') return 'cEutychus';
    if (s === 'minted' && questVar(c, TESS, 'read')) return 'cFur';
    if (s === 'rufus') return 'cRufus';
    if (s) return 'cWait';
    const o = outcome(c, TESS);
    if (o === 'done-curator') return 'cAfter';
    if (o === 'done-sold') return 'cAfterSold';
    if (o === 'done-fur') return 'cAfterFur';
    if (o === 'done-rufus') return 'cAfterRufus';
    return '';
  },
  nodes: {
    cEutychus: { text: 'If it’s about the man on the step, talk to the man on the step. I’ve got four hundred people behind you.', end: true },
    c0: {
      text: 'Name, number, token.',
      choices: [
        { text: '(Put Eutychus’ token on the table.) What’s wrong with it?', goto: 'cToken' },
        { text: 'Never mind.', end: true },
      ],
    },
    cToken: { speaker: 'narrator', text: 'He covers it with his hand. He looks at who is behind you, and who is behind them.', next: 'cRight' },
    cRight: {
      text: 'It’s spelled right.',
      choices: [
        { text: 'And the real ones?', goto: 'cReal' },
        { text: 'Then why is it false?', goto: 'cReal' },
      ],
    },
    cReal: { text: 'Ours say FRVMETVM. There’s an N left out. Two hundred thousand had gone out before anybody read one.', choices: [{ text: 'Who left it out?', goto: 'cWho' }, { text: 'Tell the aediles that somebody is forging them.', goto: 'cWhy' }] },
    cWho: { text: 'It was a very hot week.', choices: [{ text: 'Tell the aediles that somebody is forging them.', goto: 'cWhy' }] },
    cWhy: { text: 'And they’ll say, how can you tell?', next: 'cAsk' },
    cAsk: {
      text: 'There’s a man in the Subura with a mould who can spell. I want it. I’ll give you twenty denarii, and you needn’t say what it’s for.',
      choices: [
        { text: 'I’ll get you the mould.', goto: 'cAccept' },
        { text: 'You could put the N in.', goto: 'cPutIn', once: true },
        { text: 'It’s not my business.', end: true },
      ],
    },
    cPutIn: { text: 'Then two hundred thousand people have a false one. I’ve thought about it. I’ve thought about it at night.', next: 'cAsk' },
    cAccept: { text: 'He’s called Pothinus. Don’t say anything to him about an N. Next!', end: true },
    cWait: { text: 'Have you got it? Then don’t stand there. People will think there’s something wrong.', end: true },
    cChoose: {
      text: 'Name, number, token.',
      choices: [
        { text: '(Put the moulds on the table.)', if: (c) => c.hasItem(MOULDS), goto: 'cLooks' },
        { text: 'Not yet.', end: true },
      ],
    },
    cLooks: { speaker: 'narrator', text: 'He fits the two halves together, and opens them, and looks inside for some time.', next: 'cWheat' },
    cWheat: { text: 'He’s done every whisker on it.', choices: [{ text: 'Weren’t you going to break it?', goto: 'cBreak' }, { text: 'Twenty denarii.', goto: 'cBreak' }] },
    cBreak: { speaker: 'narrator', text: 'He says yes. He puts it in the box with his seals, and moves the seals over to make room.', next: 'cBreak2' },
    cBreak2: { text: 'From next month, these are the real ones.', choices: [{ text: 'And everybody who has the old ones?', goto: 'cGive' }] },
    cGive: { text: 'Well, theirs will be false. Here’s your twenty.', end: true },
    // FVR on every token.
    cFur: {
      text: 'I’ve had eleven of them on this table this morning, and they all say thief.',
      choices: [
        { text: 'I wrote it in his mould.', goto: 'cFur2' },
        { text: 'Then you can tell people what’s wrong with them.', goto: 'cFur2' },
      ],
    },
    cFur2: { speaker: 'narrator', text: 'He turns one round to face the woman at the front of the queue, and puts his finger under the word. She takes it off him and throws it across the portico.', next: 'cFur3' },
    cFur3: { text: 'Nobody’s asked me about the N.', choices: [{ text: 'You said twenty for the mould.', goto: 'cFurPaid' }, { text: 'What N?', goto: 'cFurPaid' }] },
    cFurPaid: { text: 'Twenty. Take it. I slept last night, and I didn’t even know yet.', end: true },
    // RVF on every token.
    cRufus: {
      text: 'We’ve got him. He signed them.',
      choices: [
        { text: 'He’s a baker.', goto: 'cBaker' },
        { text: 'I wrote it. It prints backwards.', goto: 'cBack' },
        { text: '(Leave him to it.)', end: true },
      ],
    },
    cBaker: { text: 'Of course he is. Who else would want the grain?', next: 'cRufus' },
    cBack: { text: 'You wrote Ruf?', choices: [{ text: 'I wrote fur.', goto: 'cBack2' }] },
    cBack2: { speaker: 'narrator', text: 'He turns the token over. He says it under his breath one way, and then the other way.', next: 'cBack3' },
    cBack3: { text: 'It’s easily done.', next: 'cRufusPaid' },
    cRufusPaid: { text: 'I’ll let him go, then. Here’s ten. Would you mind not helping me again?', end: true },
    cAfter: { text: (c) => rotate(c, 'cAfter', ['No, that’s an old one. It’s false. I know I gave it to you.', 'There’s an N in it now. Look for the N. If there’s no N, it’s one of ours.']), end: true },
    cAfterSold: { text: 'Don’t show it to me. Is there an N in it? Just tell me.', end: true },
    cAfterFur: { text: 'I had a man this morning with one that says thief on it. He said that it was his name. I gave him the grain. I hadn’t the heart.', end: true },
    cAfterRufus: { text: 'If they say RVF, they’re false. People ask me what’s wrong with it and I say, it’s one of the Rufuses.', end: true },
  },
});

// ------------------------------------------------------------------ Forged Tokens: Rufus, who said yes

const rufus = defineDialogue({
  id: 'dlg-tess-rufus',
  npcs: [RUFUS],
  start: (c) => (stage(c, TESS) === 'rufus' ? 'r0' : 'rIdle'),
  nodes: {
    r0: {
      text: 'I only said yes. She said Rufus, and I said yes.',
      choices: [
        { text: 'What do they want with you?', goto: 'rWant' },
        { text: 'I’ll talk to him.', goto: 'rTalk' },
      ],
    },
    rWant: { text: 'They want to know how I did it. A man over there has asked me what I’d charge for ten.', choices: [{ text: 'What did you say?', goto: 'rSaid' }, { text: 'I’ll talk to him.', goto: 'rTalk' }] },
    rSaid: { text: 'I said I’d have to ask my wife. I’ve got loaves in!', next: 'r0' },
    rTalk: { text: 'Tell him there are three of us called Rufus in our street alone.', end: true },
    rIdle: { text: 'I don’t answer to it now. I wait and see who wants me.', end: true },
  },
});

// ------------------------------------------------------------------ Forged Tokens: Pothinus and the fence

const lucrio = defineDialogue({
  id: 'dlg-tess-lucrio',
  npcs: [LUCRIO],
  priority: 80,
  start: (c) => {
    const s = stage(c, TESS);
    // By day he is on his back beside his lead.
    if ((s === 'lucrio' || s === 'yard') && !between(hourNow(c), 'v1', 'v3')) return 'lAsleep';
    if (s === 'lucrio') return 'l0';
    if (s) return 'lWatch';
    const o = outcome(c, TESS);
    if (o === 'done-sold') return 'lAfter';
    if (o === 'done-rufus') return 'lRufus';
    return 'lIdle';
  },
  nodes: {
    l0: {
      text: 'Two in, two out. Are you playing? You’re in the light.',
      choices: [
        {
          text: 'The curator has one of your tokens on his table. He can’t find anything wrong with it.',
          check: { skill: 'rhetoric', difficulty: 40, kind: 'persuade', label: 'Praise', pass: 'lPraise', fail: 'lRefuse' },
        },
        {
          text: 'I’m playing. (2 denarii. If I win, you talk.)',
          if: (c) => lostToday(c) < 2,
          enabled: (c) => c.denarii() >= 2,
          goto: 'lThrow',
          effects: (c) => {
            c.pay(2);
            // Four tali, an even throw: the table is as honest as the cup (Augustus' rules, Suet. Aug. 71).
            c.memory._win = c.game.dialogue.rng.next() < 0.5;
            if (!c.memory._win) {
              c.memory._lost = lostToday(c) + 1;
              c.memory._lostDay = c.game.time.dayIndex;
            }
          },
        },
        { text: '(Sit against the wall and wait for him to go home.)', goto: 'lFollow' },
        { text: '(Leave him to his game.)', end: true },
      ],
    },
    lPraise: { text: 'Nothing? Did he say that? Did he see the wheat?', choices: [{ text: 'He’d like to see the mould.', goto: 'lPersuaded' }] },
    lPersuaded: { text: 'He would, wouldn’t he? Up the street, the lead-workers’ yards, the one with the heap of pigs. It’s underneath. Tell him I did the whiskers with a pin.', end: true },
    lThrow: {
      speaker: 'narrator',
      text: (c) => (c.memory._win ? 'A one, a three, a four and a six. Nobody at the table says anything. Pothinus counts them again.' : 'Four ones. Pothinus has your two denarii in his hand before the last bone has stopped.'),
      choices: [
        { text: 'You owe me a word.', if: (c) => !!c.memory._win, goto: 'lStakeWin' },
        { text: 'Another throw.', if: (c) => !c.memory._win && lostToday(c) < 2 && c.denarii() >= 2, goto: 'l0' },
        { text: 'I’m done.', if: (c) => !c.memory._win, end: true },
      ],
    },
    lStakeWin: { text: 'I haven’t got any money. I’ve got eleven tokens. All right, all right. They’re under the pigs in my yard, up with the lead-workers. Don’t drop them. They’re only clay.', end: true },
    lRefuse: { text: 'What token? I make pipes. Who’s been saying there’s something wrong with it?', end: true },
    lFollow: { text: 'Sit there, then. I don’t care. I’m only going home.', end: true },
    lAsleep: { speaker: 'narrator', text: 'He is asleep on his back, with one hand on the heap.', end: true },
    lWatch: { text: 'I make pipes.', end: true },
    lAfter: { text: 'Somebody’s been under my pigs. I’ll have to cut the whole thing again, and I can’t remember how I did the whiskers.', end: true },
    lRufus: { text: 'There’s a man called Rufus going about saying he made mine.', end: true },
    lIdle: {
      text: (c) => rotate(c, 'lIdle', ['You’re in the light.', 'It’s only lead. It comes off if you leave it.', 'I’m two down. I was four down.']),
      end: true,
    },
  },
});

/** Caught: with the sack, in the street on his way to it, or outside the dole. */
const caught = defineDialogue({
  id: 'dlg-tess-caught',
  npcs: [LUCRIO],
  priority: 85,
  start: (c) => {
    const s = stage(c, TESS);
    if (s === 'follow') return questVar(c, TESS, 'ran') ? 'k0' : 't0';
    return s === 'minted' && questVar(c, TESS, 'read') ? 'f0' : '';
  },
  nodes: {
    k0: { speaker: 'narrator', text: 'He lets go of the sack. It lands on his foot. It is some time before he can talk.', next: 'k1' },
    k1: {
      text: 'You weren’t even running!',
      choices: [
        { text: 'The moulds.', goto: 'kSack' },
        { text: 'Do you want a hand with that?', goto: 'kHand' },
      ],
    },
    kHand: { text: 'Would you? Take that end. Not that end, that’s got the...', next: 'kSack' },
    kSack: { text: 'Mind the wheat! That took me a whole night!', end: true },
    t0: { text: 'I make pipes.', choices: [{ text: 'You make tokens.', goto: 't1' }] },
    t1: { text: 'And what’s wrong with them?', choices: [{ text: 'Nothing. He says there’s nothing wrong with them.', goto: 'kTold' }, { text: 'They’re spelled right.', goto: 't2' }] },
    t2: { text: 'Well, I should hope so! I asked a schoolmaster!', next: 'kTold' },
    kTold: { text: 'They’re under the pigs in my yard, just up there. Are you going to show him the mould? Show him the wheat.', end: true },
    f0: { text: 'What does it say? I can’t read it that way round. What does it say?', choices: [{ text: 'Thief.', goto: 'f1' }] },
    f1: { text: 'On all of them?', choices: [{ text: 'On all of them.', goto: 'f2' }] },
    f2: { speaker: 'narrator', text: 'He takes the string of tokens off his neck and hangs it on you. Then he goes on, toward the river, at a walk.', end: true },
  },
});

/** Under the heap of lead: nobody is talking. */
const yard = defineDialogue({
  id: 'dlg-tess-yard',
  npcs: [LUCRIO],
  priority: 0,
  // Opened by the heap only (never by talking to him).
  start: (c) => (stage(c, TESS) === 'yard' || stage(c, TESS) === 'lucrio' ? 'y0' : ''),
  nodes: {
    y0: { speaker: 'narrator', text: 'Under the last of the pigs there is a sack, and in the sack are two halves of a clay mould. An ear of wheat. Round it, backwards, MVTNEMVRF.', next: 'y1' },
    y1: {
      speaker: 'narrator',
      text: 'There is a nail on the bench. There is room on the edge for three letters.',
      choices: [
        { text: '(Take the moulds.)', goto: 'yTake' },
        { text: '(Scratch FVR in the mould, for thief, and put it back.)', goto: 'yRuf' },
        { text: '(Scratch RVF in the mould, and put it back.)', goto: 'yFur' },
        { text: '(Put it all back as it was.)', end: true },
      ],
    },
    yTake: { speaker: 'narrator', text: 'They are heavier than they look, and your hands are grey.', end: true },
    yRuf: { speaker: 'narrator', text: 'FVR. The clay takes it well. You put the pigs back in the order they came off.', end: true },
    yFur: { speaker: 'narrator', text: 'RVF. The clay takes it well. You put the pigs back in the order they came off.', end: true },
  },
});

/** The fence's line in Forged Tokens (exported for tests; registered only when she exists, below). */
export const crispina = defineDialogue({
  id: 'dlg-tess-crispina',
  npcs: [CRISPINA],
  priority: 60,
  start: (c) => (stage(c, TESS) === 'choose' && c.hasItem(MOULDS) && !(Number(c.memory._tessLater ?? -1) > c.game.time.totalHours) ? 'sOffer' : ''),
  nodes: {
    sOffer: {
      text: 'What’s that? Is it for biscuits?',
      choices: [
        { text: 'It’s for grain tokens.', goto: 'sGood' },
        {
          text: 'It’s nothing. I came about something else.',
          end: true,
          effects: (c) => {
            c.memory._tessLater = c.game.time.totalHours + 0.5;
          },
        },
      ],
    },
    sGood: { text: 'Are they any good?', choices: [{ text: 'There’s nothing wrong with them.', goto: 'sThirty' }, { text: 'They’re spelled right.', goto: 'sSpell' }] },
    sSpell: { text: 'I wouldn’t know. Does it matter?', next: 'sThirty' },
    sThirty: { text: 'Thirty.', choices: [{ text: 'Thirty.', goto: 'sSell' }, { text: 'I’ll think about it.', end: true }] },
    sSell: { text: 'If anybody asks you, it was for biscuits.', end: true },
  },
});

// ------------------------------------------------------------------ Mercury's Water: the aediles' clerk

const clerk = defineDialogue({
  id: 'dlg-merc-clerk',
  npcs: [CLERK],
  priority: 80,
  start: (c) => {
    const s = stage(c, MERC);
    if (s === 'start') return 'mWait';
    if (s === 'spring') return 'mSpring';
    if (s === 'clerk') return 'mClerk';
    if (s === 'test') return 'mTest';
    if (s === 'choose') return 'mChoose';
    if (outcome(c, MERC)) return 'mAfter';
    return notStarted(c, MERC) && opened(c) ? 'm0' : 'mIdle';
  },
  nodes: {
    m0: {
      text: '(A neat man at a trestle beside the aediles’ album, a stylus behind his ear.) Naevius, clerk to the plebeian aediles. Weights, measures, short loaves and bad fish: this is where you complain. On the Ides of May, the Mercuralia, every merchant in Rome goes to Mercury’s spring and washes his lies away. Nobody washes his measures. That is my department.',
      choices: [
        { text: 'I’d like to see a measure proved. On the Ides.', goto: 'mAccept' },
        { text: 'What do the aediles do about the Mercuralia?', goto: 'mAlbum' },
        { text: 'Vale.', end: true },
      ],
    },
    mAlbum: { text: 'Read the album. “Merchants, on the Ides of May, to the temple of Mercury.” The aediles order it; the god gets the credit. We get the quiet.', next: 'm0' },
    mAccept: {
      text: 'Come to me on the Ides, after the spring, and I will lend you the aediles’ sextarius, the true one, bronze, stamped. Ask no merchant to fill it if you do not want to lose a customer. Return it by dusk. The aediles like to know which of their merchants fear the god. It saves a great deal of walking.',
      end: true,
    },
    mWait: { text: 'The Ides. Mercury’s spring at dawn, and my table from the third hour.', end: true },
    mSpring: {
      text: '(He glances at the sky.) The spring? Half the Forum Boarium is there before the sun, laurel in one hand and a lie in the other.',
      choices: [
        { text: 'Was Lucius Septimius at the spring?', goto: 'mTold' },
        { text: 'Vale.', end: true },
      ],
    },
    mTold: {
      text: 'The oil-dealer? Since the first light, I hear, praying louder than the rest. “Wash away the short measure.” I would pay to know which short measure he means. (He pauses.) I would, as it happens. Pay, I mean. Do you want the aediles’ vessel?',
      next: 'mClerk',
    },
    mClerk: {
      text: 'The aediles’ sextarius. Bronze, stamped, exact. It holds what it holds.',
      choices: [
        { text: 'Lend me the aediles’ sextarius.', goto: 'mGive' },
        { text: 'Later.', end: true },
      ],
    },
    mGive: { text: '(He unwraps a small bronze vessel with the aediles’ mark on its rim.) Fill it from a customer’s jar in front of other customers. Bring it back by dusk and tell me what it held.', end: true },
    mTest: { text: 'Fill it at his stall, in front of his customers. A merchant cannot refuse the aediles’ measure, not in front of people.', end: true },
    mChoose: {
      text: '(He sets his stylus down.) Well? What did it hold?',
      choices: [
        { text: 'A sixth short. Septimius’s measure is false. I’ll report him.', if: (c) => !!c.flag('merc-short'), goto: 'mReport' },
        { text: 'I’ll deal with it another way.', end: true },
      ],
    },
    mReport: {
      text: 'A sixth! On oil! (He writes it on a tablet in a small, angry hand.) The aediles will seal his measures this afternoon and shut his stall for eight days. The fine is his; a tenth of it is the informer’s, by an old custom. (He counts ten denarii into your hand.)',
      end: true,
    },
    mAfter: {
      text: (c) =>
        outcome(c, MERC) === 'done-report'
          ? 'Septimius’s stall is sealed. The aediles are pleased; the Boarium is quiet. Quiet is the aediles’ favourite thing.'
          : outcome(c, MERC) === 'missed'
            ? 'The Ides come round again. The god is patient. The aediles are not, but they are slow.'
            : 'You returned the measure. It was true. That, in my trade, is the best news there is.',
      end: true,
    },
    mIdle: { text: (c) => rotate(c, 'mIdle', ['Weights and measures by order of the aediles. Short measure is a fine; the fine is a tenth to the informer.', 'The album is public. The archive is not.']), end: true },
  },
});

const merchants = defineDialogue({
  id: 'dlg-merc-merchants',
  npcs: ['npc-mercurialis-a', 'npc-mercurialis-b', 'npc-mercurialis-c'],
  priority: 80,
  start: () => 'w0',
  nodes: {
    w0: {
      text: (c) => rotate(c, 'w0', ['Laurel and a jar. Cheaper than a lawyer.', 'A drop on the head and a drop on the goods, and the god goes blind for a year.', 'Wash it away, Mercury. All of it. Except the profit.']),
      end: true,
    },
  },
});

// ------------------------------------------------------------------ Mercury's Water: Lucius Septimius

const lucius = defineDialogue({
  id: 'dlg-merc-lucius',
  npcs: [LUCIUS],
  priority: 60,
  start: (c) => {
    const until = Number(c.flag('merc-sealed-until')) || 0;
    if (until > c.game.time.totalHours) return 'lSealed';
    const s = stage(c, MERC);
    if (s === 'test') return 'l0';
    if (s === 'choose') return 'lChoose';
    return '';
  },
  nodes: {
    lSealed: {
      text: '(A clay seal of the aediles is stamped across the lid of his measure. Septimius sits behind it, very still, like a man at his own funeral.) Closed. By order of the aediles. Eight days. Do not look at me. Everyone looks at me.',
      end: true,
    },
    l0: {
      text: '(A round man with oil to the elbows wipes his hands on his apron.) A customer! What will it be, citizen? Oil from the best press in Latium, honest weight, honest price.',
      choices: [
        { text: 'By the aediles’ leave, fill this sextarius from your measure.', if: (c) => c.hasItem(MEASURE), goto: 'lFill' },
        { text: 'Show me your wares.', end: true, effects: (c) => c.openService('barter') },
        { text: 'Vale.', end: true },
      ],
    },
    lFill: {
      text: '(He goes the colour of old wax. But the stall is full of watching customers, and an aedile’s vessel is an aedile’s vessel. He fills it from his own measure, slowly, and his hand does not shake until the end.)',
      next: 'lShort',
    },
    lShort: {
      speaker: 'player',
      text: '(The oil stops a finger and a half below the rim. The aediles’ vessel does not lie. Septimius’s measure is a sixth short, and the whole stall has seen it.)',
      next: 'lChoose',
    },
    lChoose: {
      text: '(Sweating.) It is the jar, citizen. The jar is chipped. A chipped jar, nothing more, a mistake any honest man could make, I am a pious man, I was at the spring this morning… What do you want?',
      choices: [
        { text: 'Fifteen denarii and I forget what I saw.', goto: 'lSqueezed' },
        {
          text: 'Mercury heard you at the spring, Lucius. He is not a blind god.',
          check: { skill: 'rhetoric', difficulty: 40, label: 'Persuade', pass: 'lWarned', fail: 'lWarnFail' },
        },
        { text: 'I am taking this to the aediles’ clerk.', goto: 'lClerk' },
        { text: 'Show me your wares.', end: true, effects: (c) => c.openService('barter') },
        { text: 'Vale.', end: true },
      ],
    },
    lSqueezed: {
      text: '(He counts out fifteen denarii with shaking fingers, one at a time, and does not look at you.) You are no better than I am. Worse. I only cheat the customers.',
      end: true,
    },
    lWarned: {
      text: '(He looks up at the empty sky, and then at you, and the colour leaves his face.) I will fill every jar true from this day. I will sell to you at what it cost me, not a quadrans more, if you swear by Mercury not to tell. (He wets his lips.) A sixth. A sixth, and I thought nobody counts.',
      end: true,
    },
    lWarnFail: { text: 'Mercury and I have an understanding. A tithe of the first jar, every year.', next: 'lChoose' },
    lClerk: { text: 'No. Citizen, please. A sixth is… A sixth is a fine I can survive. A seal is not. (But you have already turned.)', end: true },
  },
});

// ------------------------------------------------------------------ Free by the God's Hand: Daos

const daos = defineDialogue({
  id: 'dlg-daos',
  npcs: [DAOS],
  priority: 80,
  start: (c) => {
    const s = stage(c, SERVUS);
    if (s === 'start') return 'd0';
    if (s === 'proofs' || s === 'bridge') return 'dWait';
    if (s === 'fight') return 'dFight';
    if (s === 'report') return 'dFree';
    if (outcome(c, SERVUS) === 'done') return 'dAfter';
    if (outcome(c, SERVUS) === 'fail') return 'dGone';
    return completed(c, 'mq-03-lemuria') ? 'd0' : 'dIdle';
  },
  nodes: {
    d0: {
      text: '(An old man on a bench by the sleeping porch, thin as a rake, a black stone on a cord at his neck.) You are looking at me. Everyone looks at me. I am the cook who died. Forty years I cooked for the house of Aebutius Capito, and when the fever took me the master had me carried to the god’s island on a hurdle, with a purse for the god’s fee. He did not come back. Nor did I die.',
      choices: [
        { text: 'And now?', goto: 'dNow' },
        { text: 'The deified Claudius ruled that a slave left to die at the god’s house is free if he lives.', goto: 'dEdict' },
        { text: 'I’ll help you.', goto: 'dAccept' },
        { text: 'Vale.', end: true },
      ],
    },
    dNow: {
      text: 'Now the steward, Stichus, says I am a runaway. He will come to the bridge at the third hour with two big men, to take me home. Home! (He laughs; it turns into a cough.) I was left at the door of a god. I do not think I am anybody’s home.',
      next: 'd0',
    },
    dEdict: {
      text: 'So the attendant told me. Claudius, who is a god now, or says he is. A man who can read says it is the law, and a man who can swing a fist says it is not. I would like someone to say it to the steward who can do both.',
      next: 'd0',
    },
    dAccept: {
      text: 'The god keep you. Philo, the temple attendant, remembers me being brought. Cleon sleeps in the porch and saw the master’s men leave. Bato, the carter who brought me, drives from the bridge. Two will do, they say; three would be better.',
      end: true,
    },
    dWait: {
      text: (c) => {
        const n = proofs(c).length;
        return n >= 3 ? 'Three of them! The god has a good memory. The steward comes at the third hour.' : n === 2 ? 'Two have spoken. Three would frighten the steward more. But the third hour is the third hour.' : n === 1 ? 'One. Good. Philo, Cleon, Bato: any two.' : 'Philo at the temple door, Cleon in the porch, Bato at the bridge. Any two will do.';
      },
      end: true,
    },
    dFight: { text: 'Go! Please! Fists only, citizen, I cannot bury another friend.', end: true },
    dFree: {
      text: '(You tell him. He sits quite still, as if the news were a hot plate and he had been told to carry it. Then he takes the black stone from his neck and presses it into your hand.) The god keeps what he is given. And now I will cook for myself. I do not know yet what I like.',
      end: true,
    },
    dAfter: { text: (c) => rotate(c, 'dAfter', ['I cooked an egg this morning. For myself. I did not know I liked eggs.', 'The god’s house gave me my life, and you gave me my name.']), end: true },
    dGone: { text: 'They took him, the steward’s men. The god’s house cannot keep a man from the road.', end: true },
    dIdle: { text: (c) => rotate(c, 'dIdle', ['The god sent me out on my feet. It is something.', 'I am well. I keep telling them I am well.']), end: true },
  },
});

// ------------------------------------------------------------------ Free by the God's Hand: the witnesses

const WITNESS_OF: Record<string, { key: string; offer: string; done: string; idle: string }> = {
  'npc-philo-aedituus': { key: 'attendant', offer: 'aOffer', done: 'aDone', idle: 'aIdle' },
  'npc-cleon-aegrotus': { key: 'patient', offer: 'pOffer', done: 'pDone', idle: 'pIdle' },
  'npc-bato-carter': { key: 'carter', offer: 'cOffer', done: 'cDone', idle: 'cIdle' },
};

const witnesses = defineDialogue({
  id: 'dlg-daos-witnesses',
  npcs: Object.keys(WITNESS_OF),
  priority: 80,
  start: (c) => {
    const w = WITNESS_OF[c.npcId];
    const s = stage(c, SERVUS);
    if (!w) return '';
    if (s === 'proofs' || s === 'bridge') return proofs(c).includes(w.key) ? w.done : w.offer;
    return w.idle;
  },
  nodes: {
    // The temple attendant
    aOffer: {
      text: '(Philo, in a white tunic with the god’s serpent embroidered at the hem, rubs his chin.) The Syrian? Brought in on a hurdle on the day before the Nones of Februarius, by a carter and two men from a house on the Campus. A purse for the god’s fee and not a word after. The men were gone before the mule turned round. The priest has the tablet where I wrote it.',
      choices: [
        { text: 'Will you say so on the bridge, to the steward’s face?', goto: 'aProof' },
        { text: 'Vale.', end: true },
      ],
    },
    aProof: { text: 'On the bridge? I will stand beside you, if the steward’s men let me. The god’s attendants are not asked to speak often, but nobody has ever asked us to lie.', end: true },
    aDone: { text: 'I will be there. The third hour. Mind your elbows with those two.', end: true },
    aIdle: { text: (c) => rotate(c, 'aIdle', ['The god’s house is open to the sick, free and slave. He asks no difference.', 'A cock for the god, if you are cured. Or a hen. He is not particular.', 'There is an old Syrian cook on the bench. He should be dead. Ask him; he enjoys telling it.']), end: true },
    // A fellow patient
    pOffer: {
      text: '(Cleon looks over his shoulder.) I was here when they brought him. Two big men and a steward in a green cloak, in the morning, no breakfast. They set him down in the porch, took his sandals, and the steward said “he will be dead by the Nones, no use wasting a good bed.” They laughed. I remember that. Then the steward went away and I remember wanting to hit him.',
      choices: [
        { text: 'Say that on the bridge and a man goes free.', check: { skill: 'rhetoric', difficulty: 25, label: 'Persuade', pass: 'pProof', fail: 'pRefuse' } },
        { text: '(Give him a denarius for the road.)', bribe: { amount: 1, goto: 'pProof' } },
        { text: 'Vale.', end: true },
      ],
    },
    pProof: { text: 'The god’s house gave me back my leg. I suppose I can give it back a word. Third hour, you said? I will be there. Do not let them look at me too long.', end: true },
    pRefuse: { text: 'I am here for my leg, not for the master’s steward. Ask the attendant.', end: true },
    pDone: { text: 'Third hour, the bridge. My leg will carry me that far.', end: true },
    pIdle: { text: (c) => rotate(c, 'pIdle', ['Nine nights in this porch and the god has dreamed nothing for me.', 'They bring them in on hurdles and carry them out on their own feet. Mostly.']), end: true },
    // The carter
    cOffer: {
      text: '(Bato does not look up from the wheel.) I carried him. Two asses, paid by the steward himself, and a word: “leave him at the door, and don’t wait.” I left him at the door. I did not wait. I am a carter; I do not take sides.',
      choices: [
        { text: 'You carried a man to die. Now you can carry the truth to the bridge.', check: { skill: 'rhetoric', difficulty: 25, label: 'Persuade', pass: 'cProof', fail: 'cRefuse' } },
        { text: '(Give him two denarii for the lost fare.)', bribe: { amount: 2, goto: 'cProof' } },
        { text: 'Vale.', end: true },
      ],
    },
    cProof: { text: 'All right. All right! I carried him and I was paid to leave him. If a magistrate asks, I say so. Third hour, the bridge. The steward can glare at the mule.', end: true },
    cRefuse: { text: 'The steward pays by the month. You pay by the word. I know which one comes back.', end: true },
    cDone: { text: 'Third hour, the bridge. I will tie the mule where he can see it.', end: true },
    cIdle: { text: (c) => rotate(c, 'cIdle', ['Anywhere on the Campus for an as, anywhere on the island for two. The bridge is narrow.', 'Not before the third hour. The steward’s men have the bridge.']), end: true },
  },
});

// ------------------------------------------------------------------ Free by the God's Hand: the steward

const steward = defineDialogue({
  id: 'dlg-daos-steward',
  npcs: [STEWARD, ...MEN],
  priority: 80,
  start: (c) => {
    const s = stage(c, SERVUS);
    if (MEN.includes(c.npcId)) return s === 'bridge' ? 'mMan' : s === 'fight' ? 'mFighting' : '';
    if (s === 'bridge') return between(hourNow(c), 'h3', 'h5') ? 's0' : 'sLate';
    if (s === 'fight') return 'mFighting';
    return '';
  },
  nodes: {
    mMan: { text: 'Talk to Stichus, citizen. We are only here to carry.', end: true },
    mFighting: { text: 'Come on, then, hero!', end: true },
    sLate: { text: '(Stichus checks the shadow of the parapet.) The third hour has not come, or it has gone. I am a punctual man. Come when I am here.', end: true },
    s0: {
      text: '(A neat man in a green cloak, a wax tablet at his belt, two large men behind him.) Citizen. You have been asking questions on the island about my master’s cook. Daos belongs to Marcus Aebutius Capito and has done since the Kalends of his purchase. He ran from his work and hides among the god’s lamp-trimmers. I am here to collect him. You are in my way.',
      choices: [
        {
          text: 'The deified Claudius’s edict: a slave left sick at the god’s house is free if he recovers. I have the attendant’s word. Take it to a magistrate if you doubt me.',
          if: (c) => proofs(c).length === 2,
          check: { skill: 'rhetoric', difficulty: 25, label: 'Persuade', pass: 'sPersuaded', fail: 'sPersuadeFail' },
        },
        {
          text: 'The deified Claudius’s edict: a slave left sick at the god’s house is free if he recovers. I have three witnesses, and they are standing on the bridge.',
          if: (c) => proofs(c).length >= 3,
          check: { skill: 'rhetoric', difficulty: 10, label: 'Persuade', pass: 'sPersuaded', fail: 'sPersuadeFail' },
        },
        {
          text: 'The deified Claudius’s edict: a slave left sick at the god’s house is free if he recovers.',
          if: (c) => proofs(c).length < 2,
          check: { skill: 'rhetoric', difficulty: 55, label: 'Persuade', pass: 'sPersuaded', fail: 'sPersuadeFail' },
        },
        { text: 'Ten denarii for your trouble, Stichus. Say you could not find him.', bribe: { amount: 10, goto: 'sBribed' } },
        { text: 'Your men are big. Let us see how big.', goto: 'sFight' },
        { text: 'Another time.', end: true },
      ],
    },
    sPersuaded: {
      text: '(He looks at the witnesses, at the crowd that has quietly gathered on the bridge, and at the sky. He is a steward, not a fool.) The master will hear of this. And he will hear that a magistrate would have heard it first. Go. Tell the cook he can keep his stone.',
      end: true,
    },
    sPersuadeFail: { text: 'A slave’s edict from a dead emperor? You will have to do better than that, citizen. Or be quicker than my men.', next: 's0' },
    sBribed: {
      text: '(The coins vanish into his belt as if they never existed.) Daos? I have not found him. A man could search the island a year. Good day, citizen. I was never here.',
      end: true,
    },
    sFight: { text: 'Boys! Teach the citizen about the master’s property!', end: true },
  },
});

// Crispina is the QUESTS I crew's keeper: the quest works without her (the curator is the other ending),
// so her line is part of the content only when she is in the life data.
const hasCrispina = LIFE.keepers.some((k) => k.id === CRISPINA);

export default [eutychus, curator, rufus, lucrio, caught, yard, ...(hasCrispina ? [crispina] : []), clerk, merchants, lucius, daos, witnesses, steward];
