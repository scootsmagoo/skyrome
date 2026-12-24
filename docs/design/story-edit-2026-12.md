# Story edit, December 2026

The first stage of the rewrite: what is wrong, what to change, and how people should talk. A sample is already in the
game: Chapter 1, the family scene of Chapter 3, one shopkeeper and one beggar. `story-sample-2026-12.md` shows it next
to the old text. Nothing else has been rewritten yet.

## 1. What is wrong with the writing

I read all of Act I and the built part of Act II (Chapters 1 to 7), the shopkeepers, the street people, the crowd's
answers and the street shouts. The faults are the same everywhere.

**1. Every speech ends on a clever line.** Take the last sentence off most lines and nothing is lost.
- Festus: "Rome takes both and says thank you."
- Chrysippus: "The temple shuts for the Lemuria. The money doesn't. Money never sleeps."
- Pudens: "Take your time. Rome isn't going anywhere, and neither are they."
- Gaudens, a slave who sweeps the street: "The Prefect of the City says the street is clean when it is clean. The street says otherwise."

**2. So everybody is the same person.** The sweeper, the spymaster, the grain dealer and the barmaid have one wit
between them. Some lines are really shared: the armourer and the cattle dealer both sell at "prices from heaven", and two
different bars pour a wine "four if you want to remember Campania".

**3. Two halves that balance.** "I don't hold a knife. I hold a warehouse." "I sold a road. I didn't hold the knife."
"I see nothing. I see everything." The first two belong to two different villains.

**4. Threes.** "Bankers' cash. Widows' wills. Men's secrets." "Twins, both divine, both horsemen, both patient."

**5. Brackets do the acting.** About a quarter of the dialogue lines (236 of 972 that I could count) open with a
bracket: "(He glances back down the dark road, and not for the first time.)", "(He laughs a little too loudly.)". If
the line underneath worked, the bracket would not be needed.

**6. People arrive with a label.** "Tiberius Claudius Euhodus, arms and armour, new and renewed." "Vibia Chreste,
keeper of the Silver Pig." The game already prints a name and a trade above the line.

**7. They explain the plot and their feelings, in order, in whole sentences.** Festus tells a stranger on a cart his
rank, his route, his cargo and who is following him. Mardonius, caught, gives a tidy speech on why men turn traitor.
Our own rule asked for this: `STORY.md` said each character must say who wants what, why, and what to do next "in plain
words". The marker, the tracker and the journal already do that job.

**8. The player interviews people.** "Who's waiting for you in Rome?" "Who are you, exactly?" "What was the arrow
about?" Nobody dodges, mishears, asks something back, or wants the player to go away.

**9. Strangers praise the player.** "Because you stayed. Anyone else in this city would have run." Gratus says the same
thing again in Chapter 2.

**10. Every speech gets heard twice.** The lines people call out in the street are copied from their conversations, and
the conversation says its first line again after each answer. About a hundred sentences are in the game twice this way.

What already works, and stays: the promise to the mother, the beans that nobody can account for, the unsent letter,
the denarius, and Fuscus's note to himself about which jar of beans to use ("NOT Helpis' cooking beans").

## 2. What is wrong with the story

- **The player has no reason to be in it.** They are handed a tablet and go on carrying it. The four origins each have
  a reason to be in Rome, and the main story never mentions them.
- **The danger is to an emperor nobody has met,** and history says he survives. The family in the Velabrum, the only
  people worth worrying about, leave the story after Chapter 3.
- **Choices are remarked on, not paid for.** Spare or kill the Mouse, the archer or Mardonius, and somebody has a
  different line about it. Whether to tell Helpis that Gemellus is alive is never mentioned again.
- **Gemellus gets away with a lot.** He already had a copy of the warning, and had read it. He told nobody, and his
  brother died. No one in the story notices.
- **Pudens is a kindly man with figs.** He knew the road, he knew the camp leaked, and he sent no one to the gate.
- **Smaller holes.** An imperial courier with post horses arrives on a wine cart. Two riders are set up and three men
  on foot turn up. The player walks past the mother's street at dawn and she hears nothing until midnight. Gratus gives
  25 denarii for the family and there is no way to hand it over. Gratus says "you promised him" even if you did not. A
  passing water-carrier warns you about an assassin. (The sample fixes all of these except the last.)

## 3. The recommended version: the lamp shop

**The player wants somewhere to sleep.** Festus offers it on the first page: there's room over his father's shop. He is
using the player as cover and does not say so. By that night there is room because both sons are gone. The story is
about who ends up living over that shop, and what the player keeps from the people downstairs.

**The question that pulls it along is who sold Festus,** not whether Caesar lives. The plot against Caesar stays as
built. We meet each part of it through what it did to this house.

**What the player finds out, in order:**
1. Festus lied to them about the horse, and was sorry. *(Ch. 1)*
2. Gemellus knew his brother was in danger, and stayed hidden. *(Ch. 3)*
3. The man from the camp who carried the bier, and whom Helpis fed, sold the road. *(Ch. 5, proved in Ch. 7)*
4. Gemellus did not only see the forged letter. He copied it, and his mother paid the rent with the money. *(Ch. 6)*
5. Pudens told two men which road Festus would take, to see which of them would sell it. *(Ch. 7)*

**What it costs.** From Chapter 6 on, the evidence that brings down the plot also has Gemellus's name in it, and the
penalty for forging Caesar's hand can be death. Every ending has to deal with that.

*Code* below means: **none** = words only; **small** = a flag, a condition and a test; **medium** = a new scene made
from systems we have. Nothing here needs a new system. All chapters, places, people, quest ids and stages stay.

### Chapter 1, The Dripping Gate (done, in the sample)
Festus wants company and will not say why. The player can see he is lying. He pays first. Dying, he can be told that the
horse was not lame. The player decides what to promise about his mother and whether to give him a coin for the ferryman.
Dromo, the carter, saw it all and is afraid to say so, because a slave's evidence is taken under torture. *Code: small.*

### Chapter 2, The Sealed Tablet
- Gratus was fond of Festus and is bad at showing it: he asks about the tablet first and about Festus last, and is
  ashamed of that. Cut the lecture on gladiators to one line. *None.*
- The Mouse was told it would be a robbery. He has Festus's jar of wine and has not dared to open it. (The jar is in his
  box already, from the sample.) *None.*
- Sparing the Mouse: he turns up at the lamp shop in Chapter 5 and says he is sorry, badly, for money. Killing him:
  nobody can say who hired him until Chapter 7. *Small.*
- By day, Helpis will not hear the news. *Done.*

### Chapter 3, Beans for the Dead (family scene done)
- Gemellus's scene turns on one question, "When did you read it?" He has had the copy for two days. The player decides
  whether his mother is told that, and not only whether he is alive. *Small.*
- If he agrees to go home, he does: from Chapter 4 he is at the shop. If not, he stays at Tryphon's, on his own. That
  finally pays off a choice the game already saves. *Small: a second place in his daily round.*

### Chapter 4, One Hundred Feet
- Bitus misses because hauling stone has ruined his hands. He is frightened of going back down the stair. Cut "Your
  stone says we lost." If spared, he asks for water. *None.*
- Pudens pays the player to say there was no arrow. They can take the money or not. Fuscus asks later why nobody has
  been charged with anything. *Small.*
- **New scene, the funeral.** Festus is carried out through the Capena Gate, past the place he died, to the tombs. Four
  men from the camp carry him. One is Mardonius, friendly and helpful, and he asks the player what the archer said. This
  replaces his question at the camp gate. Afterwards Helpis gives the player the key to the loft. *Medium: a walk along
  a route we have, and Chreste's rented bed used a second time.*

### Chapter 5, The Board
- Cut the water-carrier who warns the player by chance. The knife-man's tablet says THE LAMP SHOP: they know where the
  player sleeps. *Small.*
- Pudens's speech becomes a haggle. He asks who read the cipher. The player can name Gemellus, claim to have worked it
  out, or say he is dead. *Small, and it matters in Chapters 7 and 9.*
- The board does the explaining, so Pudens can stop. *None.*

### Chapter 6, The Purse
- In Avitus's papers, next to the payment "for the fine hand", is a smaller one: "to the copyist at Tryphon's, 40". The
  player gives Pudens the page, or tears it out. *Small.*
- Avitus is a frightened man with a bad debt, and he keeps offering lower sums. Cut his philosophy. *None.*
- At home, Fuscus asks where the money for the summer rent came from. *Small.*

### Chapter 7, The Eastern Gold
- Mardonius owed money at dice, got 500, and was told they would only rob Festus. He keeps saying so. He asks if Helpis
  knows. The three fates stay. *None.*
- If the player told Pudens about Gemellus, Mardonius knew it too, and there is a man waiting at Tryphon's when the
  player brings the cipher. *Small.*
- Pudens's report scene: he admits he told only two men the road. The player can tell Gratus, or Fuscus, or no one.
  *Small.*

### Chapters 8 and 9, and the end (not built)
- The Dacian Blades: Bitus's life is the price of Mucapor's name.
- The Toga: the forger can be convicted only if someone swears to the handwriting. That is Gemellus.
- The four endings stay. Each is also an answer about the house: Gemellus pardoned by Caesar's council; kept quiet by
  Plotina's people, who then own him; sent East as a copyist by the generals; or safe, because the player burned the
  proof and somebody else got away. The last scene is at the shop.

## 4. Two other ways to go

**A. The hired hand.** The family stays in Chapter 3 only. The player works for Pudens and learns what sort of man he
is. Drier and more political, and about a third less to write. It gives nobody to care about.

**B. Where you came from.** Each origin gets its own reason and its own scenes: the aunt's bar being squeezed, the lady
from Corduba, the centurion who got rich, the Dacian who hauled the stone. Best for a second play. It is about four
times the new scenes, and most players will see one of them.

**I recommend the lamp shop,** with one or two lines per origin in the big scenes, as the sample does.

## 5. Voice guide

### How people talk
1. Before writing a scene, write down what each person wants from it, and what they do not want to say. If you can't,
   cut the scene.
2. Most lines are plain. One joke in a scene is plenty, and it has to belong to the person who makes it.
3. Under 200 characters, nearly always. One question or one piece of news to a line.
4. Be exact about small things: sixteen asses, the wrong beans, new boots.
5. Let people answer a different question from the one they were asked.
6. The tracker, the marker and the journal say what to do next. People need not.
7. What the player sees happen goes in a narrator line of its own (`speaker: 'narrator'`, printed without a name), one
   or two sentences of what a person does. Never say what it means.
8. Coins, days and food carry the period. Oaths are rare, and in English: "by Hercules" from an angry man. No *Salve*,
   *Vale* or *Mehercle* in English speech. No modern slang, no "thee", no regional English grammar.
9. Street shouts are not quotations from the dialogue. They are what someone mutters while working.

### The main people

| Who | Wants, and avoids | How they talk | Would never say |
|---|---|---|---|
| **Festus** | Company. Won't admit he is frightened. | Runs on, changes the subject, "that's all", "I expect" | Anything about his duty |
| **Helpis** | To keep busy. Won't say a thing out loud if it makes it true. Can't read, and hides it. | Housework, food, money. Asks odd, exact questions. | "Grief", "ghost", a proverb |
| **Fuscus** | Things done properly. Never says his son's name. | Short. Lists kit. Corrects you about money. | "I'm sorry", or how he feels |
| **Gemellus** | To be left alone. Won't say what he copied. | Starts, stops, corrects his own words | A confident sentence |
| **Gratus** | A name to punish. Ashamed that he sent Festus. | Orders, then a question he should have asked first | Praise |
| **Pudens** | To owe nobody. Never answers "did you know?" | Polite, slow, asks for your view, leaves gaps | A maxim |
| **Mardonius** | To be liked, and to know what you know. | Warm, uses your name, offers food, "just curious" | Anything about politics |
| **Chrysippus** | No trouble at his desk. | Procedure. Repeats the rule. | A joke |
| **Glaucus** | The fee, and nobody hurt before the show. | Watches your feet while he talks. Trade words. | Fine words about honour |
| **The Mouse** | A way out of the cellar. | Boasts, then bargains | A last stand |
| **Bitus** | Not to go back down the stair. | Little Latin, simple words, long gaps | A speech |
| **Avitus** | A lower price. | Numbers, interrupts himself, "say two hundred" | Why he did it, in general |
| **Dromo** | To get the load in, and not to be a witness. | Denies first, then tells | "Friend" |
| **Chreste** | To be paid. Knows more than she likes. | Prices, who owes what, "sit there" | A welcome speech |
| **Capito** | One coin, and his spot. | Talks from the ground: feet, knees, the wall | War stories |
| **The player** | Whatever the choice says, in a few plain words | Never witty for them. Never tells them what they feel. | An essay question |

### Class and trade
- **Slaves** say who will be blamed. They don't volunteer, and they name the owner as "my master" or not at all.
- **Freedmen in trade** talk about what things cost them, and are touchy about being hurried.
- **Soldiers** ask where, how many, and who said so.
- **The rich** do not explain, because someone usually does it for them. They get your name wrong.
- **Shopkeepers** want you to buy or move. News is what it did to the takings.
- **Trades** show in what a person notices: a carter the ox, a fuller the stain on your sleeve, a baker the time.

### Banned habits, each with a rewrite

| Habit | Before | After |
|---|---|---|
| The clever last line | Gaudens: "A pot at dawn, a bone at noon, a corpse on the Kalends. The Prefect of the City says the street is clean when it is clean. The street says otherwise." | "It comes off the fourth floor, mostly. Watch that one, it's wet." |
| Two halves that balance | Avitus: "I don't hold a knife. I hold a warehouse." | "I never touched anybody. I rent out bays. Ask Primigenius, I rent out bays." |
| Threes | Chrysippus: "Bankers' cash. Widows' wills. Men's secrets they don't want at home." | "Boxes. I don't open them." |
| Brackets that act | Euhodus: "It's a very good spring for the contractors. (He laughs a little too loudly.) Don't write that down." | "It's been a good spring. You're not from the aediles, are you?" |
| Arriving with a label | "Salve, salve! Tiberius Claudius Euhodus, arms and armour, new and renewed." | "Don't touch that pile, it's not tied." |
| Explaining the plot | Pudens: "Money from the East, men with grudges, and someone at the top who wants something money can't buy." | "I've got four names I can't use and a fifth I can't say. What did the archer tell you?" |
| Naming the feeling | Gemellus: "I wanted to see her. I didn't dare come nearer than the end of the street." | "Was the door open? I couldn't see if the door was open." |
| Interview questions | Player: "Who are you, exactly?" | Player: "He asked for a centurion. Are you one?" |
| Telling everything at once | Primigenius on Avitus: name, contract, prices, bays and porters in one breath. | "He pays on the day. Three bays. What's it to you?" |
| Praising the player | Gratus: "Because you stayed with him when anyone else would have run." | "Nobody here knows you. That'll do." |
| One joke, many mouths | "Prices from heaven!" from the armourer, and again from the cattle dealer | One of them can have it. The other says a price. |
| The meaningful pause "…" | My own first draft had it in every second line. | Only when someone is cut off or can't go on. Otherwise a full stop. |

### Before handing a scene in
Cover the names. If two people could swap lines, rewrite one of them. Then read only the last sentence of every line,
and cut the ones that are there because they sound good. Then read the whole conversation three times, choosing
differently.

## 6. What the owner needs to decide
1. The lamp shop, or A or B.
2. Is it all right for Pudens to have caused Festus's death by testing his own men? It makes him much darker.
3. Is it all right to drop *Salve*, *Vale* and *Mehercle* from everyone's speech?
4. The tone of the sample is quiet and dry. More humour, less, or this?
