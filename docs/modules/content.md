# Content module: quests, people, dialogue, items, texts and the golden path

The words and the people of the first playable (v0.0 to v0.1): seven quests played stage by stage,
seventy-odd named Romans with schedules and something to say, their conversations, the things you can
read, pray at, search and trade for, and the dawn shift that makes the walk from the Porta Capena to the
Forum something other than empty ground. Everything follows `docs/CONTENT.md` (the content bible); where
it differs, this file says so.

- Code: `src/quests/content/` (quests), `src/dialogue/content/` (conversations), `src/npc/content/` (NpcDefs),
  `src/content/` (places, hours, route, barks, vignettes, texts, containers, shrines, lamps, the installer
  and the service layer), `src/rpg/data/items/content.ts`, `quest.ts` and `loot.ts` (the bible's items and loot)
- Tests: `tests/content.test.ts` (validity, the corridor, no spot inside a building), `tests/content-quests.test.ts`
  (a scripted playthrough of every quest), `tests/content-install.test.ts`, `tests/content-services.test.ts`,
  `tests/content-world.test.ts` (the content placed in the real built world: every prompt focusable, nothing inside or
  under a building, every schedule place at street level)
- Third-party assets or libraries: none (every text is original, the bible labels all of them invented [G])

## How to try it (for the owner)

1. `npm run dev`, open <http://127.0.0.1:5173/?scene=rome>, choose **New Game**.
2. You stand at the Porta Capena at 04:30 beside the night cart (its mule, Dromo, Festus, two lanterns). Two seconds
   after you get control the courier Festus starts talking (Tab leaves). Walk on down the street: a dozen steps ahead
   the knife-men come out of the dark, then the dying courier and the tablet. (Until the Porta Capena has its own
   builder the gate is a solid block and the flow puts you just inside it; the scene is laid out there, in front of you.
   With the builder its spots take over: the cart outside, the ambush under the arch.)
3. Walk up the valley. The street is no longer empty: a beggar who held the line at Tapae, a vigil with a lantern, a
   street sweeper, a charcoal seller, a lamp seller, a carter with a wheel off, the shrine attendant, a mime, a fig
   seller, the fans of the Greens and the Blues chalking the Circus wall, a schoolmaster with three boys, an augur on
   the slope, goat-milk and water sellers, then the Velabrum and the Vicus Tuscus. **E** talks to any of them.
4. Things to look at and do on the way, each one a thing you can see: **E** at a crossroads altar prays (+5 Pietas, the
   Lares favor); **E** at graffiti scratched on a wall, a painted notice, a marble plaque, a notice board or a stele
   reads it; **E** at a lifted slab, a crack stuffed with rags, a bundle, stacked amphorae, a basket on a crate, the
   offering box beside the altar or a coin in a basin searches it (66 of them; the owned ones are theft if somebody
   sees). Lanterns burn on wall brackets and posts (and the altars' fires) until dawn.
5. At the Silver Pig (Chreste), the arms dealer (Euhodus) and the Temple of Castor (Philetus) "Show me your wares"
   opens the trading panel. The teachers (Glaucus, Nereus, Asiaticus, Hermippus, Zethus, Philetus) give lessons.
6. The rest of the day: Castor's doors are shut for the Lemuria, the strongrooms are not; the Ludus Magnus
   (three practice bouts, Nereus); the brawl at the Meta Sudans on the way back; the tablet at dusk: "Tomorrow, the Column."

Dev switches: `?scene=rome&quick=1` (no menus), `&hour=5.5`, `&at=<landmark id>`; `game.content` (counts),
`game.quests.list()`, `game.dialogue.start('npc-…')`.

## File map

| What | Where |
|---|---|
| Quests (`defineQuest`) | `src/quests/content/` `mq-01-madida-capena`, `mq-02-tabella`, `lud-01-sacramentum`, `misc-meta-sudans-rixa`, `misc-lemuria-fabae`, `misc-insula-nutans`, `misc-venus-cloacina`; `places.ts` exports the places |
| `mapNotes.ts` | What the map’s card says about each landmark. The atlas’s `description` is a builder’s note (the generic builders read hints from it) and is not shown |
| Dialogue (`defineDialogue`) | `src/dialogue/content/` `main-quest`, `ludus`, `misc-quests`, `vendors`, `romans`, `street`, `citizens` (72 dialogues, 375 nodes, 25 Rhetoric checks) |
| NpcDefs | `src/npc/content/` `main-quest`, `ludus`, `misc-quests`, `vendors`, `romans`, `historical`, `law`, `corridor` (76 NPCs) |
| Places, hours, the golden path | `src/content/places.ts` (landmarks, bible spots, contract spots, street stations), `hours.ts` (Roman hours, `shift()`, `entryAt()`), `route.ts` (`onPath(d, side)`) |
| Conversation kit | `src/content/people.ts` (`person()`: greeting, topics, news, trade, one Rhetoric check) and `talk.ts` (quest conditions, rumors) |
| Scenes played with the body (Chapters 5 to 7) | `src/content/stairNight.ts` (setting the lamp shop's stairs in the dark; an 'insula-stair' cell behind a door of its own), `porterDay.ts` (five sacks, three of them too heavy), `otherOne.ts` (Avitus's silver on its way across the Forum: followed, or carried), `lampShop.ts` (scenes at the lamp shop's table: polled, they call the player in from the street), `caveRite.ts` (the rite in the Mithras cave: crouch, stand, turn, keep still). Each keeps its state in its quest's vars and is made again on 'save:loaded' |
| Quest helpers | `src/content/director.ts` (spawn, fight, examine points, scripted deaths, moving actors), `questkit.ts`, `profiles.ts` (stat blocks of Mus, Pullus, Auctus, Nereus, the Rex, the mq-01 pair) |
| Texts and landmark things | `src/content/texts.ts` (the bible's T1 to T13, 9 more along the walk, the §8.4 signs; `bookViewFor`), `things.ts` (a note, inscription or vista at each of the 54 landmarks of the nine districts) |
| Barks and vignettes | `src/content/barks.ts` (districts, archetypes, festivals, reactions), `vignettes.ts` (28 scenes with casts and lines) |
| In the world | `src/content/install.ts` (`installContent`), `ground.ts` (where things may stand: out of buildings, at street level, walls), `standins.ts` (the visible things), `containers.ts`, `shrines.ts`, `lamps.ts`, `services.ts` |
| Items and loot | `src/rpg/data/items/content.ts`, `quest.ts`, `loot.ts` (the bible's §4 and §6) |

**Street people (`content/people.ts`, 24 Dec 2026).** Everybody's voice, threads and best scenes: `docs/design/story-street-2026-12.md`.
`person({ flow: true })` keeps the questions on the table: every answer carries the choices itself, with no greeting in between, and the shop comes first.
Also there: `again` may be a function, `newsSay`, `haggleSay` (`pass`/`fail`/`done`), and `sees()` for a line the narrator says.
`content/ringname.ts` holds what Asiaticus shouts for the player (`ludus-name`). The two racing fans are now `npc-lucrio` and
`npc-sabellus` (was `npc-factio-fans`). Threads between neighbours are plain flags, all optional and all safe when missing in an old save:
`cow-known`/`cow-told`, `goat-ill`/`goat-vinegar`, `aufidia-fees`, `latinus-shoe`, `fig-leaf`, `nine-swords`, `cake-thumb`,
`toga-known`/`toga-sat`, `baker-loaf`, `pusio-ear`, `pullus-oven`, `chair-capito`, `cornix-wheel`, `trophimus-ask`, `ludus-send-to`, `cloak-returned`,
`bean-ring`, `jar-lost`/`jar-told`, `licinia-bees`. The keepers of `life/data/keepers` talk in the same flow (`life/keepers.ts`), and everybody's
way out is "Goodbye." unless they have a `bye`. At the monuments (`capfora/people.ts`) `members` gives each person in a group their own name and words.

`installContent(game)` is found and run by `src/game/optional.ts` (a two-line edit there: one `import.meta.glob`
and one call), after the atlas locations are registered. It places everything below and answers
`'dialogue:service'`. `game.content` reports what it placed.

## The golden path (GDD §17.2)

The corridor from the cart stand to the Forum is 1,266 real metres (760 in the game). `route.ts` holds it as a
line; everything "on the way" is placed by distance and side, so it lands on the street. A test
(`tests/content.test.ts`, "has someone with a name every 70 m") walks it at 05:30, 07:00 and 09:00 and fails if
there is a gap of more than about 130 m without a named person, and a second one checks the dawn shift is out at 04:36.

| d (m) | Station | Who is there |
|---|---|---|
| 0 | the bible's cart stand outside the gate (`capena-extra`) | (the builder's cart, when it exists) |
| 34 | inside the gate (`capena-intus`) | Capito, the old soldier |
| 42 to 62 | the fallback opening (`spawn-capena`, `night-cart`, `courier-ambush`) | the player, Festus, Dromo, the cart and mule; the ambush |
| 60 | gate post (`capena-statio`) | Valens (urban cohort, day), Crescens (vigil, night) |
| 79 | `compitum-capenae` | Aufidia and her boy, the Lares altar, a honey cake for the shrine |
| 110, 150, 200, 255 | sweepers, charcoal, lamps, the broken cart | Gaudens, Mancinus, Epagathus, Cornix |
| 314, 345 | `compitum-circi`, the mime's corner | Trophimus, Latinus |
| 380, 405, 433 | fig stall, sausages, the diviners | Caunea, Niger, Arruns, Zenon |
| 470, 520 | the Circus wall, the street school | Lucrio and Sabellus, Chaerea |
| 560, 660, 720 | water, goat's milk, the augur's post | Sabinus, Dorcas, Postumius (and Severus, the day patrol) |
| 866 to 1000 | the Velabrum and the Vicus Tuscus | Florus, Thallusa, Philadelphus, Prima, Zethus, Hilarus (lamp-tender), Mus (hidden) |
| 1081 to 1262 | the Silver Pig, the perfumer, the head of the street, the Forum | Chreste, Fadia, Licinia, Cerdo, Dento, Juvenal, Philetus, Chrysippus, Gratus |

Schedules use **`sleep` for "gone home"**: the population module does not spawn a sleeper, whereas `travel` would
leave the NPC standing at the last place. They never name a solid building: a person who works at a temple, a basilica,
the Rostra or the Meta Sudans stands at its door-side spot `<landmark>:front` (2.5 m before the façade, `FRONT_SPOTS`),
so nobody spawns on a roof or a podium (the aedituus waits on Castor's steps). Mus's schedule names `mus-latebra`, a
place that exists only while the player is on his trail (the hideout is known, or mq-02 sends them after him) and he
has not been dealt with: the population module spawns nobody at an unknown place, so he is out of sight until then. Gratus stays at the vaults from the first hour to the second watch
(the bible sends him to the camp at the fourth hour) so "ask for Gratus" works whenever the player arrives; Dromo
stays at the cart until the second hour, so he can still be asked what he saw.

## Quests

Journal texts and objectives follow the bible; the scripted playthroughs (`tests/content-quests.test.ts`) drive
each through every stage by emitting what the engines emit ('dialogue:node', 'location:entered', 'actor:killed',
'actor:yielded', 'time:hour') against the real QuestSystem and DialogueSystem.

| Quest | Stages | Notes |
|---|---|---|
| `mq-01-madida-capena` (auto-start) | start, gate, ambush, dying, city, done | the cart conversation opens by itself on a new game; two tutorial thugs (`mq01-grassator-a/b` with the bible's stat block) at `capena-grassator-a/b`; Festus is knifed at the ambush and dies after he gives the tablet (`scriptedDeath`); walking on to the Forum while he is dying gives the tablet anyway (no soft-lock); his body is a "Search" point (6 den. 3 as., pugio; his letter and the jar are in the bag the player carries, given when mq-02 starts); the hideout objective is hidden until a flag says it is known; ends at the Forum; reward Fama +5 in the Circus district |
| `mq-02-tabella` | start, gratus, ludus, mus, satchel, dusk, done | Philetus at the shut doors (the Lemuria rule, AC-18), Chrysippus (seal, check, "bribe", or a locker: flag `locker`), Gratus by day and at dusk; Glaucus' `demo` node starts a practice bout with Pullus (`q.vars.demo`; kit lent and taken back by job-ludus-lusio's `lendKit`/`returnKit`; ends at `'combat:bout'`, on leaving the Ludus or on a load; flag `glaucus-demo`); `clue-mus` from Glaucus, Auctus or the street; `src/content/burned-shop.ts` runs the Mouse's corner (listening from behind, the beam and the key, the fourth man: dialogue `mus-fourth`); being within hearing in stage `mus` plays the argument in subtitles (`tell()`), and hearing it out sets `mus-overheard`; the Mouse hands over the key at node `surrender`, or fights, or the bag is taken from the picked box (stage `mus` moves on, `mus-fate` 'fled'); Gratus keeps the bag for `quest-chirographum-gratti` |
| `mq-03-lemuria` | start, family, rite, clues, gemellus, warn, done | the rite puts the pot in the player's hands (`givePot`: an interactable 0.9 m along the view, `content:mq03-pot`); the third bang, or 33 s, brings the figure, who runs for the bookshop (`src/content/twin-chase.ts`, hidden objective `chase`, `q.vars.chase` 'caught', 'door' or 'away'); Gemellus gives the key at `g3`, writes the message out at `gw`, and owns up at `gt1`–`gt6`; broken off, he goes on from there in stage `warn` |
| `mq-04-columna` | start/dawn, post, ceremony, climb, archer, aftermath(-killed), funeral, done | the ceremony is `src/content/dedication.ts`; Crito's `c1gift` gives the arrow (or it comes on the way out); the funeral (from 17:00) is staged by `src/content/funus.ts` in the gate's frame, in three parts (`q.vars.part`: wait, arch, grave); from the trestles to the cart and past the oxen the player carries it (`src/content/bier-carry.ts`, objective `left`), then a fade to the grave; hooks `fuLift`, `gaWreath`, `gaEnd` (Fuscus), `fdEnd` (Dromo), `hgEnd`/`hgEgg2` (Helpis), the examine `mq04-bier`; done when the player walks 14 m from the grave, and the others go once out of sight |
| `lud-01-sacramentum` | start, kit, bout1, bout2, bout3, missio, done | guest or oath (Infamia +20, a tiro); the armory stores the practice arms whenever you leave the Ludus; bouts start when you tell Asiaticus "Ready"; a lusio injury lasts one game hour; yielding to Nereus rolls the missio (favor); the choice after his yield is made in dialogue (or by `'content:missio'` if combat runs its own prompt); purse 30 den. × (1 + favor/100), half if spared; Hermippus patches you up and tells you to wait for the lamps |
| `misc-meta-sudans-rixa` | start, rixa, after, done, done-peace, done-walked, fail | armed on the way back from the Ludus (between the 11th hour and the second watch); the other side's three brawlers (its leader, already at the fountain, is engaged where he stands with `fight()`; two drunks are spawned) before the fountain (`meta-sudans:front`); the player's belt comes off for it (`q.vars.mainHand`, `offHand`) and goes on again afterwards; a man hit into the basin counts as down, and at two down his wife or sister ends it (`src/content/fountain-fight.ts`); who yields gets up again by himself (no choice over him); blade drawn or a death fails it; yielding costs a tenth of the purse; the watch asks who started it |
| `misc-lemuria-fabae` | start, watch, choice, done | `watch`: the rite at Florus' door after midnight, then Thallusa is followed (`Tail`, `q.vars.leg`) to the lean-to at the compitum; three endings, and `fabae` 'cooked'; then `tell`: Florus, by day |
| `misc-urna-aenea` | start, fence, return, thief, done… | taken, bought, scared out of Crispina or reported (`urna-road`); carried home in the hands or on the head (`carry()`), with Crocus after it (after the hat too, for 12 s, when the player runs past him) |
| `misc-insula-nutans` | start, callistus, aedile, evacuate, done, collapsed, bribed | four "Examine" signs (a smith's eye counts double), Callistus' bribe, Dento (Persuade, Lie, a bribe, or the Fabrica reading), four households warned before the first watch; then the beam over the stair door slips and the player holds it up while they come out (`src/content/nutans-beam.ts`: hidden objectives `hold`, `away`), and the wall falls |
| `misc-venus-cloacina` | start, descend, rex, cache, done | the interior `dun-cloaca-maxima` belongs to the world side; until it exists it plays at the outfall on the Tiber (`cloaca-maxima-outlet`): `descend` is the grating on the landing (thing `cloaca-grate`, Ianuarius' key), then the quay above it, where the three cloacarii stand and the Rex sits in his chair (`cloaca-throne`) and speaks first; the cache is a container |

Flags set (global, saved): `festus-dead`, `mus-has-satchel`, `festus-mentioned-twin`, `festus-family-known`,
`promised-festus`, `clue-curved-blade`, `clue-hooded-fighter`, `clue-mus`, `clue-piperataria`, `mus-fate`,
`gratus-has-drachm`, `mq02-delivered`, `festus-room`, `festus-owes`, `festus-owned-up`, `under-the-cart`, `locker`
('nothing', 'cheese', 'withdrawn'), `mus-elbow`, `mus-overheard`, `list-known`, `mus-held-on`, `mus-cloak`, `gratus-knows-list`, `pot-banged`,
`gemellus-confessed`, `gemellus-home`, `gratus-knows-target`, `hawk-saw` ('plain', 'east', 'lamb'), `mardonius-three`,
`dromo-nine`, `bed-festus`,
`bag-is-evidence`, `pig-known`, `capito-lent`, `ludus-status`, `lud01-favor`, `nereus-spared`, `hermippus-patched`,
`rixa-side`, `threw-first-punch`, `rixa-outcome`, `fabae`, `florus-feeds-family`, `nutans-bribed`,
`nutans-collapsed`, `nutans-collapse-pending`, `dento-order`, `callistus-fled`, `rex-cloacae-fate`,
`hideout-known`, `circus-leaning`, `lares-explained`. `hideout-known` (the knife-men's burned taberna, which reveals the
hidden objective of mq-01) is set by Chreste's rumour, Restitutus, Hilarus the lamp-tender, the vigiles' night talk and the
citizens' gossip; Capito and Dromo give the "hooded fighter" clue instead.

### Node ids the quests listen to

`npc-festus` cartEnd, d1, dyingEnd · `npc-dromo` sawIt · `npc-philetus` strongrooms, n2 · `npc-chrysippus` fetch ·
`npc-gratus` gratusDay, delivered · `npc-auctus` mus · `npc-mus` surrender (and `'dialogue:attack'`) · `npc-glaucus` demo, n0,
signedGuest, signedOath · `npc-successus` issueScutum, issueParmula, issueOwn · `npc-asiaticus` begin1 to begin3 ·
`npc-nereus` spared, struck · `npc-rixa` sideScutarii, sideParmularii, peace, cupThrown, walked · `npc-rixa-law`
lawFine, lawClear · `npc-fabae` accept, florusLie, florusPersuaded, florusTold · `npc-prima` offerAccept, p-evacuate ·
`npc-callistus` confronted, bribed · `npc-dento` ordered · `npc-nutans-tenants` warned · `npc-ianuarius` accept, d0.
`tests/content.test.ts` checks that every node a quest file names exists in the dialogue it names.

### Hands: what a quest can ask the player to do (`src/quests/play/`, why: `docs/design/quests-2026-12.md`)

| | Use | Save it by |
|---|---|---|
| `stealthOf(game).watch({npcId, street, asleep, onSuspicious, onNoticed})` | somebody who may notice the player; returns the undo. `seen(id)` gives level (0..100), distance, sight. This is `game.stealth`; the HUD eye reads it | putting the watcher back on `save:loaded` |
| `new Tail(game, {npcId, legs, onNoticed, onLost, onArrived})` | somebody walks a way with stops and looks back; the player keeps behind (whoever only comes the other way is hardly looked at: `passing`; `glance`, `doubleBack` and `startle` make it harder) | `onLeg` → `q.vars.leg`, then `from` |
| `new Chase(game, {npcId, route, pace, grab \| prompt, beats, onCaught, onAway, onEnd})` | somebody runs; `pace(t)` may start under a walk; caught by nearness, a blow or a prompt | what he dropped and where |
| `placeThing` / `removeThing`, `props.ts` | an object in the street with one prompt | placing it again |
| `remarks(game, {when, lines})` | passers-by say things about what the player carries (item tags `carry:sack`, `conspicuous`, `heavy`) | – |
| `carry(game, {object, socket, at, turn})` | something big on the player's own body, seen in third person; returns the undo | carrying it again |
| `holdUp(game, avatar, spec)`, `handsFree(game)` | both arms on something (a beam, a pole), on the player or anybody with an avatar; with full hands set `game.interactions.only` | – |
| `puff(game, {at, push, n, size, color})` | dust, or water, once | – |
| `turnTo(game, point)` | the view turns to something, once, in half a second | – |
| `plain(game)`, `givesAway(game)` | is the player dressed as nobody; if not, which slot gives them away | – |

Rules: drive them from the quest's own handlers, keep the live objects in module variables, stop them in every stage that
ends them and on `save:loaded`, and keep the ticker per game (tests make many games). Without a population (tests) the
quest must still pass by way of places and conversations. The worked examples are `misc-fur-balnearius.ts` and
`misc-tesserae-falsae.ts`; both keep the stage ids of their first version, and say what an old save becomes.

## People and conversation

- **76 named NPCs.** The bible's v0.1 roster (the courier, the carter, Gratus, Chrysippus, the optio, Mus; Juvenal,
  Apollodorus, a Vestal, the senator Vettius, Trajan walking home at the eleventh hour; the Ludus: Glaucus, Celer,
  Hermippus, Successus, Asiaticus, Pullus, Auctus, Nereus; 16 vendors; the quest givers) plus 24 people of my own
  [G]: the dawn shift above, the three other households of the Leaning Insula, the lamp-tender Hilarus and the garland
  seller Licinia. The two grassatores of mq-01 are not NpcDefs (the bible has them unnamed): they are spawned by id.
- Every NPC has `dialogue`, barks and an Appearance (`tests/content.test.ts` checks height, garments, skin, factions,
  ranks, tags, vendor stock and purses against GDD §7.3, trainers, places and schedule order).
- **`person()`** builds the many ordinary conversations: a first greeting, return lines, topics (once or repeatable),
  "what's the news?" (the rumor mill answers by what the player has and has not done), a trade, a deal (figs, a lamp, a
  sausage, a cup of water, a honey cake for the shrine), and sometimes one Rhetoric check. Quest graphs are written by hand.
- **Rhetoric checks (AC)**: persuade, intimidate, lie and a bribe all appear (25 checks in 72 dialogues), including
  Juvenal ("say one good thing about Rome"), Chrysippus, Mus, Callistus, Dento, the Rex, the Silver Pig and the
  citizens at large. Other skills appear too (Athletics for Cornix's wheel).
- The unnamed crowd gets the `'*'` dialogue: rumors (the bible's §8.1 list and the day's open stories), directions to
  the Forum, the Ludus, Castor, the Silver Pig, the Capena Gate and the Meta Sudans, a Rhetoric check for the courier gossip,
  and different lines at night and on the Lemuria.

## In the world (`installContent`)

Everything placed goes through `src/content/ground.ts` first: a point inside the footprint of a building the world
builds as solid masonry (or in the wall of an open court) is moved out of it; then, in the built world, the `Placer`
takes the nearest point whose first surface under the sky is at street level (no roof, podium or wall top), out of the
river, with nothing solid at body height and clear of what content already placed and of every spot where a schedule
puts somebody (the NPCs stand there). Rapier's queries only see the colliders that existed at its last step, so
`installContent` steps the physics a tenth of a millisecond first: everything was built behind the loading screen.
Places buried in the world's geometry (the Subura's fallback block today) get nothing until they have a street.

A prompt needs a clear way from the player's own body, not only from the camera (`withinReach`, `src/interaction/Interactions.ts`):
nothing is used through a wall, a floor or a parapet in third person.

A lost quest fight always leaves a way on: `foesGone(q, key)` (spawned foes that left with the player's back turned) and
`noFightOn(q)` (named people) in `questkit.ts` tell a quest to put them up again or to ask again, also after a load.

Every prompt has something to see (`src/content/standins.ts`, merged per 150 m cell into one mesh per material, the
cells' meshes then batched together (`content:batches`, one multi-draw per material: ~10 draws in the Forum instead of
44, phase 3; `?lodoff=standinbatch` keeps the meshes) and
registered with `placeAndRegister`, colliders included; ~210 things, about ten draw calls where the player is):

| What | How |
|---|---|
| Shrines | 13 "Pray" points, each on an **altar** (kit `altar`; before the shrine when the shrine is a building, like the Lacus Curtius; the Porta Capena builder's spring is used as it is): `devotion.prayAtCompitum`, +5 Pietas once a day per shrine and the Lares favor, on the Lemuria too; Cloacina purifies, Juturna heals 10 HP and washes |
| Texts | 42 "Read" points open the book reader: graffiti **scratched on a real wall**, notices **painted on it**, inscriptions on a **marble plaque**, shop signs on a **signboard** above the door; where the street has no building, several share a **stretch of plastered wall** of their own, else a **notice board**, a **stele** or a **scratched pier**. T3 to T13, 9 more along the walk and the §8.4 signs; the lampoon on the basilica steps is washed off at sunset |
| Landmark things | 54 "Read" / "Look" points, a **stele** (inscription), a **notice board** (note) or a **herm** (vista) 2.5 m before the façade of every landmark of the nine v0.1 districts (AC-23), turned so the reader stands in the street |
| Containers | 66 in the street, each a thing: a **lifted slab**, a **crack stuffed with rags** in a real wall (or a broken wall stub), a **bundle**, **stacked amphorae**, a **basket on a crate**, the **offering box on its stand** 1.7 m from the altar, a **basin** with the coin, a **mallet on a step**, silt heaps at the outfall; prompts sit on top of or in front of them, never inside. Owned ones are `furtum` if `population.witnesses` sees you; the indoor ones (`interior: true`) wait for their place's `<place>:interior` point, which the cell's module registers (docs/modules/interiors.md, "Named cells"): they are then at that point plus `dx`, `dz`, and `game.content.addContainer(spec, point)` makes one at run time for the generic cells' chests; loot rolled once with a seed per container and kept in the world deltas; the Mouse's strongbox opens only with his key |
| Lamps | each burns in something: a **lantern on an iron bracket** where there is a wall, else a **lantern on a post**, or the **altar's fire** at the shrines; the street lamps along the corridor are hung only on walls (none over open ground); flagged `night`, lit at dusk, out one by one at dawn |
| Carts | when `src/npc/props.ts` exists (the NPC crew's), Dromo's cart and mule at `night-cart` (beside the spawn) and Cornix's with a wheel off; their loads are searched from the cart's side once the cart exists; the Porta Capena builder's own cart replaces Dromo's |
| World spots | the landmark builders' spots the content uses (`spawn-capena`, `night-cart`, `night-cart-driver`, `courier-ambush`, `capena-grassator-a/b`, `capena-mercury-spring`, `castor-strongroom`, the Ludus' gate, arena, lanista (the office), barracks (`ludus-cellae`), armory and medicus; by id or `<landmark>:<id>`) are mirrored into `game.locations` (`mirrorLandmarkSpots`) and replace the fallbacks; the bible's aliases follow them (`capena-extra`, `castor-loculi`, `ludus-cavea`…), and `capena-fight-area` stays 40 m round the new ambush. The Palatine/Circus crew's Lupercal builder also builds the Vicus Tuscus row, and two of its blocks are content places: the Leaning Insula (`insula-nutans`, `-taberna` the cobbler's front, `-scalae` the stair door, `-tectum` the foot of the crack that climbs its front, `-cenaculum`) and Tuccius' house (`insula-tuccii`, his stair door). They are all on the sidewalk or at a door, because the upper floors have no way in; the Examine points for the top floor and Prima's flat are read from the street. Where there is no such row the fallbacks (`places.ts`: on the line of the Vicus Tuscus, which is open street whatever is built beside it) apply. `game.content.worldSpots` lists them. The Ludus' office and barracks are two places: Celer's `lanista` is the room in the front range, everybody else's `ludus-cellae` the back portico of the court, both at street level. The bible's coordinates for the barracks (885, 257) fall on the built school's stands, so their fallback is the builder's own spot. Three places of the Forum are the Forum builders' street-level spots, and their fallbacks are the same points (the bible's own coordinates fall on the built podium and the Horrea, 4.2 and 8.8 m up): `castor-strongroom` (also `castor-loculi`, the mq-02 vaults and the quest objective), 1.2 m in front of the barred door in the podium's W flank on the Vicus Tuscus; `curia-forecourt` (also `curia-julia:front`, where the senators and lictors wait), the paving 1.6 m off the lowest tread of the Curia's stair, not 2.5 m from the wall, which is the Chalcidicum 1.7 m up; `horrea-agrippiana-taberna-0` (also `taberna-vestiarii`, Tychicus' clothier), the first, textile, taberna of the row on the Vicus Tuscus |
| People | on `game:started`: a New Game brings back the named NPCs the last game killed (Festus) and sends the opening's courier back to the cart; a load takes away whoever its world deltas say is dead (`syncNamedDeaths`); Mus's corner follows the story (`syncMusHideout`) |
| Services | `services.ts` answers `'dialogue:service'`: **barter** (a BarterView over `game.barter`: stock, purses, §7.4 prices, stolen goods refused unless the merchant fences, whole-deal validation), **train** (§5.1 cost and caps), **repair**, **heal**, **rent** |

**Narration and flags (Dec 2026, the first rewritten scenes; `docs/design/story-edit-2026-12.md`).** What the player sees happen is a node of its own
with `speaker: 'narrator'`: the panel prints it in italics with no name. `lookToActor(game, id, within)` (`director.ts`) turns the view to someone who
is about to speak, and does nothing when they are too far off; `keepTalk(game, id)` keeps the Talk prompt on for someone held in a pose. Flags Chapter 1 sets and Chapter 3 reads: `festus-room`, `festus-paid`, `festus-coin`
(`'denarius'`/`'as'`), `festus-family-known`. Set for later chapters: `festus-owned-up`, `helpis-told` (`'quick'`/`'truth'`/`'asked'`), `letter-given`,
`jar-given`, `marii-paid`, `festus-coin-lie`, `festus-purse` (`'returned'`/`'lied'`), `fuscus-told`.

**Tryphon's bookshop** (`tryphon.ts`): a real shop room on the Vicus Tuscus. `taberna-tryphonis` is before its door; Gemellus is staged on the stool behind the table while he hides (mq-03, mq-07). A phone plans a smaller city with other houses: where the shop is not in it (`shopStands`) there is no board and no stool, and he sits on the pavement before the place (`pavementBefore`).

New events (declared in `director.ts` and `install.ts`): `content:interact` (an examine point was used),
`content:beat` (a staged beat other modules may act on), `content:missio`, `content:read`, `content:opened`.

## For the other crews

- **Combat**: quests call `game.combat.spawnEnemy(archetype, position, opts)` and, for an NPC already in the world,
  `game.combat.engage(id, opts)`. `opts` = `{ id, npc?, name?, tags?, quest?, hostile?, practice?, brawl?, boss?, yieldAt?,
  profile? }`; `profile` is the stat block in `src/content/profiles.ts` (the bible's §5.2/§5.3). Quests listen to
  `'actor:killed'` and `'actor:yielded'` by the spawned id: a knockout in a lusio is a `'actor:killed'`, a fleeing or yielding
  thug an `'actor:yielded'`. Practice arms never kill; a brawl is non-lethal and drawing a blade is `crime:committed` `vis`.
  Without a combat module every fight resolves on its own, so the thread stays playable.
- **NPC life**: schedules use `sleep` for offstage and never name a solid building (`<landmark>:front`). `scriptedDeath`
  calls `game.population.kill(npc)` and emits `'actor:killed'` (the world deltas record the death). Content keeps
  `population.deadNamed` in step with the story on `game:started` (it clears it on a New Game, adds the save's dead on a
  load, despawns a stale corpse or a moved Festus); the population module should still skip `deltas.isDead` ids when it
  respawns named people, so this does not depend on content. Content claims the spots where schedules put people, so
  its props never stand on them. Quests emit `'content:beat'` (`courier-knifed`, `mus-flees`, `courier-dying`,
  `grassatores-flee`, `bout-start`, `bout-stopped`, `brawl-start`, `cloacarius-grate`, `insula-collapses`) for scenes the NPC and
  combat sides may play; nothing depends on them.
- **World**: the contract spots (`spawn-capena`, `night-cart`, `courier-ambush`, `castor-strongroom`, `ludus-gate`,
  `ludus-arena-center`, `lanista`, `armory`, `medicus`, plus the barracks `ludus-cellae`, `night-cart-driver`, `capena-grassator-a/b`, `capena-mercury-spring`)
  have fallback positions in `places.ts`; when a landmark builder exposes a spot with the id (or `<landmark>:<id>`),
  `installContent` mirrors it into `game.locations` and the bible's alias ids follow. The `subura` district anchor is built
  as one solid block by the generic builder, which buries `fullonica-suburana` (T13 is not placed until it has a street). The interior cells `dun-taberna-collapsa`,
  `dun-cloaca-maxima` and the small interiors are the world side's; the quests work at their entrances today.
- **UI**: the content opens `ui.openBook` (texts, things), `ui.openContainer` (containers) and `ui.openBarter` (trade, through `services.ts`); the dialogue panel is the flow's.
- **Calendar**: `rpg.hooks.templesClosed` must be true on the Lemuria for the offering to be refused (the dialogue
  also checks the date itself).
- **Flow**: nothing else to wire; `installContent` is found by `optional.ts`. The new game starts `mq-01` and tracks it.

## Differences from the bible

- mq-01 starts on foot at the cart stand (there is no cart to climb down from): "dismount" is leaving the stand or talking to Festus.
  Until the Porta Capena has a passage the stand and the ambush are inside the gate, where the flow spawns the player
  (the bible has them outside and under the arch; the builder's spots restore that). Mus is not seen at the burned
  taberna until the player is after him (the bible: he vanishes after the murder).
- Spots the bible puts inside buildings built as solid blocks today (the steps of the Basilica Julia) stand at the edge
  of the building on the same side; the strongrooms are at the real door in Castor's podium (the Forum builder's spot).
- Gratus stays at the vaults all day; Dromo leaves for the inn at the second hour, not the first.
- Lud-01 has a `missio` stage between the yield and the purse (the arena's choice, in dialogue), and bouts are started by
  telling Asiaticus you are ready (the bible leaves the starter open).
- The Cloaca delve is staged at the outfall until `dun-cloaca-maxima` exists; the Rex's gang is three cloacarii.
- The Leaning Insula has a failing ending (`collapsed`) for a player who is too slow.
- Twenty-four extra people, nine extra texts, thirteen small shrines and a lamp plan are mine; all are marked invented [G].

## Not done yet

- v0.2 content: the Tullianum, the arrest, mq-03 and the rest of Act I, the faction starters other than the Ludus,
  the other misc quests (all specified in the bible).
- Stealth-based beats (the Black Beans tail, the Rex's sluice route, S meters) and lockpicking; the bible's
  tutorial counters in the first bout (parry, riposte, dodge, lock-on) wait for the combat events that would drive them.
- Vignette and bark tables exist as data (`src/content/barks.ts`, `vignettes.ts`) and the NPC module has its own copies of the
  bible's lines; unifying them is the integrator's call.
- Interiors: containers, the cista of Mus and the lockers wait for their rooms; the readable signs of indoor places
  are placed at the doorstep.
- The stand-ins are procedural kit pieces and simple shapes (an altar, a stele, a board, lanterns): CC0 models from the
  asset plan (`docs/research/assets-3d-plan.md`) can replace them one kind at a time in `standins.ts`.
