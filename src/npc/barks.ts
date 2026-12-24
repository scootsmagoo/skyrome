/**
 * Barks: one-liners spoken in passing, shown as subtitles with the speaker's name (GDD §15.1;
 * every bark is subtitled, §4.5). They are English throughout, and they are ordinary: people with
 * a basket, a cold and somewhere to be, heard in passing. What a joke there is belongs to the
 * people with names (docs/design/story-street-2026-12.md). A shout is something a person would shout.
 *
 * Tables are keyed by situation and role; named NPCs' own `NpcDef.barks` take precedence for
 * greetings and ambient lines. `BarkDirector` rations them: one subtitle every few seconds, each
 * speaker at most every ~30 s, and no line repeated until a dozen others have been heard.
 */
import type { Rng } from '../core/Rng';
import type { DayPhase } from './crowd/budget';

export type BarkKind = 'greet' | 'ambient' | 'shoved' | 'dazed' | 'dropped' | 'weapon' | 'thunder' | 'flee' | 'grazed' | 'gawk' | 'cheer' | 'jeer' | 'floored' | 'throws' | 'guard' | 'brushoff' | 'vendor' | 'crime' | 'sordidus' | 'lautus';

type Table = Record<string, readonly string[]>;

/** Greetings and lines said to the player passing close by, per bark table. */
const GREET: Table = {
  citizen: ['Good day.', 'Morning. …Is it still morning?', 'Hello.', 'Mind the step there.', 'After you.', 'Sorry, were you going this way?'],
  woman: ['Good day.', 'Excuse me.', 'Is this the end of the queue?'],
  senator: ['Yes, yes. Good day.', 'Could you move that?', 'Not now.'],
  client: ['Have you seen a man in a litter? A green one?', 'Is he out yet?', 'Good day.'],
  matron: ['Good day.', 'Mind the hem, please.'],
  slave: ['Excuse me.', 'Can I get by?', 'Sorry. Sorry.'],
  merchant: ['Have a look. You needn’t buy.', 'Good day. Is it for you, or is it a present?', 'That one’s sold. That one isn’t.'],
  worker: ['Good day.', 'Mind the dust.', 'Keep to that side, would you?'],
  soldier: ['Keep moving, please.', 'Keep it peaceful.', 'Good day.'],
  vigil: ['Is that lamp yours?', 'Good evening. Nothing burning?', 'You’re out late.'],
  priest: ['Good day.', 'Quietly past here, please.', 'We’re just about to start.'],
  vestal: ['…'],
  idler: ['Do you want a game?', 'Sit down, if you like. It’s warm, this step.'],
  beggar: ['Have you got an as?', 'Anything at all.', 'Thank you anyway.'],
  child: ['Are you a gladiator?', 'What’s in your bag?', 'Race you to the fountain!'],
  elder: ['Good day, young one.', 'I’m going as fast as I can.'],
  foreigner: ['Excuse me. The Forum, is it this way?', 'Good day. You speak slowly? Yes?', 'Excuse me. Is this a queue?'],
  reveler: ['Hello! Hello, hello.', 'Have some of this. No, have it.', 'Do you know the words to the next bit?'],
  carter: ['Mind out!', 'Mind the mule, she leans.'],
  farmer: ['Good day. It’s all fresh, that.', 'Mind the basket, it’s eggs.', 'Has the market started?'],
  traveller: ['Good day. Is this it, then? Is this Rome?', 'Excuse me. Which way’s the Forum?', 'Is there anywhere to sit down?'],
  portitor: ['Anything to pay on?', 'What’s in the bundle?', 'Open that, please.'],
  sortilega: ['Give me your hand. No, the other one.', 'Sit down. It won’t take long.', 'You’ve lost something. Was it a key?'],
  argentarius: ['Good day. Changing, or borrowing?', 'I’ll have to weigh that.', 'Is that a real one?'],
  tibicen: ['Shh. They’re starting.', 'Go round, please. Behind.'],
  scriba: ['Do you need something written? It’s a sesterce a page.', 'Greek or Latin?', 'Is it a letter, or is it a complaint?'],
  margaritarius: ['Pearls. You can touch that one, it’s glass.', 'Is it for your wife?', 'Hold it up to the light. Over the tray, please.'],
  piperarius: ['Pepper! Don’t breathe in!', 'Cinnamon. Ginger. Smell that.'],
  librarius: ['That’s a new one. It’s four denarii.', 'Are your hands clean?', 'You can read the first bit. Only the first bit.'],
  sutor: ['Let me see the soles.', 'Those want doing.', 'I can have them for tomorrow.'],
  thermopolium: ['It’s hot! Sit down, sit down.', 'There’s lentils left.', 'An as a cup. Two with honey.'],
  tonsor: ['You’re next, if you like.', 'Haircut? Just the back?'],
  magister: ['Good day. Boys, don’t look round.', 'We’re in the middle of something.'],
  fullo: ['Mind, that’s wet.', 'When did you say you wanted it for?'],
  pistor: ['Bread! It’s just out!', 'White or brown?', 'Mind, the tray’s hot.'],
  vinarius: ['Try it. Just try it.', 'How big’s your jug?', 'That’s the good one. That one’s the other one.'],
  ostiarius: ['He’s not up yet.', 'Name? You can wait over there.'],
  caseus: ['Have a bit. Go on.', 'That’s smoked. It’s meant to be that colour.'],
  lanius: ['Who’s next?', 'It was walking about this morning.'],
  factio: ['Are you Green?', 'Who are you for? Think about it.'],
  libelli: ['List of the fights! An as!', 'Cushion? It’s stone, you know, in there.'],
  nauta: ['Good day. Which way’s the river?', 'That’s our rope, mind your feet.'],
  balneator: ['It’s a quadrans. Not in those shoes.', 'We’re open at the eighth hour.'],
  botularius: ['Sausage? It’s hot.', 'Two asses. Mind your chin.'],
  piscator: ['It’s fresh. Look at its eye.', 'Eels, bream, mullet!'],
  frumentum: ['Token? …That’s last month’s.', 'Next. Have you got a sack?'],
  saepta: ['You can sit on it. Not for long.', 'That’s tortoiseshell, that is.'],
  haruspex: ['Stand back a bit, please.', 'Is this one yours? The sheep?'],
  gladiator: ['Good day.', 'Mind yourself, I’ve got to swing this.'],
  rudis: ['Off the sand, please.', 'Get back behind the rail.'],
};

/** Overheard chatter: mostly half of somebody else's conversation. Role and district lines are mixed in. */
const AMBIENT: Table = {
  tibicen: ['Is that the cue? Was that him nodding?', 'I’ve a cold sore. Of all the days.'],
  scriba: ['How are you spelling “Philippus”?', 'Read it back? “Dear brother, no.”', 'I’m out of black.'],
  librarius: ['Who’s put book six in with the cookery?', 'He brought it back. He said he didn’t like the end.'],
  thermopolium: ['Two lentils, one without!', 'Whose is the chickpeas?', 'We’re out of the bread. I’ve sent the boy.'],
  tonsor: ['Hold still. …Hold still.', 'Did he say when he’d be back?'],
  magister: ['Again, please. From the top.', 'Who’s talking? Is it you?', 'No, you can’t. You went before we started.'],
  fullo: ['Has this got a name in it?', 'Turn that one over, it’s only done one side.'],
  pistor: ['Is that the last of the white?', 'Mind the peel, mind the peel.', 'Shut the oven door!'],
  vinarius: ['That jar’s off. Smell that.', 'He said Falernian. He didn’t say how much of it.'],
  ostiarius: ['No, he’s not in. That’s what I’ve been told to say.', 'You were here yesterday. …And yesterday I said tomorrow.'],
  factio: ['He had him on the turn. He had him!', 'What’ve they done to that grey?', 'I can’t watch it. Tell me when it’s over.'],
  libelli: ['There’s two Celers on here. Which Celer is it?', 'I’ve got eleven left.'],
  nauta: ['Pull. …Pull. …All right, who’s not pulling?', 'It’ll blow, this afternoon.'],
  balneator: ['Whose towel’s this?', 'There’s somebody asleep in the hot one.', 'No running! No running on the wet!'],
  frumentum: ['No, it’s in alphabetical order. No. You’re an F.', 'It’s one sack each. That’s your cousin, is it?'],
  haruspex: ['Hold the light. There. Is that a line, or is that fat?', 'Has somebody washed this?'],
  gladiator: ['My arm’s gone dead.', 'Is it barley? It’s barley.', 'Who’s got my other greave?', 'He says I drop my elbow. Do I drop my elbow?', 'I’m on in the third pair. After the net man.'],
  rudis: ['Feet!', 'Break! …Break, I said!', 'Go on, he’s fine. He’s up.'],
  citizen: [
    'So I said, well, whose is it, then?',
    'It’s gone up again. It was two last month.',
    'He’s never been the same since the stairs.',
    'No, that’s his brother. The other one’s dead.',
    'I’ve left the door open. Have I left the door open?',
    'They were at it till the second watch. Hammering.',
    'You can’t get it any more. Not the good one.',
    'I’m not saying he took it. I’m saying it was there.',
    'It’ll rain. My knee says it’ll rain.',
    'What did you do with the string?',
  ],
  woman: ['He’s got a rash. I’ve told him to leave it alone.', 'I said to her, you can have it back when you’ve washed the pot.', 'It’s her third. They’re hoping for a girl.', 'Did you bring the basket? I thought you had the basket.'],
  senator: ['What does he want? …What did I say last time?', 'Is it far? I said I wouldn’t walk.', 'Remind me what this is about.'],
  client: ['Did he look at you? He looked at me.', 'I’ve been up since before light, and he had a headache.'],
  matron: ['Not that one, it’s bruised.', 'Where’s the girl gone?'],
  slave: ['She said the blue one. I’m nearly sure she said the blue one.', 'It’s got to be there by noon.', 'It’s not heavy. It’s only the corners.'],
  merchant: ['I can’t do it for that. I paid more than that.', 'Who’s had my small weights?', 'He’ll be back. He’s only pretending to go.'],
  worker: ['Left a bit. Left. …Put it down, put it down.', 'Who’s got the other end?', 'Is it dinner yet?'],
  soldier: ['Is it us on tonight?', 'My boots are still wet.', 'Who’s got the list?'],
  vigil: ['Is that smoke? …No, it’s supper.', 'My bucket’s got a hole in it. I’ve told them.', 'Two more hours.'],
  priest: ['Who’s seen to the wood?', 'It’s the left foot first. The left.'],
  vestal: ['Who’s with the fire?'],
  idler: ['That’s four. That’s four, I saw it.', 'You can’t have that one back. You’d let go of it.', 'It’s your turn. It’s been your turn.'],
  beggar: ['It’s cold, this end.', 'Somebody’s had my cup.'],
  child: ['You’re it! You are!', 'It was like that when I found it!', 'I can hold my breath till that lady gets to the corner.'],
  elder: ['There used to be a tree there.', 'I’ll just sit a minute.', 'I had the stairs down to a hundred and four. Now there’s more.'],
  foreigner: ['He said left. Then he pointed right.', 'How many is that, in our money?', 'I have been round this one before.'],
  reveler: ['Shh! My wife’s asleep. That’s our window.', 'I’m not singing. Who’s singing?', 'Where’s Rufus? Didn’t we have Rufus?'],
  carter: ['Back up. …Back up! …Where am I meant to go?', 'Come on, girl. It’s not far. I say that every time.'],
  farmer: ['He wanted them for nothing. I said, then you carry them.', 'I’ve got to be back for the milking.', 'I left home at midnight for this.'],
  traveller: ['We should have turned at the tomb.', 'My feet. …Don’t look at them.', 'He said the inn was clean. He said it was quiet, too.'],
  portitor: ['It’s a cabbage. I know it’s a cabbage. What’s in the cabbage?', 'It’s two and a half in the hundred. I don’t make it up.'],
  sortilega: ['It came out bad, so I did it again.', 'No, dear, that’s a stain.'],
  argentarius: ['It rings wrong. Hear that?', 'Carry the four…'],
};

/** Lines tied to a district (mixed into ambient chatter there, by day). */
const DISTRICT: Table = {
  'dist-forum-romanum': [
    'Is it our case? No. It’s still the goat.',
    'Don’t point. Never point. …Which one?',
    'I’ll see you by the pool. No, the other pool.',
    'They’ve cut a new board in the steps. It’s crooked.',
    'What’s he shouting about? Is it still the drains?',
    'I’ve got to be a witness. I don’t know what to.',
  ],
  'dist-fora-imperialia': [
    'Can you make out the top? I can’t make out the top.',
    'That one’s my uncle. Third row, with the bucket.',
    'Mind that rope!',
    'They’ve taken half the hill. My mother was born on that hill.',
    'It’s all marble. Where do you sit?',
  ],
  'dist-velia': ['Look up. Look how big his foot is.', 'How much? For that? It’s the size of a pea.', 'You can smell the pepper from here.', 'It used to be Nero’s face, my father said.'],
  'dist-vallis-colossei': [
    'Is it Nereus today? They said it was Nereus.',
    'We were right at the top last time. I saw a hat.',
    'Fill it up while you’re here. I’ll hold your bag.',
    'They start at the first hour, with the wooden swords. Every day. Clack, clack.',
    'Which gate are we? It’s on the token.',
  ],
  'dist-circus-maximus': ['Who’ve you got in the second?', 'I had two asses on him, and he fell off.', 'Save me a place. On the shady side.', 'They’ve got the grey out. Quick!'],
  'dist-velabrum-boarium': ['Mind the cows.', 'Is that barge ours?', 'It’s the vats. You stop noticing.', 'Watch where you put your feet.', 'The river’s low. You can see the old bridge.'],
  'dist-porta-capena': ['It’s gone down my neck again.', 'They mended it last year. I watched them.', 'Keep left. It’s dry on the left.', 'Is this the queue for in, or for out?'],
  'dist-subura': ['Look out below!', 'Who throws out a whole pot?', 'Which stair is it? They’re all the same stair.'],
};

/** Night lines for every district (docs/CONTENT.md §8.1 "Night"). */
const NIGHT: readonly string[] = ['Have you got a light? Mine’s gone out.', 'Is that somebody? …It’s only a cat.', 'Walk on the inside.', 'We should have gone home when they did.', 'That’s the bakers. Is it that late?'];

/** The Lemuria (docs/CONTENT.md §8.1; the first elapsed day, 11 May). */
const LEMURIA: readonly string[] = [
  'Black beans. Have you got the black ones? They’ve got to be black.',
  'Is it nine times? I lost count, and I had to start again.',
  'Don’t say his name. Not tonight.',
  'My father always wanted the door left open a bit. So I leave it.',
  'Did you hear a pan? That’s only next door.',
];

/** By class (docs/CONTENT.md §8.1 "By class"), keyed by bark table. */
const CLASS: Table = {
  senator: ['Who was that? He seemed to know me.', 'It’ll be a short war. It’s only a matter of who pays.'],
  matron: ['She’s wearing it again. The green.', 'Three cooks since the Kalends.'],
  citizen: ['It’s the rent on the first, and then there’s the oil.', 'My boy’s got his name down for the East.', 'I only came out for bread.', 'He owes me for that. He knows he does.'],
  elder: ['I knew his father. He couldn’t sing, either.'],
  woman: ['I’ve got to get back, I’ve left her with the little one.', 'Does this look clean to you?'],
  slave: ['Coming, master! …I’m coming!', 'Don’t tell them I stopped.', 'I’m four hundred short. It was three hundred, and then he put me up.'],
  soldier: ['Were you at Tapae? Which side of the river?', 'We’ll be in the East by winter. My wife doesn’t know.'],
  foreigner: ['At home this would be a hill.', 'My cousin said, ask for Marcus. There are a great many Marcuses.'],
  idler: ['Did you hear about the one on the stairs?', 'They say there’ll be games. They say that every time.'],
  vigil: ['Water on every floor! Is there water on every floor?', 'Who’s that? …All right. Mind how you go.'],
  carter: ['It’s got to be out by light. Move!'],
  reveler: ['Hold on. Hold on, I’m going to be sick. …No.'],
};

/** Lines tied to a phase of the day. */
const PHASE: Partial<Record<DayPhase, readonly string[]>> = {
  salutatio: ['There’s forty of them outside his door already.', 'Is my toga straight at the back?'],
  midday: ['It’s too hot. Come and sit in here.', 'Have you eaten?'],
  evening: ['Are you going to the baths? Wait for me.', 'I’ve got lentils on.'],
  night: ['Listen. Is that a cart?'],
  predawn: ['Is it morning, or haven’t we been to bed?', 'You can smell the bread.'],
};

/** Caught by a stray blow in someone else's fight. */
const GRAZED: readonly string[] = [
  'Ow! I’m not in this!',
  'The other one! Hit the other one!',
  'My arm! Look at my arm!',
  'I’m with him! No, I’m with nobody!',
  'Is that sharp? That’s sharp!',
  'Not here! Over there, there’s room over there!',
];
const SHOVED: readonly string[] = ['Careful!', 'Hey!', 'That was my foot!', 'Look where you’re going!', 'Do you mind?', 'What’s the hurry?', 'Ow! My elbow!'];
const SHOVED_SLAVE: readonly string[] = ['Sorry! Sorry.', 'My fault.', 'Sorry, I didn’t see you.'];

/** Getting up after being knocked down, and a load lost on the ground. */
const DAZED: readonly string[] = ['Oh… my head.', 'Ow. Ow, ow.', 'What hit me?', 'Is it bleeding? Look at it. Is it bleeding?', 'Who runs like that, in a crowd?', 'I’m all right. I’m all right. I’ll just stay here.'];
const DROPPED: readonly string[] = ['Don’t tread on it!', 'Oh, look at that.', 'That was all of it!', 'Leave it! I’ve got it.'];

/** A gunshot (the anachronism cheat, game/anachronism): thunder out of a clear sky, in the hand of a man. */
const THUNDER: readonly string[] = [
  'It came out of his hand!',
  'What is that? What is that?',
  'That was thunder! There’s no clouds!',
  'My ears! I can’t hear!',
  'Get down! Get down!',
  'Fetch somebody! Fetch a priest!',
  'Get inside! Leave the washing!',
  'Is it Jupiter? What have we done?',
];

const WEAPON: readonly string[] = ['Put that away!', 'He’s got a sword out!', 'There’s children here!', 'Easy. Easy, now.', 'Put it away before they see you.', 'I don’t want any trouble.'];
const CRIME: readonly string[] = ['Stop, thief!', 'I saw that!', 'He’s got my purse! Stop him!', 'That’s not yours!'];
const SORDIDUS: readonly string[] = ['What have you been in?', 'Is that you? That smell?', 'There’s a fountain just there.'];
const LAUTUS: readonly string[] = ['You’ve been to the baths.', 'Is that rose oil?'];
const FLEE: readonly string[] = ['Help! Somebody!', 'Run!', 'He’s killed him!', 'Get the children in!', 'Out of the way! Out of the way!'];
const GAWK: readonly string[] = ['There’s a fight!', 'Hit him!', 'Somebody stop them.', 'What’s it about?', 'I can’t see. What’s happening?', 'He’s down! …No, he’s up.'];
/** From the ring round a fight: their own man lands one, takes one, somebody goes down, and somebody lets fly. */
const CHEER: readonly string[] = ['Again! Same place!', 'In the ribs! Go for the ribs!', 'I’ve got two denarii on you! Go on!', 'Now! While he’s looking at it!', 'That’s it! That’s what I said to do!'];
const JEER: readonly string[] = ['Put your arm up! The other arm!', 'I’ve got two denarii on you!', 'Not with your head!', 'Move your feet! Both of them!', 'Is it too late to change?'];
const FLOORED: readonly string[] = ['Is that it? I’ve only just got here.', 'He’s down. Two denarii. No, now, please.', 'Does anybody know him?', 'Did he hit his head? I heard a noise.', 'Can we go through now?'];
const THROWS: readonly string[] = ['Have that!', 'Here! Catch!', 'Take that! …I’ll want that back!'];
const GUARD: readonly string[] = ['Stop there!', 'Break it up!', 'Drop it! Drop it, now!', 'You! Stand still!'];

const BRUSHOFF: Table = {
  citizen: ['Not now, sorry.', 'I can’t stop.', 'Ask somebody else, I’m late.'],
  woman: ['I don’t know you.', 'Not now, please.'],
  senator: ['Speak to my secretary.', 'Do I know you?'],
  client: ['Not now, he’s coming out.'],
  matron: ['Not now.', 'Speak to my steward.'],
  slave: ['I can’t stop. I’m sorry.', 'You’d have to ask the master.'],
  merchant: ['I’m with somebody.', 'Are you buying? Then in a minute.'],
  worker: ['I can’t, he’s watching.'],
  soldier: ['Keep moving, please.', 'Tell them at the post.'],
  vigil: ['Not now. Go home.'],
  priest: ['Not during, please.', 'Come back after.'],
  vestal: ['The Vestal does not answer. Her attendant waves you away.'],
  idler: ['Shh, I’m counting.'],
  beggar: ['I’m having my dinner.'],
  child: ['I’m not allowed!'],
  elder: ['What? You’ll have to speak up.'],
  foreigner: ['Sorry. My Latin is… sorry.'],
  reveler: ['Shh. If I talk I’ll fall over.'],
  carter: ['Can’t stop!'],
  farmer: ['Not now, I’m selling.', 'I’m not from here.'],
  traveller: ['I’m sorry, I don’t know. I’ve just got here.'],
  portitor: ['There’s a queue.', 'Next!'],
  sortilega: ['I’m with somebody. Well, I’m about to be.'],
  argentarius: ['One moment. I’ll lose my place.'],
};

const VENDOR: readonly string[] = ['Chickpeas! Hot chickpeas!', 'Sausages! Mind, they’re hot!', 'Fish sauce! Bring your own jar!', 'Matches! Who needs matches?', 'Bread! Last of the white!', 'Figs! Twelve for two!'];

export interface BarkContext {
  kind: BarkKind;
  /** Bark table key of the speaker (roles.ts `barks`). */
  table: string;
  district?: string;
  phase?: DayPhase;
  /** Named NPC's own lines (used for greet / ambient). */
  own?: readonly string[];
  /** The first elapsed day is a Lemuria day (11 May): add its lines at night. */
  lemuria?: boolean;
}

/** Candidate lines for a situation. */
export function barkLines(ctx: BarkContext): readonly string[] {
  switch (ctx.kind) {
    case 'greet':
      return ctx.own?.length ? ctx.own : (GREET[ctx.table] ?? GREET.citizen);
    case 'ambient': {
      if (ctx.own?.length) return ctx.own;
      const lines = [...(AMBIENT[ctx.table] ?? AMBIENT.citizen), ...(CLASS[ctx.table] ?? [])];
      if (ctx.table === 'vestal') return lines;
      const night = ctx.phase === 'night' || ctx.phase === 'predawn';
      if (ctx.district && DISTRICT[ctx.district] && !night) lines.push(...DISTRICT[ctx.district]);
      if (ctx.phase && PHASE[ctx.phase]) lines.push(...PHASE[ctx.phase]!);
      if (night) lines.push(...NIGHT);
      if (night && ctx.lemuria) lines.push(...LEMURIA, ...LEMURIA);
      return lines;
    }
    case 'shoved':
      return ctx.table === 'slave' ? SHOVED_SLAVE : SHOVED;
    case 'dazed':
      return DAZED;
    case 'dropped':
      return DROPPED;
    case 'weapon':
      return WEAPON;
    case 'thunder':
      return THUNDER;
    case 'flee':
      return FLEE;
    case 'grazed':
      return GRAZED;
    case 'gawk':
      return GAWK;
    case 'cheer':
      return CHEER;
    case 'jeer':
      return JEER;
    case 'floored':
      return FLOORED;
    case 'throws':
      return THROWS;
    case 'guard':
      return GUARD;
    case 'brushoff':
      return BRUSHOFF[ctx.table] ?? BRUSHOFF.citizen;
    case 'vendor':
      return VENDOR;
    case 'crime':
      return CRIME;
    case 'sordidus':
      return SORDIDUS;
    case 'lautus':
      return LAUTUS;
  }
}

export interface BarkSink {
  (text: string, speaker: string): void;
}

/** Rations subtitles. Times are in seconds of `now` (advance with `tick`). */
export class BarkDirector {
  /** Minimum gap between any two barks (docs/CONTENT.md §8.1: one every 8 s near the player). */
  gap = 8;
  /** Minimum gap between two barks of the same speaker. */
  perSpeaker = 28;
  /** Lines remembered to avoid repeats. */
  memory = 14;
  now = 0;
  private last = -1e9;
  private bySpeaker = new Map<string, number>();
  private recent: string[] = [];
  /** Total barks spoken (stats/tests). */
  count = 0;

  constructor(public sink: BarkSink) {}

  tick(dt: number) {
    this.now += dt;
  }

  /** Could this speaker bark now? `urgent` skips the global gap (screams, guards). */
  canSpeak(id: string, urgent = false): boolean {
    if (!urgent && this.now - this.last < this.gap) return false;
    if (urgent && this.now - this.last < 0.8) return false;
    const t = this.bySpeaker.get(id);
    return t === undefined || this.now - t >= (urgent ? 6 : this.perSpeaker);
  }

  /** Pick a line not heard recently (falls back to any line). */
  pick(rng: Rng, ctx: BarkContext): string | null {
    const lines = barkLines(ctx);
    if (!lines.length) return null;
    const fresh = lines.filter((l) => !this.recent.includes(l));
    return rng.pick(fresh.length ? fresh : lines);
  }

  /** Speak a line now (no checks). */
  say(id: string, speaker: string, text: string) {
    this.last = this.now;
    this.bySpeaker.set(id, this.now);
    this.recent.push(text);
    if (this.recent.length > this.memory) this.recent.shift();
    this.count++;
    this.sink(text, speaker);
    if (this.bySpeaker.size > 400) {
      for (const [k, t] of this.bySpeaker) if (this.now - t > this.perSpeaker) this.bySpeaker.delete(k);
    }
  }

  /** Check, pick and speak. Returns the line or null. */
  bark(rng: Rng, id: string, speaker: string, ctx: BarkContext, urgent = false): string | null {
    if (!this.canSpeak(id, urgent)) return null;
    const line = this.pick(rng, ctx);
    if (!line) return null;
    this.say(id, speaker, line);
    return line;
  }
}
