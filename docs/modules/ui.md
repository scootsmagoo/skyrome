# UI module (`src/ui/`)

The HUD, every menu, dialogue, barter, containers, the book reader, the map, and the title and loading screens. All of it is plain DOM and CSS over the canvas, with no framework, styled in Cinzel and EB Garamond on dark bronze and parchment. Everything works with the keyboard alone, and everything also works with a trackpad: nothing depends on hover, and every hit target is at least about 40 px. Hovering a list row selects it only after the pointer really moves, so rows rebuilt under a resting cursor (sorting, buying) never steal the keyboard's selection.

See it with `npm run dev`, then open `?scene=ui`. The [dev scene](#dev-scene) section lists the screenshot URLs.

## Install and wire up

```ts
import { installUI, showTitle, showLoading } from './ui';

const ui = installUI(game, uiRoot);     // game.ui, a System at priority 900
ui.provide({                            // every source is optional
  vitals: () => game.player.sheet.vitals,
  character: () => characterViewFrom(game.player.sheet, { name, title, skills: SKILLS, perks: PERKS }),
  inventory: () => inventoryViewFrom(game.player.inventory, getItemDef, { onDrop: spawnDroppedItem, book: bookFor }),
  quests: () => questLogView,           // implements QuestLogView
  map: () => mapSource,                 // implements MapDataSource; return the SAME object every call (terrain is cached per source)
  saves: () => saveSlots,               // implements SaveSlotsView
  resolveTarget: (t) => ...,            // MarkerTarget → {x, z} (NPC position, location centre)
  itemName: (id) => getItemDef(id)?.name,
  currentLocation: () => locations.current()?.name ?? null,
  target: () => combat.targetView(),    // enemy bar
  boss: () => combat.bossView(),
  detection: () => stealth.detection(), // 0..1 for the eye; null when nobody is watching (it then shows only while sneaking)
  inCombat: () => combat.active,
  compassMarkers: () => combat.hostiles().map(...),
  fastTravel: (locationId) => travel.to(locationId),
  wait: (hours) => rest.wait(hours),    // default: game.time.advanceHours; return a reason string to refuse
  quitToTitle: () => ...,               // default: location.reload()
});
```

The UI only reads through these small read models, defined in `src/ui/types.ts`. Adapters for the engine contracts are in `src/ui/adapters.ts`:

| Engine | What it provides | Adapter |
| --- | --- | --- |
| `src/rpg` (`CharacterSheet`, `Inventory`) | `CharacterView`, `InventoryView` | `characterViewFrom()`, `inventoryViewFrom()`: Equip lets `Inventory.equip()` pick the slot and unequips from whichever slot holds the item; Read goes through `Inventory.use()` so skill books train and are marked read (text from the `book` option, else the item's own `text`) |
| `src/dialogue` | implements `DialogueView` (`npcName`, `line`, `choices`, `choose()`, `advance()`, `end()`, `onChange()`) and calls `game.ui.openDialogue(view)`; an empty `npcName` (narration) hides the name row | `skillCheckTag()` gives `[Rhetoric 40]` with success odds per the `SkillCheck` rule; `bribeTag()` gives `[25 denarii]` |
| `src/quests` | `QuestLogView` (quests with journal entries and objectives, `setTracked`, notes) | `questMarkersFrom(log, resolve)` for the map |
| `src/save` | `SaveSlotsView` (`list` / `save` / `load` / `remove`) | none needed |
| atlas and terrain | `MapDataSource` (bounds, `heightAt`, rivers, roads, walls, aqueducts, bridges, landmark footprints, labels, `locations()`, `player()`, `questMarkers()`, and optionally `fabric()` (the city's blocks and streets) and `route()` (the quest route)), all in **game meters** | none yet: map atlas landmark `rotation` straight to `MapShape.rot` (the same compass-bearing convention) |
| barter, containers, books | `BarterView` (`commit(deal)` is atomic), `ContainerView`, `BookView` | `game.ui.openBarter / openContainer / openBook` |

`src/ui/mock.ts` and `src/ui/mockMap.ts` are complete working examples of every view, built on real Rome geography.

## Policies

- **Modal stack.** `game.ui.open(modal)` / `close()` / `back()` / `closeAll()`. While any modal is open, `game.input.enabled = false` and pointer lock is released. `ui:modal` is emitted on every open and close.
- **Pause.** Menus **and dialogue** set `game.paused`, so nobody can attack a player whose gameplay input is off. In a conversation Esc opens the pause menu over it (GDD §4.5: pause at any time, including in dialogue; Save is disabled there and in combat), and Tab, Backspace or the Goodbye choice leaves. Being hit (`ui:hit`) ends a conversation. This is a per-modal flag (`Modal.pauses`).
- **Messages under modals.** While a modal (or the title/loading screen) hides the HUD, notifications, banners, subtitles and hit arcs are frozen, so a 'Quest started' raised by a dialogue choice plays when the conversation ends. Ones already on screen get at least another 2 s.
- **One thing at a time.** Banner, notes (top left) and quest tracker (top right) never share a moment where they would touch: the banner first, then the notes, then the tracker (`hud/feedTurn.ts`, a warning in a fight jumps the queue). The banner and the tracker show an objective's `short`, or what `objectiveParts()` makes of its text (where and when in brackets become a small second line); the journal shows it whole. A test holds every short to 52 letters: two lines on an upright phone.
- **Touch.** With touch on, a conversation has Leave and Pause buttons and "Tap to go on" in place of Tab, Esc and Space.
- **Input hand-back.** When the last modal closes, input is re-enabled one frame later, and keys the UI consumed never reach core `Input` (`stopImmediatePropagation`). This way the E or Esc that closed a dialogue cannot also trigger a gameplay action.
- **Pointer lock.** Losing pointer lock unexpectedly (Esc while mouse-looking, switching apps) opens the pause menu. Clicking the canvas re-locks the pointer, and the UI swallows that click (a capture listener ahead of core `Input`) so it never also attacks. A one-line hint about mouse-look and the arrow keys appears twice per session.
- **Key releases** go to every open modal, not just the top one, so a key held on the map is released even if a confirm dialog opened over it.
- **Wait** (T) is refused in combat (`sources.inCombat`); closing it during the dim cancels, and no time passes.
- **Blockers.** `ui.block('loading' | 'title' | 'cutscene', on)` disables input and the hotkeys without a modal.

## Keys

| Key | Action |
| --- | --- |
| Esc | Pause menu, or close / go back (in a conversation: pause over it) |
| Tab | Character menu (Tab again closes); leaves a conversation |
| I / J / M / K | Inventory / Journal / Map / Skills (the same key again closes) |
| B | Show or hide the minimap (the `minimap` core action; docs/modules/nav.md) |
| [ ] | Previous or next tab |
| T | Wait |
| hold O | Show the time and date (H swaps the camera shoulder, GDD §4.2) |

In menus: ↑↓ select, ←→ change column, category or value (Shift for bigger steps), Enter, Space or E activates, and the key shown on each button does the same thing. For example, X drops and S sorts in the inventory; T tracks and M shows the map in the journal; C confirms a barter; R takes everything from a container; F fast-travels on the map. Dialogue choices also take the number keys 1–9.

Core action bindings come from `game.input.bindings`. The UI-only keys (Wait, Clock) live in `settings.uiBindings`. Rebinding in Controls writes `input.setBindings()` and saves to `settings.bindings`, which are re-applied at startup.

## Events

The UI **listens** to these events (other modules need not import the UI):

- `location:discovered`: banner with the inscriptional Latin name, for example `FORVM · ROMANVM`
- `quest:started`, `quest:completed`, `quest:failed`: banners. `quest:stage` produces new objectives as notifications, and `quest:objective` (done) produces a completion note.
- `player:levelup`: banner. `skill:levelup`: notification.
- `item:added` and `item:removed` (given / quest): notifications. A `source` of `'silent' | 'barter' | 'container'` suppresses the notification.
- `crime:committed` (witnessed): warning.
- `ui:notify {text, kind}`, `ui:banner {...}`, `ui:subtitle {text, speaker}`, `ui:hit {x, z}`: emit these from anywhere.

The UI **emits** `ui:modal {open, id}`.

## The camera while somebody talks
`src/player/TalkCamera.ts` (added with the player in `scenes/common.ts`, after `CameraRig`) shows whoever is speaking, head to waist
and facing the camera, above the dialogue panel. It **cuts**, never swings, and never sooner than `TALK_CAMERA.hold` (2 s) after the last cut.
- Who: `DialogueNode.speaker`; `to` says whom they address (default: the player), so that the two face each other; `look` shows somebody or
  something else (a stage direction). Names are 'npc', 'player', an actor's id, a person's name within 12 m, or a mark a staged scene has put up:
  `setTalkMark(game, 'ox', { at, size, from })` (`src/dialogue/cast.ts`; `src/content/funus.ts` uses it); a scene's own figure stands in for a person with `{ actor }`, also for the one the conversation belongs to (`stairNight.ts`). The camera takes the height of a head at the cut: whoever is made to get up needs a second before they speak. The narrator without a `look` leaves the camera where it is.
- Where: 2 m off (then 1.6, 2.5, 1.25), a little to one side of the line of their eyes (`shot`): not in a wall, nothing solid between (both cheeks are tested, and staged things that
  have no collider give a `solid` radius to `setTalkMark`), nobody's head beside the speaker's. If somebody still stands within 1.5 m of the lens or in front of the speaker they are hidden until the next cut. The lens follows the distance and the panel's height (`frame`), so a face is never less than a tenth or more than a third of the picture.
  The player's own figure is left out of pictures of other people. Nobody over 14 m away is framed.
- First person: the eye stays, turns and zooms. Settings > Interface > Conversation camera (`talkCamera: false`) keeps the player's own view.
- The world is paused, so the camera's system keeps the people near by breathing, turns the two to each other (at the cut, unseen), plays the 'talk' gesture while a
  line is being said (not for people who sit or lie), stops work, and puts everybody back afterwards. `actors/avatar/real/faces.ts` moves the speaker's jaw. A pool light tops the face up to
  `TALK_CAMERA.lamp` (night; by day in the shade) less what falls on it already (`game.lights.at`). It stands to the side of the face away from the camera, never beside the lens (a ring flash: no brow, no nose, no cheek); after dark a second pool light puts a little night
  sky on the shaded cheek, and on Low (four pool lights) the one lamp stands nearer the camera instead. By day it also fills a face with the sun behind it, the exposure is raised for somebody in the shade (`TALK_CAMERA.shade`), set at the cut.
- The picture is not darkened: only `.dlg-box::before`, the strip behind the text, is, enough for 4.5:1 over sunlit marble (`tests/dialogue-contrast.test.ts`).
`tests/talk-camera.test.ts`.

## Title and loading

```ts
const loading = showLoading(app, { bindings: game.input.bindings }); // works before Game exists
loading.progress(0.4, 'Raising the Forum of Trajan…');
await loading.done();

showTitle(game, {
  onNewGame: () => startNewGame(),
  onContinue: () => loadLatest(), canContinue: hasSave,
  orbitCenter: { x, y, z }, orbitRadius: 30, orbitHeight: 8, // a nice vista; the camera orbits slowly
});
```

The title is a modal over the live scene: the world animates while the camera orbits. New Game fades to black, runs the callback, puts the camera back behind the player and fades in.

## Settings added (declaration merging, all optional)

`compassLatin` (SEP · ORI · MER · OCC), `subtitles`, `hudBars` (`auto` | `always`), `crosshair`, `objectiveTracker`, `minimap`, `minimapNorthUp`, `routeOnMaps`, `routeInWorld` (the last four: docs/modules/nav.md), `bindings`, `uiBindings`. The Settings screen applies every change live: `uiScale` sets the root font size, so the whole UI scales because all UI sizes are in rem. The size is limited to what fits the window (`uiFontPx()` in `settings.ts`: at least 60×34 rem, so 140% becomes about 132% on 1280×720) and the Settings row says so when it is limited. Layouts adapt with container queries on `.sr-ui` (`@container sr-ui (max-width: 70rem)` / `(max-height: 40rem)`); unlike media queries these measure in rem at the current interface size. The HUD's compass is `min(34rem, 40vw)` wide (`--cw`), the notes and clock wrap within the room beside it, and the top center stacks compass, enemy bar and banner instead of overlapping them. `lookSensitivity`, `invertY`, `renderScale` and `maxPixelRatio` go through `game.resize()`, `shadows` toggles shadow maps, `viewDistance` goes to `game.world.distanceScale`, and `showFps` toggles the debug overlay. Antialiasing needs a restart, and the screen says so.

## Look and files

- Tokens are defined in `ui-base.css` (`--sr-*`): ivory ink, gold and bronze lines, oxblood selection, parchment for the journal, map and books. Fonts are self-hosted in `public/fonts/` and credited in `docs/credits/ui.md`.
- Procedural art: icons (`icons.ts`, a 24-unit grid used both as inline SVG and as `Path2D` on the map canvas), laurel rules, wreath, SPQR crest and meander (`motifs.ts`), and parchment and grain textures (`textures.ts`).
- The map (`map/MapRenderer.ts`) draws on Canvas 2D on demand. Its static layers live in `map/base.ts` (`drawMapBase`), shared with the minimap's tiles: the terrain (about 160k height samples, ~200 ms) is built once per map source and cached, and is prebuilt behind the title or loading screen; hill shading lit from the north-west plus contours from `heightAt` (marching squares in `map/terrain.ts`), the Tiber, cased roads, the Servian wall, aqueducts and footprints, each turned into a boxed Path2D once so a redraw only strokes what it can see. Zoomed in, the city's own blocks, streets and squares (`MapDataSource.fabric()`) fade in. The quest route (`map/route.ts`, `MapDataSource.route()`) is drawn over it. Then collision-aware labels (English with Latin); pins and quest markers are obstacles that labels avoid. The scale bar is in *passus*, written in Roman numerals.
- The HUD's world chevron (`hud/QuestGuide.ts`) is placed by `hud/markerMath.ts` from the camera-space position (the reversed depth buffer broke the old projected-depth test: a target behind showed straight ahead). The minimap is `hud/minimap/`. Both, and the quest route, are described in docs/modules/nav.md.
- To add a screen, extend `BaseModal`, build into `this.el`, and use `NavList` for keyboard and pointer selection. Then `game.ui.open(new MyScreen())`.

Pure logic with unit tests: `format.ts`, `models.ts` (list navigation, inventory categories and sorting, barter deals), `nav.ts` (hover vs keyboard selection), `settings.ts` (interface scale limit), `hud/compassMath.ts`, `hud/markerMath.ts`, `hud/minimap/minimapMath.ts`, `map/view.ts` (including held pan keys), `map/terrain.ts`, the adapters and the mocks. The tests are in `tests/ui-*.test.ts`.

## Dev scene

`?scene=ui` shows a small sunlit forum with the player, Decimus the baker (E to talk), his strongbox (owned, so taking from it is stealing) and a book on a table, with every source fed by mocks.

- `&open=pause|character|skills|inventory|journal|map|settings|controls|credits|save|load|dialogue|barter|container|book|letter|wait|confirm|title|loading` opens that screen.
- `&hud=demo` fills every HUD element.
- Dev keys while playing: 1 notification, 2 discovery, 3 quest start, 4 take a hit, 5 enemy bar, 6 boss bar, 7 bark, 8 level up, 9 title, 0 loading.
- `window.__uiMocks` exposes the mocks for `scripts/shot.mjs` eval steps.

## Not done yet

- The map has no fog of war: undiscovered landmarks are drawn, but only discovered pins are. Fast travel only calls the provided callback.
- There is no gamepad navigation yet. `NavList` would map to it directly.
- Saves need thumbnails from the save module, for example a 192×108 snapshot of the canvas.
