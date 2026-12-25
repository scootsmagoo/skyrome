# Skyrome: the story (Act I as played)

This is the story as the player meets it. `docs/GDD.md` §10 is the design of the whole main quest, and `docs/CONTENT.md` §3 has the quest specs. Where this file and those two disagree, this file wins: it was written after a playtest found the opening murky ("why was I attacked? why am I fighting gladiators?").

## The rules this story keeps
1. **Every scene has somebody who wants something.** The player can always tell what to do next from the marker, the tracker and the journal, so the characters don't have to say it. How people talk, and what is banned: `docs/design/story-edit-2026-12.md`, section 5. (The old rule, "each character says it in plain words", is what made everyone explain the plot. Chapters 1 to 4, Chreste and Capito follow the new one.)
2. **Nothing happens at random in the opening.** The first fight is set up beforehand: Festus mentions two riders and won't say why he wants company. The killer is seen, and he runs with something. Street muggers stay off the streets until Act I's opening night is over.
3. **One thread at a time.** The main quest never needs a side quest to go on. Side quests show up as offers and never take over the tracker.
4. **The next step is always on screen.**
   - The objective tracker and the gold marker point at the next step, and the marker rides on the person if it's a person.
   - A banner announces each new objective.
   - The journal tells the story in the first person, past tense.
5. **History holds** (AD 113, 11 May, the eve of the Column's dedication). Fictional people do fictional things in real places. Real people are seen but don't speak.

## Background (what is true before the game starts)
- **The war:** Trajan is about to go to war with Parthia. Couriers ride between Rome and the army gathering in Syria.
- **The couriers:** the *frumentarii*, soldiers seconded as imperial couriers and, quietly, as the emperor's informers. Their camp is the Castra Peregrina on the Caelian.
- **The plot:** someone in Rome is taking Parthian silver to make trouble at the dedication of Trajan's Column on 12 May.
- **Festus and his twin:**
  - A courier, **Gaius Marius Festus**, picked up a warning in Antioch. He is carrying it home in his own cipher, because he has learned that his camp leaks.
  - Only his twin brother, **Gemellus**, a copyist, knows the cipher (a game the boys played to hide their notes from their father).
  - Gemellus vanished in April after a client frightened him. He is hiding in the back room of Tryphon's bookshop.

## Chapter 1: The Dripping Gate (`mq-01-madida-capena`)
*Porta Capena, 11 May, 04:30.*

*How to reach it:* the plain game link now starts in the Forum at 10:00 with the opening skipped; this chapter plays from `?story=1` (or a new game from the title menu, `?menu=1`).

1. **The cart.** The player has come up the Appian Way overnight on a wine cart and stands beside it, outside the gate. The other passenger, Festus, starts talking by himself. He says his horse went lame (it didn't: he left it in a field so as not to look like a courier). The two of them have the same bag, and while the player slept he changed them over, so that a thief would take the wrong one; asked about it, he won't let the player look. The player's own bag holds a sock with nine denarii in it and a **shopping list** from Rufa, who keeps the inn at Aricia: *"Nails, forty, long ones. Blue thread. Something for my husband's foot. Ask what happened to the pig. Do not trust the man with the fish. The money is in the sock."* If asked, he admits to a letter for his centurion, to two riders behind them at Bovillae, and to a family in the Velabrum. He offers a denarius for company as far as his street, pays it first (the player can haggle for a second, which he then owes), and mentions a room over his father's shop.

   **Objective:** Walk through the Capena Gate with Festus. He walks beside the player.
2. **The ambush.** Three men are already waiting under the arch. One in a hood stabs Festus and runs off up the Circus valley with the player's bag. The player can try to hide under the cart, where Dromo already is. The other two turn on the player ("He said look in the belt!"). The tutorial hints for fighting play here.
   **Objective:** Fight off the attackers.
3. **Festus dying.** If the player is within a few steps of him the view turns to him and he speaks; from further off the marker leads back to him.
   - The tablet is in his belt. It goes to Gratus, his centurion, in the strongrooms under the Temple of Castor, and not to the camp: only the camp knew his road.
   - The player can ask who they were (a hood, a bent knife). Unless told not to talk, he owns up about the bags and the horse.
   - He asks them to go and see his mother and say it was quick. The player can promise, refuse, or try to fetch help.
   - The player can leave a coin for the ferryman: his own denarius, an as, or nothing. His father asks about it in Chapter 3.

   **Objectives:** Go to Festus. Optional: ask the carter Dromo what he saw. He is a slave, a slave's evidence is taken under torture, and he denies it until he is paid or promised silence (the hooded man ran on his toes, like a fighter, toward the Circus).
4. **Chapter complete.** Chapter 2 begins at once.

## Chapter 2: The Sealed Tablet (`mq-02-tabella`)
*The Forum, the Ludus Magnus and the Vicus Tuscus. 11 May, from dawn to dusk.*

*The old and new words side by side: `docs/design/story-chapter2-2026-12.md`.*

1. **The road.** The bag on the player's shoulder is Festus's: a shirt, an unsent letter home and a jar of Falernian for his mother. The marker leads up the Circus valley, through the Velabrum and the Vicus Tuscus, to the Temple of Castor in the Forum. *Optional:* search Festus's body (his purse and a dagger).
2. **The keeper.** The temple is shut for the Lemuria, but the strongrooms in its podium are not. Their keeper, **Chrysippus**, may not say who has a box there, though Gratus is standing behind him. Festus's seal gets the player through. So does a good word, a failed one, a "bribe" (he takes it as six months' rent), or renting a box and putting in a cheese, or nothing (flag `locker`).
3. **Gratus** (centurion of the frumentarii) thinks nobody knows he is there; Philetus, who keeps the temple, says good morning to him. He asks about the tablet first and Festus last: he told Festus to come in at night.
   - Only the camp knew the road Festus would be on.
   - He won't take the tablet by daylight. The player is to bring it after sunset.
   - A stroke like that is a gladiator's. Glaucus, at the Ludus Magnus, will know whose.
   - Told about the shopping list, he writes it down.
4. **Glaucus** minds less about the murder than about the killer's elbow. In drill hours he has Pullus show it on the player: a practice bout with a lent wooden sword, which nobody has to win. The elbow gives him the name: Dizas, **the Mouse**, put out of the school for stealing a cloak from the sick-room with a man under it. He's in the burned shop off the Vicus Tuscus.

   Glaucus also offers the player a place on his sand as a paid guest. That is the side quest *The Oath* (`lud-01-sacramentum`): optional, and it does not take over the tracker.
5. **The Mouse** has the player's bag, two men in the cellar who want their wages, and no list: he has sold it. A player who stands still in the burned shop hears the three of them argue about what the list means (forty nails are forty men; the husband's foot is "at the foot of something"). Then the player can:
   - pay for the bag (offered less, he asks for more; offered thirty, he adds the stolen cloak);
   - tell him it was the wrong bag, if they listened;
   - tell him what Glaucus says about his elbow;
   - frighten him, or fight him and his two men (he yields at the end);
   - pick the lock of his box without a word.

   Alive and asked, he says who bought the list: a man with rings on who smelled of pepper, who **went white and asked who else knew about the pig**. And he says that Festus could have let go of the bag, and wouldn't.

   In the box are the bag, a tablet with the address scraped off, and a **Parthian silver drachm**.
6. **Dusk.** At the strongrooms by lamplight Gratus breaks the seal. The message is in a code that only Festus's twin, Gemellus, can read, and Gemellus has been missing since the Ides of April.
   - He keeps the coin, and the player's bag as evidence, and gives a receipt for one bag and one sock.
   - Told about the pig, he writes that down too. (It is on Pudens's board in Chapter 5.)
   - Nobody has told the family yet. He gives the player 25 denarii for them ("Say it's from the camp") and his token, which admits them to the Castra Peregrina later.

## Chapter 3: Beans for the Dead (`mq-03-lemuria`)
*The Velabrum, the night of 11 May.*

1. **The Marii's house.** By day on the 11th **Helpis**, Festus's mother, will not hear the news and says to come back later. That night she still puts it off, and then asks whether he had eaten and whether it was quick.
   - The player can give her the unsent letter (she can't read, so they read it to her), the jar of wine, and the 25 denarii from Gratus.
   - On Gemellus: gone since the Ides of April. On the cipher: the boys' game, letters shifted along so that she couldn't read their notes.
   - She won't talk about where he might be until the beans are done at midnight.
   - **Fuscus**, his father, a veteran who makes lamps, asks about Festus's boots, the coin in his mouth and his pay. He pays the denarius Festus still owed, if the player haggled, and hears that he wouldn't let go of the bag. What he does depends on Chapter 1 and on whether the player searched the body; the player can lie.
2. **The rite** (Ovid, *Fasti* 5.429–44). At midnight Fuscus, barefoot, washes his hands and throws black beans behind him without looking round: "With these beans I buy back me and mine." Helpis gives the player the bronze pot to bang. The street complains. At the third bang (or if Helpis has to do it herself) a man in a brown cloak is at the end of the street, and runs.
3. **Clues** (two of three are enough):
   - the beans gone from the step;
   - two named pegs by the door, and nothing on Festus's;
   - ink on the doorpost at shoulder height.

   Helpis knows it was Gemellus and says so; Fuscus believes it was Festus, and the player can tell him or not. She sends the player to Tryphon's, by the statue of Vertumnus.
4. **Gemellus** is in Tryphon's back room with a page to finish. He gives the key away at once: it was a game, "you move every letter four along". Then he writes the message out, **without having been shown it**: Festus had sent him the same one two days before, and asked him to come to the gate. He told nobody. He set out, and turned back because of a man behind him, who was a baker. The player can catch him in it, or be told at the door.
   - In April he was given a letter to copy "from Caesar, only it wasn't", with the wrong name in it. Asked whether he copied it, he doesn't answer (Chapter 6 does).
   - What the player says about his mother decides whether he comes home, and so whether he carries his brother in Chapter 4 (`gemellus-home`).
5. **The message**, decoded:
   - IN DEDICATIONE ARCVS IN LOCO ALTO: "At the dedication, a bow on the high place."
   - EX ORIENTE PECVNIA PER HORREA PIPERATARIA: "Money from the East, through the Pepper Warehouses."
   - MONE GRATVM: "Warn Gratus."

   The player warns Gratus at the strongrooms.
6. **End of chapter 3.** Gratus reads "Warn Gratus" as an address, and misses that it is about him. They work out the high place together: Caesar will stand at the foot of the Column, and it is a hundred feet high. He has been buying pepper for a month to ask questions in the Pepper Warehouses. Chapter 4 begins at once.

## Chapter 4: One Hundred Feet (`mq-04-columna`)
*Forum of Trajan, 12 May AD 113, from first light.*

1. **Dawn.** The Forum is fuller than it was, and Trajan's daily walk is held. The Column's bronze door is sealed with lead.
   - **Objective:** **Be in the Forum of Trajan at first light.** Before 05:30 the journal says to wait (T) until then.
2. **Gratus's briefing.** Similis, who has the guard, has sent Gratus's men home, and thinks he hasn't slept. Gratus got the player in by saying that he had somebody to see to the door.
   - **Objective:** **Speak to Gratus in the Column court.** He walks the player to the door and stands them in front of it: nobody goes in, and nobody comes out.
   - **Optional:** ask Apollodorus, the builder, about the door. He says the scaffold gang, Dacian captives, was in the stair before dawn taking down the last hoist ropes, and that his foreman sealed the door behind them. He assumes they all came out.
3. **The ceremony.**
   - **Objective:** **Take your post at the Column's door.** The ceremony starts when the player is at the door between 06:00 and 18:00. Earlier, Gratus says Caesar comes "at the second hour", and the journal says to wait.
   - Caesar's party comes out onto the back steps of the Basilica Ulpia. The herald reads the dedication, which goes on, and Plotina asks whether there is much more of it. Trajan pours the wine at the altar.
   - **Optional:** look at the seal on the door. The lead has been cut and pressed back together to look whole. While they are reading, Gratus only shakes his head. At 42 s, when the reading is over, he starts over, and the arrow follows four seconds later. If the player never looks, something scrapes inside the Column at 47 s, Gratus asks if they heard it, and the arrow comes when he is half-way there. Nobody is funny from that noise until the player is down again.
4. **The arrow.**
   - A figure stands up on the Column's platform: Bitus, small and high, with a bow. The arrow strikes Gratus in the shoulder and he falls.
   - The court panics. A woman screams, the praetorians hurry Caesar back into the basilica, and the crowd scatters. Crito, Caesar's physician, kneels by Gratus.
   - Gratus, from the ground: "On top. He's on the top. …Go on. I want him able to talk."
   - The Column's door opens.
5. **The stair.**
   - **Objective:** **Climb the Column: stop the archer.** The player goes in through the door into a vestibule and a small chamber under the court, then up 185 steps of spiral stair lit by slit windows.
   - Two Dacian knife-men were left to hold the stair, one on each of the first two landings. They wait and fight when the player reaches them.
   - **Optional:** the empty chamber under the court. It is a square room cut into the pedestal, with a marble shelf and nothing on it. The workmen call it the tomb. Nobody says whose.
   - At the top a small bronze hatch opens onto the platform.
6. **The archer.** The platform is a marble slab round the drum that carries Caesar's gilded statue, about a hundred feet over the Forum.
   - Bitus starts on the far side of the drum, shoots up to six arrows (a shield blocks them), then fights with a sica. He yields at a quarter of his health.
   - **Objective:** **Stop the archer.**
   - Bitus has carried stone for the Column for six years, and his own house is carved on it. Mucapor, at the Dacian school, gave him the bow; the silver came from a man with rings who smells of pepper. He was not sent for Caesar ("Caesar is later. They said.") but for "the grey one, who goes round and asks about pepper".
   - When he yields, the player chooses. **Spare** (or rob or arrest) and Bitus talks, then Pudens's men come up the stair and take him down. **Kill** and the body is searched: **optional objective "Search the archer"**.
   - Either way the bone token scratched with MVCAPOR goes to the player: Bitus gives it up when asked who paid, or it is on his body.
7. **Aftermath.**
   - **Objective:** **Go down to Gratus.** Crito has been told to write that he was taken ill in the sun. The arrow in his hand is nothing, and the player had better have it. Gratus, told that he was the target, says he only ever talked about pepper at the camp.
   - **Objective:** **Speak to Pudens**, who keeps the couriers, and is eating figs. He asks the player what they saw, and waits until it is a hawk; which way it was going is the player's to say (`hawk-saw`), and the city repeats it. He gives them twenty denarii and doesn't say what for, and a ring that gets them in to most places. Asked whether he knew what road Festus was on, he looks in the bag of figs.
8. **The funeral** (stage `funeral`; the Capena Gate, from 17:00 on 12 May).
   - **By the gate.** Fuscus measures the player with his stick: they are the back corner, on the left, and it is to go level. He cut the stone himself. It says FESTV. **Mardonius**, a man from the camp, has another corner, and is good company.
   - **Under the arch.** Dromo's cart is coming in, and oxen don't go back. The ox eats the wreath. The player remembers what Festus said here: keep left under the arch, it leaks. It was his father who told him.
   - **By the road.** Dromo has told everybody there were nine men. Mardonius says, "Three, I heard. But they were big", and everybody laughs. (Only the killers' side knows it was three. Nobody points it out before Chapter 7: `mardonius-three`.) The flute-player has heard about the hawk.
   - Helpis gives the player an egg, and Festus's bed (`bed-festus`). Gemellus is there to argue about the letters, or he stands by the next tomb and she leaves him an egg on the wall.
   - **Rewards:** 80 denarii and skill XP in blades and athletics.
9. **Done**, when the player walks away from the grave. Banner: "Act I continues" / **The Board**. The calendar runs on to 13 May at the next midnight.

## Chapter 5: The Board (`mq-05-tabula`)
*The lamp shop's stairs and the Castra Peregrina on the Caelian. The night of 12 May, and the morning after.*

*The old and new words side by side, for Chapters 5 to 7: `docs/design/story-chapters5-7-2026-12.md`.*

**In one sentence:** somebody comes to kill you in the bed you were promised, and the great conspiracy turns out to be about your shopping.

1. **The summons.** Pudens said it in front of the whole Forum: the couriers' camp, tomorrow, first light. Until then there is Festus's bed, over the lamp shop. *(The camp sees visitors from first light on 13 May until dark. T waits.)*
2. **The foot of the stairs** *(optional; it begins when you go to bed)*. **Capito** sits there and charges an as to go up. Somebody has given him one to say which bed is yours, and is coming back when the lights are out.
   - If the Mouse lives he left a warning on the step, and Fuscus took it to the wrong house (flag `mq05-florus-note`).
   - Fuscus gives six lamps "to light the stairs". Capito can be told to say nothing, to shout, or to sit somewhere else (flag `mq05-capito`).
3. **The stairs** (`content/stairNight.ts`). The player stands leaking lamps on a step, tips beans on the landing and hangs the bronze pot in the doorway, any or all, then puts out the light and waits. The first man up is not the killer: he is from Brundisium, and Festus said there was room. He falls into whatever was set. The player has a moment to put it back, and to put him somewhere: in the bed, under it, or down again (flag `mq05-lodger`). Then the man with the knife comes up. What he meets has been set, or spent, by then.
   - Afterwards Helpis, Fuscus and perhaps Florus the cooper are on the landing (`mq05-after`). Straight: it was Festus's bed.
   - Flag `mq05-night` is 'stairs'. A player who never goes to bed meets the same man on the Caelian by day, as before: the water-carrier's warning, the fight, the poisoned knife.
4. **The tablet in his belt:** THE NEW ONE. AT THE LAMPS, OR BEFORE THE CAMP. The couriers' own red wax.
5. **The gate.** Gratus's token, Pudens's ring, or talk. **Quintus Aebutius** saw the hawk from here, which cannot be done. The player's bag is in the store, under Unclaimed, Wet.
6. **Mardonius** walks the player across the yard. They carried Festus together the evening before. He would like to know what the archer said; telling him has a price in Chapters 6 and 7 (flag `mq05-told-mardonius`). The word "pig" stops him.
7. *(Optional)* **Gratus** in the sick-room, being treated for sunstroke. **Bitus** in the cell, if he was spared: he thinks everybody has come to take him back up the stair. The straight scene of the chapter; it also gives Mucapor (flag `mq05-bitus-mucapor`).
8. **Pudens** offers a hundred denarii and says that if it goes badly they have not met. Asked if he knew there would be men waiting for Festus, he puts a fig back.
9. **The board.** Twelve small tablets tied with red thread, all of it to the one in the middle: Rufa's shopping list. Four men have been at it for two days. The player can own it, explain the pig, or say nothing (flag `pudens-list`: 'mine', 'pig', 'quiet'); each has a consequence in Chapter 6. Somebody in the camp copied it out and left it on his table.
10. **Done.** 100 denarii, Rhetoric; banner **Act II: The Board**; the journal's Board page. `mq-06` and `mq-07` can be done in either order; until one starts, and again between them, the tracker says to ask Pudens (`mq-tabula-next`, a `quiet` quest).

## Chapter 6: The Purse (`mq-06-sacculus`)
*The Vicus Tuscus, the Sacred Way, the Basilica Aemilia and the lamp shop. From 13 May, at the player's own pace.*

**In one sentence:** you go to find out who is paying for a murder, and get a job.

1. **Pudens** has half a name, "…NARIVS AVIT…", at Agrippa's warehouse. (Primigenius, its keeper, can also start it.)
2. **Primigenius** takes the player for the porter he asked for. He asked for two.
   - **A morning's work** (`content/porterDay.ts`): five sacks to Avitus's bay, one at a time. Three weigh too much. Carried upright they slide off and ring on the stones; carried bent, they don't. Three drops and Avitus, next door, has heard (flag `mq06-heard`). A sack can be cut open: knives, under a hand of wheat. At the end he counts out the pay, less an as for the sack, and offers the job for good, with a room.
   - **The other one** *(optional, `content/otherOne.ts`)*: when the sacks are in he comes out with one on his back. **Vitalis** has been carrying Avitus's silver to Hermogenes all month and sitting down on the way. Follow him unseen, past three sits; or be seen, and he takes you for the other one and gives you the sack; or send him on and walk behind. Any of them proves Hermogenes. Primigenius has had a lamp out for him since March (flag `mq06-other`: 'followed', 'carried').
   - Or: show him what you have on Avitus's friends, or go at night past **Dasius** the porter, who is watching the sky for the hawk.
3. **Euhodus** cannot stop selling. Show him his arrow, or order three hundred; he sells the proof at a discount. Or his boy **Felix** brings the page out, and is blamed for it. Or tear it out yourself: the order-book is on a stool behind him, and if he sees you he sells it to you (flag `mq06-felix`; it can be put right for twelve denarii).
4. **Hermogenes** changes Avitus's silver. Show him the drachm; or ask his clerk **Lycus**, who has put the names in very small. He wears a dolphin: he is "the man with the fish", because Rufa charged him for two. Telling Pudens lets the fishmongers go (flag `mq06-fish`).
5. *(Optional)* **The count.** Callistus counts heads at the lamp shop for the rent. The player can be a customer, a lampstand, or the third (flag `mq06-heads`). He mentions that the rent was paid in one go, by Gemellus: forty denarii.
6. **Avitus** in his counting-room. He takes a porter for furniture and does his sums aloud. He offers two hundred, two fifty, three hundred; or eleven, if Hermogenes sent you. Then his two knives. Beaten, he haggles over the charge (flag `mq06-charge`). Arrest, let go, or kill (flag `mq06-avitus-fate`).
7. **His accounts** *(optional)*. Two thousand to a chancery scribe, **Chrysogonus**, for the fine hand. And in the margin: "To the copyist at Tryphon's, for the one page: 40 denarii." That is Gemellus, and it is the rent. Leave the line or tear it off.
8. **Pudens** reads it. Give him the name, or don't (flag `mq06-copyist`: 'given', 'kept'). Chreste has sent him a bill for his two men in the Silver Pig, if he was told about the pig.
9. **Done.** 150 denarii, Mercatura; banner **The Purse**. Euhodus and Hermogenes are left where they are, and watched.

## Chapter 7: The Eastern Gold (`mq-07-aurum`)
*The Pepper Warehouses, the Clivus Victoriae, the lamp shop, the cave under the Subura. From 13 May, at the player's own pace.*

**In one sentence:** the kindest man in the story sold Festus, and he comes to supper first.

1. **Pudens** sends the player to buy pepper. Gratus did, and a week later he had his sunstroke.
2. **Malchus** gives everybody something. There is one sack nobody is to sit on. While you sit on the other, his clerk calls across: what is he to put the Lion's five hundred under? Presents.
   - *His face:* find out which sack (what pepper costs everywhere else; the drachm; or Rufa's list, which terrifies him), then put an arm in it, three times. Or his ledger, from the strongbox.
3. **Asclepiodotus** has cast a horoscope for the pig, and has nobody to show it to. Pay him fifty, name Malchus, or ask to see the pig: he goes for the big book and leaves you with his table. Caesar's nativity is under the pig. Or **Zenon** gives up a star table.
   - *His face:* **Gemellus** reads it: "October. The courier will say which gate."
   - **The forty** *(optional)*. Gemellus says what he did, straight and at length (flag `mq07-forty`).
4. **The Lion** is a grade in a soldiers' cave. **Cassius Ursus**, its Father, has never told a lie. Persuade him, or help him fill twenty-two lamps.
   - Or the letter, from Mardonius's locked box at the couriers' barracks.
   - Or **the sixth lamp**, if the night was spent on the stairs: it is under his bed, in a ring of oil. The slip in the player's bag (three times out, three times Mardonius) points there. To use it, somebody has to tell Fuscus that his lamps leak, or not (flag `mq07-fuscus`: 'told', 'spared').
5. **Supper** *(optional; the lamp shop, from the eleventh hour, before he is proven)*. Mardonius has the stool by the kiln and makes Helpis laugh for the first time. Festus lent everybody something; he has to think what his was. Tell him that it is pepper, and there are knives on the stair later.
6. **The supper in the cave** (`content/caveRite.ts`). Nobody has told the player the rite. Do what the others do: down, up, round, back, cover an eye, keep still. The new man, **Modestus**, copies the player, right or wrong. Mardonius shows you which eye. Three mistakes, and it is he who says that you are with him (flag `mq07-rite`: 'clean', 'near', 'vouched').
7. **Mardonius** breaks his bread and offers half. He can be asked about whatever the player has found. Then, straight: a man bought him a dinner and asked what time. They said a robbery. And Pudens told two men what road Festus was on, him and Aebutius, to see if there would be anybody at the gate. He has a knife out; he yields. Arrest, leave him to the Father, or kill (flag `mq07-mardonius-fate`). If he was told what the archer said, two hired knives are on the stair first.
8. **Pudens** says that he was very fond of Festus. Take a fig, or don't (flag `mq07-figs`).
9. *(Optional)* **Helpis** has done extra. Tell her, or don't (flag `mq07-told-house`: 'told', 'lied').
10. **Done.** 150 denarii, Rhetoric, Locks & Seals; banner **The Eastern Gold**.

**History notes.**
- **Mithras in Trajan's Rome.** The cult was young in Rome but present among soldiers and the imperial household; a Trajanic dedication to Mithras by Alcimus, a slave of the praetorian prefect Ti. Claudius Livianus, survives (CIL VI 718). Statius already describes the god "under the rocks of the Persian cave" (*Thebaid* 1.719–20, c. AD 92). The grades of initiation (Raven, Lion, Father…) are attested later; the chapter uses only "Lion" and "Father", lightly.
- **Palmyrenes in Rome.** Palmyrene merchants dedicated a shrine in Trastevere by AD 102. Pepper was stored in Domitian's Horrea Piperataria on the Sacred Way.
- **Astrologers and treason.** Casting the emperor's horoscope was *maiestas*; astrologers were expelled from Rome again and again.

## What comes next (designed, not built)
- **Act II, The Board:** the other groups of plotters, in any order (`mq-08` and `mq-09`): the Dacian Blades and the Toga. Each has at least two ways in (`GDD.md` §10.2). The three dated set pieces follow (`mq-10` to `mq-12`).

## Side threads in reach of Act I
- ***The Oath*** (Ludus Magnus): sign on as a guest and fight three practice bouts, the last against Nereus. It's offered by Glaucus, and it's optional.
- ***Brawl at the Fountain***, ***Black Beans***, ***The Leaning Insula*** and ***What Venus Hides***: misc quests found by walking about.
- **Daily life** (no quests): the games in the Colosseum, the trades, the Ludus drills.
