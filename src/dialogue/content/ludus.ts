/**
 * The Ludus Magnus (docs/CONTENT.md §3.2.1, lud-01-sacramentum): Glaucus the doctor (sign on as a
 * guest or swear the oath), Successus at the armory (kit), Asiaticus the referee (calls the three
 * bouts), Auctus the thraex (the Mus topic), Nereus (after the bout, and the missio at its end),
 * Hermippus the physician (patches you up and tells you to rest until the lamps are lit), the
 * procurator Celer and the tiro Pullus. Node ids the quest reacts to:
 *
 *   npc-glaucus      n1 (the offer; starts the quest), signedGuest, signedOath; named (mq-02's clue)
 *   npc-successus    issueScutum, issueParmula, issueOwn
 *   npc-asiaticus    begin1, begin2, begin3; lusioBegin (job-ludus-lusio, the daily practice bout)
 *   npc-auctus       mus (the clue; also completes mq-02 'ask')
 *   npc-nereus       spared, struck (the missio choice)
 *   npc-hermippus    patched
 *
 * Small things that carry: what Asiaticus shouts for you (ludus-name, content/ringname.ts), where Celer
 * sends word if you die (ludus-send-to 'pig' | 'mother' | 'nowhere'; ludus-boy-sent when you lose a bout),
 * the nine swords (Euhodus, vendors.ts; nine-swords, nine-counted), Pullus's mother and Philadelphus's
 * oven (pullus-oven 'asked' | 'yes' | 'done'), the cloak the Mouse stole (mus-cloak → cloak-returned).
 *
 * After lud-01 Asiaticus offers the daily practice bout (job-ludus-lusio, world-life §4.7), and
 * Hermippus' talk carries the life lines of src/life/talk.ts (his mortar, when the CRAFT crew's
 * bench is there).
 */
import { between } from '../../content/hours';
import { completed, female, hourNow, outcome, questVar, rotate, running, stage, treat } from '../../content/talk';
import { person } from '../../content/people';
import { lusioFoe } from '../../life/jobs/lusio';
import { jobKey } from '../../life/jobs/defineJob';
import { jobRuntime, lifeChoices } from '../../life/talk';
import { defineDialogue, type DialogueChoice, type DialogueContext } from '../types';

const LUD = 'lud-01-sacramentum';
const MQ2 = 'mq-02-tabella';
const LUSIO = 'job-ludus-lusio';

/** Why the practice bout can't be had now (shown on the disabled choice), or '' when it can. */
const lusioWhy = (c: DialogueContext) => {
  const rt = jobRuntime(LUSIO);
  if (!rt || rt.offerable(c.game)) return '';
  return (c.game.life?.store.today(jobKey(LUSIO)) ?? 0) > 0 ? 'One bout a day for guests.' : 'Only in drill hours.';
};
const STAGES = ['start', 'kit', 'bout1', 'bout2', 'bout3', 'missio', 'done', 'done-half'];
/** How far lud-01 has got (−1 before it starts; the end stages count as the last). */
const reached = (c: DialogueContext, s: string) => {
  const q = c.quest(LUD);
  if (!q || (!q.running && !q.done)) return false;
  return STAGES.indexOf(q.stage) >= STAGES.indexOf(s);
};
const boutOn = (c: DialogueContext) => Number(questVar(c, LUD, 'bout')) || 0;
/** Pullus is at drill and the sand is free: the murder can be shown (mq-02). */
const sandClear = (c: DialogueContext) => !boutOn(c) && (between(hourNow(c), 'h1', 'h6') || between(hourNow(c), 'h8', 'h10'));

/** In drill hours Glaucus is always talking to somebody else as well: the shout, then what he was saying. */
const drill = (shout: string, say: string, quiet = say) => (c: DialogueContext) => (between(hourNow(c), 'h1', 'h6') ? `${shout} …${say}` : quiet);

// ------------------------------------------------------------------ Glaucus

const glaucus = defineDialogue({
  id: 'npc-glaucus',
  npcs: ['npc-glaucus'],
  priority: 80,
  start: (c) => {
    // The main quest first: Gratus sent the player for a name (mq-02 'ludus').
    if (stage(c, MQ2) === 'ludus' && !c.flag('clue-mus')) return questVar(c, MQ2, 'demo') ? 'mqOn' : c.flag('glaucus-demo') ? 'mqAfter' : 'mq0';
    const q = c.quest(LUD);
    if (q?.done) return 'd0';
    if (q?.running && q.stage !== 'start') return boutOn(c) ? 'fighting' : 'g0';
    return 'n0';
  },
  nodes: {
    // ---- mq-02: whose stroke was it? He does not mind the murder. He minds the elbow.
    mq0: {
      text: 'Stop there! Whose foot is that, the left one? Is that yours? Put it with the other one! Pullus, I can see you! …Now, what is it?',
      choices: [{ text: 'A man was killed this morning, at the Capena Gate.', goto: 'mq1' }],
    },
    mq1: { text: 'Was he? Where did it go in? No, not you, Pullus, I didn’t say stop! Show me on yourself where it went in.', choices: [{ text: 'Low. Under the ribs, and up.', goto: 'mq1b' }] },
    mq1b: {
      text: 'Under the ribs. Yes, that’s the right place for it, I can’t fault that. And the elbow? When he pushed, was the elbow in or out?',
      choices: [
        { text: 'I wasn’t looking at his elbow.', goto: 'mqShow' },
        { text: 'Out. It stuck out.', goto: 'mqOut' },
        { text: 'In.', goto: 'mqIn' },
      ],
    },
    mqIn: { text: 'In? Then he was good, and I don’t know anybody that good who’d do it in a gateway, in the wet, in the dark. He’d have a school of his own by now. Are you sure it was in?', choices: [{ text: 'I wasn’t looking at his elbow.', goto: 'mqShow' }] },
    // In drill hours Pullus can show it, on the player: a practice bout (mq-02 'demo').
    mqShow: {
      text: (c) => (sandClear(c) ? 'Nobody ever does! They all come and tell me about the blood! It’s the arm, you want to watch the arm. Pullus! Put that down, and come and murder this visitor!' : 'Nobody ever does! They all come and tell me about the blood! Now, think. He’s come in low, he’s got his weight on the front foot, and he’s pushed. Where’s his arm?'),
      choices: [
        { text: '(Wait for Pullus.)', if: sandClear, goto: 'mqPullus' },
        { text: 'Out. His elbow stuck out.', goto: 'mqOut' },
      ],
    },
    mqPullus: { speaker: 'npc-pullus', text: 'What, properly?', next: 'mqHow' },
    mqHow: {
      text: 'With the wooden one! Low, and up, and don’t fall over him. And you, stand like he stood. Tireder than that. Tell me when it looks right.',
      choices: [
        { text: '(Let him try.)', goto: 'demo' },
        { text: 'I remember now. His elbow stuck out.', goto: 'mqOut' },
      ],
    },
    demo: { text: (c) => `Go on, then, Pullus. Kill ${female(c) ? 'her' : 'him'}.`, end: true },
    mqOn: { text: 'Don’t talk to me. You’re being murdered.', choices: [{ text: 'It was the elbow. It stuck out.', goto: 'mqOut' }, { text: '(Go on being murdered.)', end: true }] },
    mqAfter: {
      text: (c) => (c.flag('glaucus-demo') === 'won' ? 'You weren’t meant to win! You were meant to be murdered! I’ve fourteen men here who can win! …Well? Was that how he did it?' : 'That was very good. Did everybody see that? Knees first, and then the rest, that’s how you go down! …Well? Was that how he did it?'),
      choices: [{ text: 'No. The other man’s elbow stuck out.', goto: 'mqOut' }],
    },
    mqOut: { speaker: 'narrator', text: 'He walks off a little way across the sand, and comes back.', next: 'mqOut2' },
    mqOut2: { text: 'Eleven years I told him about that elbow! I tied it to him! A whole winter he had it tied to his side with a strap, and the day I took the strap off, out it came!', next: 'named' },
    named: {
      text: 'Dizas. He calls himself the Mouse. Thirty-one fights he had, with that elbow hanging out like washing. Then he stole a cloak out of the sick-room, and there was a man under it.',
      effects: (c) => c.setFlag('clue-mus', true),
      next: 'mq2',
    },
    mq2: { text: 'He’s in the burned shop, off the Vicus Tuscus. He sends a boy round here for liniment, and I let him have it. It’ll be the elbow, it’ll be giving him pain by now.', next: 'mq2b' },
    mq2b: {
      text: 'If it comes to it, stay on his left, he can’t get round to you there. And tell him I asked after it, will you? Feet, Pullus! Feet!',
      effects: (c) => c.setFlag('mus-elbow', true),
      end: true,
    },
    n0: {
      text: drill('Don’t move. Stay like that. All of you, look at this! That’s what I mean by the back foot!', 'Thank you. Who taught you to stand? What do you want?', 'Don’t move. …No, leave it there, I want to remember that, I’ll want it in the morning for the new ones. Who taught you to stand? What do you want?'),
      choices: [
        { text: 'To fight on your sand.', goto: 'n1' },
        { text: 'To fight. Does that bother you?', if: female, goto: 'n0f' },
        { text: 'Just looking.', end: true },
      ],
    },
    n0f: { text: 'Does what bother me? …Oh! No, no. You’ve a better hip for it than any of them, it’s lower, you could build on that. It’s your thumb that bothers me.', next: 'n1' },
    n1: {
      text: 'As a guest, it’s three fights, you’re paid, and you go home. Or you swear, and then you’re the school’s, and you don’t go home. It’s the same sand, and it’s the same thumb. Take it off the top.',
      choices: [
        { text: 'As a guest.', goto: 'n2' },
        { text: 'Tell me exactly what the oath costs.', goto: 'n3' },
        { text: 'I’ll swear the oath.', goto: 'n4' },
      ],
    },
    n2: { text: 'Three denarii a bout, and more for the last. Successus has the swords. Don’t take the heavy one. Everybody takes the heavy one, and by the second bout they’re holding it up with their chin.', next: 'signedGuest' },
    signedGuest: { speaker: 'narrator', text: 'He writes “guest” on the roll, and next to it, “feet”.', effects: (c) => c.setFlag('ludus-status', 'guest'), end: true },
    n3: { text: 'They can burn you, tie you up, beat you, and kill you with a sword. That’s the words. And there’s people who won’t sit at a table with you after. I eat with the horses, mostly. You do get your own hook.', next: 'n3b' },
    n3b: {
      speaker: 'narrator',
      text: 'The oath: Infamia +20 now, and never below 10 again; +2 for every public bout. Above 20, no equestrian’s ring. In return: the ranks of the Ludus, a name the benches know, and better purses.',
      next: 'n1',
    },
    n4: {
      text: 'Stand up straight for it, then. Heels together. Say it after me. “To be burned, bound, beaten, and killed by the sword.”',
      choices: [
        { text: '“To be burned, bound, beaten, and killed by the sword.”', goto: 'n5', effects: (c) => void c.game.factions?.join('ludus-magnus') },
        { text: 'As a guest, I think.', goto: 'n2' },
      ],
    },
    n5: { text: 'You dropped your shoulder on “killed”. They nearly all do. No, no, it’s done now, you’ve said it, you can’t have it again. It’s only so that you know.', next: 'signedOath' },
    signedOath: { speaker: 'narrator', text: 'He writes your name on the roll, under forty-one others. Nine of them have a line through.', effects: (c) => c.setFlag('ludus-status', 'auctoratus'), end: true },
    // ---- while the bouts are on
    g0: { text: 'Get a sword off Successus, and tell Asiaticus when you’re ready. And come up off your heels, you’re not waiting for a cart! Up. Up. There. Now stay like that till you’re over there.', end: true },
    fighting: { text: 'Don’t look at me! Look at him! Not his face, what’s his face going to do to you? His hip! Look at his hip!', end: true },
    // ---- afterwards
    d0: {
      text: (c) =>
        rotate(c, '_after', [
          questVar(c, LUD, 'halfPurse') ? 'You were doing it right, and then you stopped. Why did you stop? It was the back foot, it went to sleep. You’ve got to keep telling it. Come here, I’ll show you.' : 'You did it all wrong, and he fell over, and I’ve been awake about it. It was the back foot. You put it down where nobody would put a foot, so he wasn’t ready. Come here and do it again.',
          'Show me your hands. …No. Tomorrow. They’re shaking, and you’re standing there hoping I won’t say so. Go and eat something, and sit down to it.',
          'Is that the same thumb? Give it here. Let it go loose. It wants to lie along the side, like a dog by a fire, and you’ve got it up on the table.',
        ]),
      choices: [
        { text: 'The man with the curved blade. Who?', if: (c) => stage(c, MQ2) === 'ludus' && !c.flag('clue-mus'), goto: 'named' },
        { text: 'Train me.', end: true, effects: (c) => c.openService('train') },
        { text: 'Goodbye.', end: true },
      ],
    },
  },
});

// ------------------------------------------------------------------ Successus (kit and arena stock)

const successusAsk: DialogueChoice[] = [
  { text: 'What do you keep for sale?', if: (c) => completed(c, LUD) || !!c.game.player?.inventory?.count('rudis'), end: true, effects: (c) => c.openService('barter') },
  { text: 'Euhodus says you signed for nine swords.', if: (c) => c.flag('nine-swords') === 'asked' && !c.flag('nine-counted'), goto: 'nine' },
  { text: 'His boy sold one on the way here.', if: (c) => c.flag('nine-swords') === 'known', goto: 'eight' },
  { text: 'Goodbye.', end: true },
];

const successus = defineDialogue({
  id: 'npc-successus',
  npcs: ['npc-successus'],
  priority: 80,
  start: (c) => (stage(c, LUD) === 'kit' ? 'k0' : 'hub'),
  nodes: {
    k0: {
      text: 'Sign there for the sword. That’s number four, it’s got a bite out of it, I know about the bite. There for the shield. And there, to say you’ve signed. Which shield is it?',
      choices: [
        { text: 'The scutum.', goto: 'issueScutum' },
        { text: 'The parmula.', goto: 'issueParmula' },
        { text: 'I’ll bring my own shield.', if: (c) => !!c.game.player?.inventory?.equipped('offHand'), goto: 'issueOwn' },
      ],
    },
    issueScutum: { text: 'The big one, that’s nineteen, it’s on the back. If it comes back without a nineteen on it, then it isn’t mine, and I don’t want it, and I’ll want nineteen.', end: true },
    issueParmula: { text: 'The little one, that’s number six. Everybody likes six, till somebody hits them. There’s a dent at the top, that’s old, that’s written down. Don’t you go adding to it.', end: true },
    issueOwn: { text: 'Your own shield, then, and I’ve never seen it, and it’s not going on one of my hooks. The sword’s mine, though, and it’s wood. You can’t take a sharp one in there.', end: true },
    hub: {
      text: (c) =>
        c.flag('nine-swords') === 'told'
          ? rotate(c, '_eight', ['Go on, ask me how many swords. …Eight! Ask me tomorrow as well, if you’re passing.', 'Turn that over. What does it say? …That’s right, that’s one of mine, that’s number four.'])
          : rotate(c, '_hub', ['Is that one of mine? Turn it over. If it’s mine there’s a number on the back, and a bit of red string.', 'Don’t lean there, please! That’s forty shields on twenty-six hooks, it took me all morning, and it’s only the top one that’s holding them.', 'Wait, let me get to the end, or I’ll have to go back. …Six, seven, eight. Eight. Yes?']),
      choices: successusAsk,
    },
    nine: { text: 'I did sign. And I’ve got eight. I’ve counted them every night since April! I count everything, I count the stairs. And that one day I had a tooth, and I just signed.', effects: (c) => c.setFlag('nine-counted', true), choices: successusAsk },
    eight: { speaker: 'narrator', text: 'He sits down on the shields. It is some time before he says anything.', next: 'eight2' },
    eight2: { text: 'So it was eight. It was eight the whole time! …I’ve had all the beds out. I’d started on my wife’s spoons.', effects: (c) => { c.setFlag('nine-swords', 'told'); c.changeDisposition(10); }, choices: successusAsk },
  },
});

// ------------------------------------------------------------------ Asiaticus (the referee)

const asiaticus = defineDialogue({
  id: 'npc-asiaticus',
  npcs: ['npc-asiaticus'],
  priority: 80,
  start: (c) => {
    const s = stage(c, LUD);
    if (s === 'bout1' || s === 'bout2' || s === 'bout3') {
      if (boutOn(c)) return 'calls';
      // After a refused missio the doctor keeps the player off the sand for an hour.
      if (Number(questVar(c, LUD, 'retryAfter')) > (c.game.time?.totalHours ?? 0)) return 'rest';
      return `ready${s.slice(4)}`;
    }
    if (s === 'kit') return 'needKit';
    // The daily practice bout (after lud-01): the call, then "Ready."; while it runs, the bout.
    if (c.quest(LUSIO)?.running) return Number(questVar(c, LUSIO, 'bout')) ? 'calls' : 'lusio';
    return 'hub';
  },
  nodes: {
    lusio: {
      text: (c) => lusioFoe(c.game.time?.dayIndex ?? 0).call,
      choices: [{ text: 'Ready.', goto: 'lusioBegin' }, { text: 'One moment.', end: true }],
    },
    lusioBegin: { text: 'Wait for the horn. …That was it. Go on!', end: true },
    // What does he shout? Whatever he's told (content/ringname.ts).
    ready1: {
      text: (c) =>
        c.flag('ludus-name')
          ? 'It’s Pullus. He’s new, he’s only on his fourth week. If you see it coming, shield. If it’s too late for the shield, move. And give him a nod first, would you? He likes a nod.'
          : 'It’s Pullus first. Now, what do I call you? I can’t go out there with nothing. “Pullus! In his fourth week! Against…” You see? I’ve got to have something to land on.',
      choices: [
        { text: 'Ready.', goto: 'begin1' },
        { text: 'Nobody.', if: (c) => !c.flag('ludus-name'), goto: 'callNobody' },
        { text: 'The Terror of the Appian Way.', if: (c) => !c.flag('ludus-name'), goto: 'callTerror' },
        { text: 'One moment.', end: true },
      ],
    },
    callNobody: { text: '“Pullus! Against Nobody!” …They’ll think I’ve given him the day off. No, no, you said Nobody, I’ll shout Nobody. I’ll do it slowly.', effects: (c) => c.setFlag('ludus-name', 'nobody'), next: 'ready1' },
    callTerror: { text: 'Oh, that’s good! That’s got some length to it. Which part of the Appian Way?', choices: [{ text: 'From Bovillae to the gate.', goto: 'callTerror2' }, { text: 'All of it.', goto: 'callTerror2' }] },
    callTerror2: { text: 'I’ll need to breathe in for that. “The Terror of the Appian Way, from Bovillae to…” No. I’ll have some honey first.', effects: (c) => c.setFlag('ludus-name', 'terror'), next: 'ready1' },
    ready2: {
      text: '“Auctus! Eighteen wins!” He comes in low, and he comes round the side of your shield, so don’t stand behind it feeling safe. And if he doesn’t stop when I say, it’s not rudeness, it’s his ear.',
      choices: [{ text: 'Ready.', goto: 'begin2' }, { text: 'One moment.', end: true }],
    },
    ready3: {
      text: (c) => `It’s Nereus. Nearly everybody loses to him, the first time. It’s only wood, you wake up and you come back. When the net goes round, get out sideways. If you’re in it, shield up, and pull. And if he puts a finger up, you stop, right there, whatever they’re shouting.${female(c) ? ' They’ve heard it’s a woman. They’ve brought cushions.' : ''}`,
      choices: [{ text: 'Ready.', goto: 'begin3' }, { text: 'One moment.', end: true }],
    },
    begin1: { text: 'Wait for the horn. …No, that’s a man selling eels. Wait. …That’s it!', end: true },
    begin2: { text: 'When I put the stick in, you stop. Both of you. I’m looking at you, Auctus. …Horn!', end: true },
    begin3: { text: 'Sit down at the front! They can’t see! …Horn.', end: true },
    calls: { text: 'Apart! When the stick goes in, you stop! Whose tooth is that?', end: true },
    rest: { text: 'The doctor says an hour. Sit down. …Not there. That’s where people land.', end: true },
    needKit: { text: 'With what? You’re not bringing that in here, it’s got an edge on it. Successus has wooden ones.', end: true },
    hub: {
      text: (c) => rotate(c, '_hub', c.flag('ludus-name') === 'nobody' ? ['Nobody! Come in! …You see, it doesn’t work indoors, either.', 'A man asked me who was on next, and I said, “Nobody!” So he picked up his cushion and went home. I ran after him down the street, shouting it.'] : ['I’m resting my voice, they’ve got me on honey and water. What is it?', '“He’s up! He’s on his feet!” …He isn’t, they’ve got him under the arms. But you have to shout it, or they come down to look.', 'Mind the stick! It’s had two eyes out, that stick, and one of them was mine.']),
      choices: [
        {
          text: (c) => {
            const why = lusioWhy(c);
            return `Put me on the sand. (A practice bout)${why ? ` — ${why}` : ''}`;
          },
          if: (c) => completed(c, LUD) && !!c.game.life && !!jobRuntime(LUSIO) && !c.quest(LUSIO)?.running,
          enabled: (c) => !!jobRuntime(LUSIO)?.offerable(c.game),
          effects: (c) => c.startQuest(LUSIO),
          goto: 'lusio',
        },
        { text: 'Teach me to hold a shield.', if: (c) => completed(c, LUD), end: true, effects: (c) => c.openService('train') },
        { text: 'Goodbye.', end: true },
      ],
    },
  },
});

// ------------------------------------------------------------------ Auctus (the thraex)

const auctus = defineDialogue({
  id: 'npc-auctus',
  npcs: ['npc-auctus'],
  priority: 80,
  start: (c) => (reached(c, 'bout3') ? 'a0' : 'b0'),
  nodes: {
    b0: {
      text: 'I know you. No, don’t tell me. Did I hit you? Was it Capua? …Then I don’t know you. I’m sorry. I mostly know people by where I hit them.',
      choices: [
        { text: 'A man was killed at the Capena Gate. Low, and up, with a bent knife.', if: (c) => stage(c, MQ2) === 'ludus' && !c.flag('clue-mus'), check: { skill: 'rhetoric', difficulty: 25, pass: 'mus', fail: 'b1' } },
        { text: 'All right. Later.', end: true },
      ],
    },
    b1: { text: 'I’d have to think about that, and I’ve got a bout. You come and ask me after, if I can hear you.', end: true },
    a0: {
      text: (c) => rotate(c, '_a0', ['It’s you! That one on the ear was good, I can still hear it, it’s like a bee. Sit down. Have some of this.', 'Come round this side, would you? It’s that ear. I told my wife about it. She said, “Which ear?” And I said, “What?”']),
      choices: [
        { text: 'A man was killed at the Capena Gate. Low, and up, with a bent knife.', if: (c) => stage(c, MQ2) === 'ludus' && !c.flag('clue-mus'), goto: 'mus' },
        { text: 'How do I beat Nereus?', goto: 'a1' },
        { text: 'How’s the ear?', if: (c) => !c.memory.ear, goto: 'ear' },
        { text: 'Did Hermippus look at it?', if: (c) => !!c.memory.ear && !c.memory.pea, goto: 'pea' },
        { text: 'You’ve won eighteen?', if: (c) => !c.memory.won, goto: 'won' },
        { text: 'Goodbye.', end: true },
      ],
    },
    ear: { text: 'It’s stopped buzzing, and it’s started on a tune. I hummed it to Nereus, to see if he knew it. He does know it. He says I’m not to hum it when his sister’s here.', effects: (c) => { c.memory.ear = true; }, next: 'a0' },
    pea: { text: 'He had a good look, and he got a chickpea out. So that wasn’t you at all! He asked me how long I’d been deaf on that side, and I said, since my wedding.', effects: (c) => { c.memory.pea = true; }, next: 'a0' },
    won: { text: 'Eighteen, out of thirty! I can tell you all about the eighteen. I don’t know so much about the others, I was lying down. You’d have to ask Glaucus. He’s got it written down who by.', effects: (c) => { c.memory.won = true; }, next: 'a0' },
    a1: { text: 'He’s very polite. When he’s being polite to you, look where the net is. If it’s on you, get your shield up, and pull. Don’t lie there thinking about it. I lay there thinking about it.', choices: [{ text: 'A man was killed at the Capena Gate. Low, and up, with a bent knife.', if: (c) => stage(c, MQ2) === 'ludus' && !c.flag('clue-mus'), goto: 'mus' }, { text: 'Goodbye.', end: true }] },
    mus: {
      text: 'With his elbow out, like that? That’s Dizas. That’s the Mouse! He’s in the burned shop, off the Vicus Tuscus. Don’t tell Glaucus about the elbow, will you? He’ll only want to go round there.',
      effects: (c) => c.setFlag('clue-mus', true),
      end: true,
    },
  },
});

// ------------------------------------------------------------------ Nereus

const nereusAsk: DialogueChoice[] = [
  { text: 'You were holding back.', if: (c) => !c.memory.r1, goto: 'r1' },
  { text: 'Thirty-one wins. Why are you still here?', if: (c) => !c.memory.r3, goto: 'r3' },
  { text: 'Teach me the spear.', goto: 'r2' },
  { text: 'Goodbye.', end: true },
];

const nereus = defineDialogue({
  id: 'npc-nereus',
  npcs: ['npc-nereus'],
  priority: 80,
  start: (c) => {
    const q = c.quest(LUD);
    if (q?.running && q.stage === 'missio') return 'm0';
    if (q?.done) return 'r0';
    return 'idle';
  },
  nodes: {
    // ---- the missio (a lusio: nobody dies, and the winner decides)
    m0: {
      speaker: 'narrator',
      text: (c) =>
        `Nereus is down on one knee, with one finger up. Asiaticus has put his stick between you, and everybody is looking at you.${c.flag('ludus-name') === 'nobody' ? ' At the back a man is asking why, if nobody’s beaten him, he’s on the floor.' : ' The benches are shouting, and it isn’t all the same word.'}`,
      choices: [
        { text: 'Spare him.', goto: 'spared' },
        { text: 'Strike the yielded man.', goto: 'struck' },
      ],
    },
    spared: {
      text: 'Thank you. That’s very good of you. It was the shield, wasn’t it? I was quite certain you’d go to your left. …I’m so sorry, could I trouble you for a hand up? It’s this knee.',
      effects: (c) => {
        c.game.devotion?.sparedYielded();
        c.game.standing?.addFame('dist-vallis-colossei', 2);
        c.game.factions?.addReputation('plebs', 2);
        c.setFlag('nereus-spared', true);
      },
      end: true,
    },
    struck: {
      speaker: 'npc-asiaticus',
      text: 'Get back! It’s wood! They get up again, that’s what it’s for! …Give me that. Give it to me. Look at your hands.',
      effects: (c) => {
        c.game.factions?.addReputation('ludus-magnus', -5);
        c.setFlag('nereus-spared', false);
      },
      end: true,
    },
    // ---- after the bout (dlg-lud01-nereus)
    r0: {
      text: (c) => {
        const hello = c.flag('ludus-name') === 'nobody' ? 'Good day, Nobody.' : c.flag('ludus-name') === 'terror' ? 'Good day, Terror.' : 'Good day.';
        return `${hello} ${c.flag('nereus-spared') === false && !c.memory._met ? ((c.memory._met = 1), 'No, please, don’t apologise. People get carried away, I’ve done it myself. I only wish you’d used the flat.') : rotate(c, '_met', ['I’ve been thinking about your shield. Most people run from a net, you see, and you put the shield in it. I’ve told the others. I do hope you don’t mind.', 'I wonder, would you hold that end for me? Thank you. A little tighter. That’s perfect. Now, if you could possibly stay like that until about noon.', 'Is the shoulder any better? You were holding it when you went out. I did mean to come after you and ask, only I was still in the net.'])}`;
      },
      choices: nereusAsk,
    },
    r1: { text: 'A little. I’m sorry. If you can hear the net, it’s missed you, so I let you hear it, twice. It seemed only fair, for a first time.', effects: (c) => { c.memory.r1 = true; }, choices: nereusAsk },
    r2: { text: 'I’d be delighted. Hold it further back, if you would. It wants to go wherever you’re looking, so do look.', effects: (c) => c.openService('train'), end: true },
    r3: { text: 'They very kindly offered me the wooden sword, in the spring. I said, when the nets are mended. But there’s always a bit more to do on a net, you know. You pull on one thread, and then…', effects: (c) => { c.memory.r3 = true; }, choices: nereusAsk },
    idle: {
      text: (c) => rotate(c, '_idle', ['Good day. Do forgive me for not getting up. If I let go of this end, I’m afraid I’ll never find it again.', 'I expect they’ll give you Pullus first. He’s left-handed. I don’t think he knows, and I haven’t liked to say anything.', 'I’m so sorry, have you been there long? You should have said something. You should have trodden on the net.']),
      end: true,
    },
  },
});

// ------------------------------------------------------------------ Hermippus (the physician)

const hermippusLife = lifeChoices('npc-hermippus');

const hermippus = defineDialogue({
  id: 'npc-hermippus',
  npcs: ['npc-hermippus'],
  priority: 80,
  start: (c) => (completed(c, LUD) && !c.flag('hermippus-patched') ? 'patch' : 'hub'),
  nodes: {
    patch: {
      text: 'Look at the door. What colour would you call that door? …There. That was your shoulder going back in. Lie down till they light the lamps. If Glaucus comes, shut your eyes, or he’ll show you what you did.',
      effects: (c) => {
        treat(c);
        c.setFlag('hermippus-patched', true);
        c.game.events.emit('rpg:notify', { text: 'Hermippus patches you up. Press T to wait until the lamps are lit.', kind: 'info' });
      },
      next: 'patched',
    },
    patched: { speaker: 'narrator', text: 'He puts a cup in your hand. It was wine once, and then something was done to it.', end: true },
    hub: {
      text: (c) => rotate(c, '_hub', ['Is that yours, or somebody else’s? The blood. …And how old were you when you learned to swim? No, don’t look down. Tell me about the swimming.', 'Not on that one, please, he’s only asleep. Sit here. Now, tell me the names of all your uncles, slowly, and don’t look at what I’m doing.', 'Show me the thumbs first, it’s nearly always thumbs. What did you have for breakfast? Was it nice? Was there honey? …And that’s that one done.']),
      choices: [
        { text: 'Wasn’t this cloak taken from here?', if: (c) => !!c.flag('mus-cloak') && !c.flag('cloak-returned') && c.hasItem('cucullus'), goto: 'cloak' },
        { text: 'Treat my wounds. (2 den.)', enabled: (c) => c.denarii() >= 2, effects: (c) => { if (c.pay(2)) treat(c); }, goto: 'treated' },
        { text: 'What do you sell?', end: true, effects: (c) => c.openService('barter') },
        { text: 'Teach me. (Medicina)', end: true, effects: (c) => c.openService('train') },
        // His mortar and anything else the life of the city gives him (src/life/talk.ts).
        ...hermippusLife.choices,
        { text: 'Goodbye.', end: true },
      ],
    },
    cloak: { text: 'Where did you get that? There was a man under that! He’s asked me for it every day since the winter. I’ve been telling him it’s in the wash.', choices: [{ text: '(Give it back.)', goto: 'cloak2', effects: (c) => { if (c.takeItem('cucullus')) c.setFlag('cloak-returned', true); } }, { text: 'I’ll hang on to it for now.', goto: 'hub' }] },
    cloak2: { speaker: 'narrator', text: 'He takes it behind the curtain. There is some talk, and he comes out again without it.', next: 'cloak3' },
    cloak3: { text: 'He says it’s been worn.', effects: (c) => c.changeDisposition(8), next: 'hub' },
    treated: { text: 'And who lived next door to you, when you were little? Did they have a dog? …There, you see, all finished. You can use it, but don’t use it for anything.', next: 'hub' },
    ...hermippusLife.nodes,
  },
});

// ------------------------------------------------------------------ the rest of the school

const SEND: Record<string, string> = {
  pig: 'The Silver Pig. Oh, the boy’ll be pleased. I shan’t see him again till tomorrow.',
  mother: 'Which road’s that? …How far? He’ll want the mule, then, and that’s two asses, and I’ve only put down for sandals.',
  nowhere: 'That’s what they all say! Look, I’ve got it all the way down the page. “Not going to.” “Not going to.” I’ve started putting the date by them.',
};
const BOY: Record<string, string> = {
  pig: 'Oh, you’re all right! Only the boy’s been. He’s told the whole of the Silver Pig you’re dead, and they’ve had a collection, and now I don’t know who to give it back to.',
  mother: 'Oh, you’re all right! Only the boy’s gone, on the mule, to your mother. I’ve sent another boy after him, to say you aren’t. He’s on foot.',
  nowhere: 'Oh, you’re all right! And I’d ruled you off! I’ll have to do the whole page again now, and they count the pages.',
};

const celer = person({
  id: 'npc-celer',
  flow: true,
  greet: 'You’re the new one, are you? Good, good. Where do we send word, if you die? It’s nothing personal, it’s only so that the boy knows which way to run.',
  again: (c) => {
    if (c.flag('ludus-boy-sent')) {
      c.setFlag('ludus-boy-sent', false);
      return BOY[String(c.flag('ludus-send-to'))] ?? BOY.nowhere;
    }
    return rotate(c, '_again', ['“Two bronze lamps, one awning, one boar.” …We haven’t got a boar. Have we? Who’s written “boar”? What does a boar eat?', 'If it’s about the barley, I know about the barley. It’s four sacks a day, and nobody likes it, and it’s me who has to sign for it.', 'Are you today’s, or are you yesterday’s? Only yesterday’s have been paid for.']);
  },
  answers: [
    { text: 'To the Silver Pig.', if: (c) => !c.flag('ludus-send-to'), goto: 'send', effects: (c) => c.setFlag('ludus-send-to', 'pig') },
    { text: 'To my mother.', if: (c) => !c.flag('ludus-send-to'), goto: 'send', effects: (c) => c.setFlag('ludus-send-to', 'mother') },
    { text: 'I’m not going to die.', if: (c) => !c.flag('ludus-send-to'), goto: 'send', effects: (c) => c.setFlag('ludus-send-to', 'nowhere') },
  ],
  topics: [
    { ask: 'Does the school make any money?', say: 'It costs! They eat barley for two years, and there’s the oil, and there’s a doctor, and then it’s all over in the one afternoon. I’ve written to ask if we could have longer afternoons.', once: true },
    { ask: 'I’m looking for a man who hires out knives.', say: 'Any of them could, and none of them’d tell me, I only do the barley. Ask Glaucus. He never knows their names, but he knows all their arms.', if: (c) => stage(c, MQ2) === 'ludus' && !c.flag('clue-mus'), once: true },
    { ask: 'Why hasn’t Nereus been let go?', say: 'We offered him, in the spring! He said, when the nets are mended. So I went down to see how many there were, for the list. There’s one net.', once: true },
  ],
  nodes: { send: { text: (c) => SEND[String(c.flag('ludus-send-to'))] ?? SEND.nowhere } },
  bye: 'Goodbye.',
});

const tirones = person({
  id: 'npc-ludus-tirones',
  npcs: ['npc-pullus'],
  flow: true,
  greet: 'Good day. You’re the guest, aren’t you? Only I’m supposed to hit you, later on. Is that all right? They said you knew.',
  again: (c) => {
    if (c.flag('pullus-oven') === 'yes') {
      c.setFlag('pullus-oven', 'done');
      return 'She came! She looked in the oven, and she cried, and she said I’d got thin. I’d carried sixty sacks for that baker by then, and now I can’t get my arms up. Please don’t tell Glaucus.';
    }
    return rotate(c, '_again', reached(c, 'bout2') ? ['I nearly had you, didn’t I? Did it look as if I nearly had you? If you were sitting a good way back?', 'I’ve been practising that one. It’s the same as it was before, only now I shout first. Glaucus says not to shout first.'] : ['Which hand do you hold yours in? …Oh. Is it? Everybody’s been telling me, and I thought they were the ones doing it wrong.', 'I’ve been hitting the post since it got light. I think I’ve hurt it. It’s got a sort of a lean.']);
  },
  topics: [
    { ask: 'Does your mother know you’re here?', say: 'She thinks I’m at a baker’s. I told her I was somewhere with a lot of people and they fed us, and she thought it was a baker’s. And now she’s coming up for the games, and she wants to see the oven.', if: (c) => !c.flag('pullus-oven'), once: true },
    { ask: 'There’s a baker in the Velabrum. You could borrow his.', say: 'Would he let me stand in it? By it. I’d only need it for the one morning, and I could carry things. Would you ask him? I’d go myself, only they count us.', if: (c) => !!c.memory['_once:t0'] && !c.flag('pullus-oven'), effects: (c) => c.setFlag('pullus-oven', 'asked') },
    { ask: 'Why did you sign on?', say: 'My father owed fifteen hundred, and it’s only for the year. There were five of us came in together. They don’t tell you anything. You just notice there’s a hook with nothing on it.', once: true },
    { ask: 'How’s the training?', say: 'Glaucus says I always look at where I’m going to hit, and then they know. So now I look somewhere else. And now I don’t know, either.', once: true },
  ],
  bye: 'Goodbye.',
});

export default [glaucus, successus, asiaticus, auctus, nereus, hermippus, celer, tirones];
