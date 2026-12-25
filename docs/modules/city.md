# The city fabric of Rome

The ordinary city between the landmarks, for the whole of Rome in AD 113: the atlas roads and an
organic network of minor streets, city blocks filled with insulae, domus, shop rows and horrea,
the far massing that makes Rome a city to the horizon, Servian wall remnants and the old gates,
aqueduct arcades, gardens and trees, street life (stalls, torches, washing lines, fountains,
shrines) and the street graph that NPCs walk on.

```ts
await buildCity(game, atlas, hm, { extent: 'core' });   // buildRome calls it after the landmarks
game.city.classAt(x, z);        // ground class of the plan raster (raster.ts K)
game.city.blockSpots(blockId);  // exact NPC spots of a block once its full detail is built
game.city.prime(pos);           // build what a new position needs now (the streamer also does this on any jump > 80 m)
game.city.coversGround(x, z);   // does the city dress this ground itself? (terrain/dress.ts asks)
game.city.ownsTrees(x, z);      // does the city plant the trees here?
game.streets                    // street graph: nodes, edges, spots (see below)
```

`?city=0` skips the fabric (to measure the rest of the world without it).

## Files

| File | What |
| --- | --- |
| `src/world/city/index.ts` | `buildCity`: plan → far massing → street work and street life → walls, gates, aqueducts → trees and grass → street graph → lamps → streamer. `CityService` on `game.city`, the far massing material (window pattern, lamplit windows at night). |
| `plan.ts` | Pure planning over a 2 m class raster: regions, river, slopes > 28°, gardens, open fora, landmark footprints + 6 m margins, atlas roads (+ `EXTRA_ROADS`), walls, aqueducts; recursive organic subdivision into streets and blocks (contour terraces and stairs on slopes); piazzas; block character (density, wealth, storeys, corridor). |
| `raster.ts` | The raster toolkit: `Grid`, stamping, labelling, boundary tracing, simplification, polygon helpers. |
| `data.ts` | City data that is not in the atlas: `QUARTERS` (Subura, Carinae, Velabrum, Argiletum, Emporium, Aventine, Caelian, Transtiberim…), `OPEN_SPACES`, `EXTRA_ROADS`, `CORRIDORS` (the golden path), sightline landmarks, district and wild landmarks, `MARKER_GROUND` and `STORY_GROUND` (small squares kept open round a district anchor, a quest place, a crowd station or a location marker; `tests/city.buried.test.ts` holds every landmark against the lots). |
| `massing.ts` | Block layouts (the filler's `planLots`, back insulae filling the interior, yard trees, wall torches) and the far stand-ins: a box with a hip or gable roof per lot, coloured like the detailed building. |
| `outline.ts` | Block outlines: every run of the raster boundary is moved onto the line it faces (parallel to the street, a square's edge, a monument's apron), so fronts are straight and corners are corners. |
| `outworks.ts` | GENERATED (`node scripts/audit/outworks.mjs`): what landmarks build outside their atlas footprint (stairs, courts, terraces), as rectangles no block may take. Run it again after a landmark grows; `tests/city.buried.test.ts` fails if one ends up in a house. |
| `ramps.ts` | The walls that close a block let a bridge's ramp through (`throughWalls`): the bank's wall stood across the Fabrician and the Cestian Bridge. A walled garden a ramp ends in is left open. The street graph takes a bridge from foot to foot (`network.ts`). `RUN` holds the ramps' lengths. |
| `blockAudit.ts` | Does the city look built? Walks every street and counts house, wall and open yard on both hands, walls that end in the air, houses askew to their street or in one another. `node scripts/audit/blocks.mjs [--all] [--list]`; thresholds in `tests/city.blocks.test.ts`. |
| `fill.ts` | `fillUnits`: the kit's `fillBlock` (same lots, seeds and generators) as a sequence of small units — yard, each lot, yard dressing, each back insula, compound walls, torches — so no block costs one long frame. Kept in step with the kit by hand. |
| `proximity.ts` | `ProximityColliders`: colliders that exist only near the player (far massing, trees, walls and aqueducts). |
| `detour.ts` | Pure geometry: atlas roads bent round the solid buildings they run through (`detourRoad`, convex hull of the footprint pushed out by the road's half width + a gap that widens past the bank of a raised pad: `blockerGap`), joints between roads kept (`roadJoints`, `repairJoints` adds a short link road where a detour broke one, `revertSplitting` puts a road back if bending it would still split the network). |
| `datum.ts` | The vertical datum: street `LIFT`s above the terrain, `FLOOR_LIFT`, and the per-edge `SIDEWALK` heights that follow from the kerb standard (`KERB` 0.15 m, `src/core/traversal.ts`), so street, plaza and house floor agree to the centimetre. |
| `audit.ts` / `stubs.ts` | Pure audits over the plan: street-end stubs (`auditStreetEnds`), where each atlas road ends and what it meets (`auditRoadEnds`: road / street / gate / building / plaza / edge / water / dead), street-graph reachability from the Forum (`auditReach`). `stubs.ts` closes the stubs (`closeStubs`, may cross a wall band) and carries a road end that stops in the open on to the next road, street, square or building (`closeRoadEnds`; a stairway's foot gets a path of its own). In game: `window.__streetAudit()`. |
| `roads.ts` | Street work per 128 m cell: atlas roads by context (urban: basalt between curbs and sidewalks; open: flush paving; rural: basalt, gravel or dirt), the atlas stairways (`stairProfile`: a walking surface never steeper than 0.66 that reaches the ground at both ends, flights on a substructure, parapets open at road crossings), junction squares, minor streets (vici, lanes, flights of steps; alleys are the terrain's earth or `forecourts.ts` cobbles), the ground's rule (`townGround`, below), piazzas with a lacus or a compital shrine, market stalls (with aisles to the streets) and cattle pens, parked carts at the city's edge (on level open ground only), awnings over market lanes. Surfaces are the cell's `items`, furniture its `detail`. |
| `life.ts` | Street life: wall torches on shop fronts, landmark-frontage dressing (stalls, goods, amphorae, benches, statue bases, braziers, lampstands, shade trees), washing lines across dense lanes. |
| `lamps.ts` | `CityLamps`: the city's torches and lamps as light-pool requests near the camera. |
| `streamer.ts` | `CityStreamer`: lazy LOD for blocks and street cells (below), block levels built as jobs of `fillUnits`, look-ahead, the mid-level shadow budget. |
| `batches.ts` | `BatchPool`: every static city mesh lives in a few dozen `BatchedMesh`es (one per material × shadow × ground offset × tag), so the city costs ~100–130 draw calls whatever is built. The batches draw with the pool's own copies of the library materials (no program thrash with the landmarks' plain meshes), unsorted, and give capacity back when geometry streams out (`trim`). They are culled per instance by `gfx/fastCull.ts`: each pass keeps its own draw list (the indirect texture is re-uploaded only when the pass's instance list changed), and a batch with nothing in view is left out of the main pass before three.js walks the scene. Their matrices are frozen (they never move). Normals are stored as normalized bytes (`gfx/release.packNormals`, applied in `Batch.add`/`instance`/`shape`/`addGeometry`), which saves 9 of every 12 normal bytes, in the CPU copy and on the GPU; every geometry a batch takes must go through those four calls so the batch's attribute types stay the same. They also give it an index in which a vertex that repeats another to the last bit is shared (`gfx/shareVertices.ts`; the builders merge without one): half the vertices, 30 % less on the GPU, the same pixels. The city's batches start at 2048 vertices (half of them never hold more than a few thousand), and the far batch (massing and street ribbons, only shown and hidden after the boot) is `finish`ed at the end of the boot: shrunk to its live size, its arrays let go once uploaded (23 MB, memory audit phase 3). |
| `monuments.ts` | Servian wall stretches and the agger promenade, gates that are not landmarks, aqueduct arcades along `channelElevation`. |
| `trees.ts` | `TreeLayer`: instanced trees per species × variant, near / far models by distance, culled per 96 m cell. |
| `commons.ts` / `commonsDraw.ts` | What is on the open ground between the blocks (`planOpenGround`, below), and how it is drawn: plots, walls and fences with gates, dry-stone terraces, rocks. |
| `forecourts.ts` / `forecourtPieces.ts` / `forecourtsDraw.ts` | The paved ground between the streets and the walls (below), what stands on it, how that is drawn. |
| `bareGround.ts` | How much bare earth is seen from the streets, and whose (`scripts/audit/bare-ground.mjs`). |
| `burnedShop.ts` | The burned shop of chapter 2: a shell in the row on the Vicus Tuscus (`BURNED_SHOP` in `data.ts`; story spots by `shopPoint` / `fromSeat`). |
| `vegetation.ts` | Where trees grow: horti and groves, hill flanks, riverbanks (reeds), countryside, scraps; lusher inside the core. |
| `network.ts` | The street graph (`game.streets`) and its link probes (plan raster + physics). |
| `debug.ts` | `window.__cityBreakdown()`: draw calls and triangles per family of objects. |
| `src/scenes/city.ts` | Dev scene (below). |
| `tests/city.*.test.ts` | Raster, plan, layout, street graph and its links, vegetation, golden path and its frontage, street life, lamps, stairways walked by the real Actor through Rapier, parked carts. |

## The plan

Everything is planned in game metres on a 2 m raster over `CITY_BOUNDS`, deterministically
(~0.65 s for the city). Ground classes (`K`): `FREE` (buildable), `ROAD`, `STREET`, `LANDMARK`,
`MARGIN` (6 m walkable apron round a solid landmark), `PLAZA` (open fora and squares; their paving
is the landmark crews'), `GARDEN`, `WATER`, `STEEP`, `WALL`, `AQUEDUCT`, `PIAZZA`, `OUTSIDE`, `SCRAP`.

- **Streets.** Each buildable component is cut recursively by organic streets until blocks suit the
  quarter (target area grows with wealth and falls with density). On slopes the cuts follow the
  contours (terraces) and streets up the fall line become flights of steps (grade > 16 %).
  Widths: vici 5.4–6 m, lanes 4.2 m, alleys 3.2 m.
- **Blocks.** The remaining pieces are traced and simplified into property lines (outer edge of the
  sidewalks), with per-edge frontage and sidewalk height (`SIDEWALK` in `datum.ts`: 0.17 on atlas roads, 0.16 on vici, 0.04 flush with paving; a building's floor stands `FLOOR_LIFT` above it).
  Density and wealth come from the Augustan region, blended with `QUARTERS`; GDD §12.3: within
  150 m of a major landmark (Capitolium, Colosseum, Column, Colossus, Palatine, Basilica Ulpia,
  Circus) blocks stay at 2–4 storeys. Thin, poor or steep pieces may become gardens.
- **The golden path** (`CORRIDORS`, GDD §17.2): blocks within ~60–75 m (real) of the Via Appia
  outside the Porta Capena, the road through the gate, the streets on both sides of the Circus, the
  Velabrum, the Vicus Tuscus and the street to the Pons Aemilius are always built, packed with
  shops (density ≥ 0.9 blended in), and get more torches, stalls and braziers. Regio I (0.35) and
  the Palatine (0.15) would otherwise leave the way into the city half gardens.
- **Detail area.** The whole plan (`wholeCity`, index.ts): every block is detailed and every street laid, wherever
  the player can walk (phones: the 450 m round the core that they plan at all). `planCity`'s `detailBounds` and
  `corridorDetail` still limit it for tests and tools. The old area (`CORE_BOUNDS` + 150 m and the corridors' boxes, + 60 m)
  lives on as `inHome`: where the city also dresses the open ground (below).
- **Extra roads** (`EXTRA_ROADS`): the atlas ends the Via Appia at the Porta Capena and starts the
  valley roads ~150 m inside it, so the city adds the road through the gate, forking to the street
  under the Palatine (and the triumphal road) and to the street under the Aventine.

## Levels of detail and streaming

**Phones while loading** (`gfx/collect.ts`, `lite.collect`; measured in `docs/research/mobile-crash-2026-10.md`): every step of the
loading makes a collection due, and the heavy ones (plan, far batch, prime, landmark uploads) end in a short rest (`clearUp`),
since WebKit gives emptied memory back only when idle. The planner's inner loops are written with indices, not
`map`/`slice`: a third less garbage, the same plan to the last bit.

| Level | What | Where (× view-distance setting) |
| --- | --- | --- |
| full | The `CityBlockFiller` block (`fillBlock`, `detail: 'full'`): shop interiors, props, colliders, exact spots, plus back insulae and torches | within 30 m of the block footprint |
| mid | The street-facing exterior (no interiors, no colliders) | to 85 m |
| low | Flat walls with painted openings, no shadows | to 140 m |
| far | Merged flat-coloured massing (one box + roof per lot, ~16 triangles a building, window pattern in the shader) | everything else, to 3.2 km |
| street cells | Roads, streets, junctions, piazza paving (128 m cells) | to 230 m; far ribbons beyond |
| street furniture | Fountains, shrines, stalls, carts, awnings, frontage life, washing lines | to 110 m |

Blocks are built lazily, nearest first (a missing full level next to the player first), and dropped
again beyond 1.35 × their range + 16 m. A level is a job of small units (`fill.ts`), each taken in
two steps: generating it (the procedural architecture, up to ~15 ms for a big insula) and
committing it (meshes into the batches, colliders: ~2–4 ms). A street cell's items run in 3 ms
slices, then a commit step. The big steps (generating, starting a job) run every other frame and
only when no other background work had the frame (`game.backgroundMs`: an avatar's staged LOD
build), the small ones every frame; more steps run while the next one's expected cost (a running
average per kind, `stepCost`) still fits the 5 ms budget. Something close and missing (`urgent`)
lifts the every-other-frame rule. So the longest frame of streaming is one unit's generation
(perf audit, October 2026: it was a unit plus its commit plus a whole cell, 15–21 ms; the Forum's
pan went from 8 slow frames to 1–2). Build order and reach use the
nearer of the camera and where it will be in 2 s, so blocks ahead of a walker are ready first. A
coarser built level stands in while a finer one is being built. A building's colliders come with its
full level; those of the trees (60 / 85 m) and the walls and arcades (90 / 125 m) exist only near the
player too (`ProximityColliders`). The per-frame loops run over the blocks and cells near the camera
(`CityStreamer.scan`: looked up again every 24 m), not over the city's 2,500.

What the whole city costs at rest is its plan: the work items of a cell are closures over the plan, run only when the cell
is built. The one big structure was the index of every street's footprint (`PavingIndex`: 40 MB of small arrays), kept
packed since (`PackedShape`), a cell's worth unpacked at a time.

**Shadow budget.** Full and mid levels cast shadows, low and far do not. The mid level's batches
are tagged apart: when a frame passes 2.45 M triangles (`game.stats`) their shadows go off as a
whole, and come back below 2.0 M (the mid level's shadows are ~0.25 M triangles at the spawn).

**Ground shared with the terrain dressing** (`terrain/dress.ts`, run after the city). The city
dresses its own ground: the blocks, roads, streets, squares, walls, aqueduct lines and fora
everywhere, and round the core and the golden path (`inHome`) the open ground too, with its own thicker
grass and trees (`coversGround`); the dressing plants no grass, stones, kerbs or trees there. Beyond, the
gardens, slopes and the countryside inside the walls keep the dressing's grass, which matches the ground the
terrain paints (the city's grass is drier: it stood yellow on green lawns), and the city plants the trees
of its regions (`ownsTrees`). The countryside outside the streets has no houses; the
dressing plants it, the riverbanks and the landmarks' open ground. Before the
street graph the city steps the physics world once (nothing has stepped it during the load, and
Rapier only finds colliders in ray casts after a step), which also lets the dressing's own probe see
the landmarks.

## Street life and lamps

- **Torches.** One iron bracket with a pitch torch at a corner pier of insulae and shop rows:
  85 % of lots on the golden path, 55 % on atlas roads, 32 % on vici, 12 % in the lanes (domus and
  horrea half that). The flames use their own clone of `glow_fire` (`torchFlames()`), hidden by
  day, so forges, ovens and altars keep burning while the torches are out. ~940 lamps in the core
  (torches, shrine and fountain lamps, stall lamps, braziers).
- **Landmark frontages.** Where a landmark's margin faces a street: stalls (with an oil lamp on
  some) in front of markets, the Circus, porticoes, theatres and baths; inscribed statue bases,
  benches and shade trees in front of temples and basilicas; crates, sacks, dolia and amphora
  stacks; braziers and bronze lampstands along the golden path. ~380 items in the core.
- **Piazzas** at street junctions (~530 in the city): a lacus fountain (one every ~85 m) with a
  lampstand, or a compital shrine of the Lares with its lamp, benches, sometimes a stall.
- **Grounding.** Frontage props (`life.ts`) are skipped where the ground falls more than 0.5 m along or across their 2.4 m footprint, and each prop of a cluster takes the height of the ground where it stands. Piazza fixtures: see `docs/modules/fabric.md` (Props, "Fixtures on slopes"). The geometry crawl (`node scripts/crawl.mjs`) audits every prop base exactly (not at the 0.5 m cell centre), with instanced builds placed at their instances, and tells apart a prop under the terrain outdoors (buried) from one on a floor inside a roofed building (the terrain showing through the walls: not a prop's fault).
- **Washing** on lines across the lanes of the dense quarters, from facade to facade.
- **CityLamps** asks the light pool (`game.lights`, sky module) for the lamps within 150 m of the
  camera (dropped beyond 195 m), re-evaluated every 12 frames or 8 m of movement: 40–90 requests
  at street level. All are `night` lamps: lit from dusk to dawn, so the 04:30 arrival walks up a
  lamplit valley. The pool gives the 8 nearest real PointLights; the rest are glow sprites.
- **Lamplit windows.** From dusk to dawn about one window in six of the far massing (and a few
  shop fronts) glows warm, following `game.sky.lampFactor`.

## The street graph (`game.streets`)

```ts
game.streets.nodes        // { id, x, z, kind: 'road' | 'street' | 'stairs' | 'junction' | 'piazza' | 'plaza' | 'landmark' }[]
game.streets.edges        // [a, b, width][] (undirected)
game.streets.spots        // { id, kind, position, heading, block, tag?, node }[]
game.streets.nearest(x, z, maxDist?)   // node id or −1
game.streets.neighbours(id)            // [node, width][]
game.streets.components()              // node-id arrays, largest first
```

Nodes every ≤ 24 m along atlas roads, bridges and minor streets (every 8 m along the stairways, on
the course their flights take), split at crossings and where a street ends on another; piazzas,
fora and plazas, and landmark entrances (their `door`/`entr`/`gate` spots, else the facade front)
are linked to the nearest streets; leftover islands get a short link to the main network.

Every link the graph makes of its own is the nearest one that is walkable (`LinkProbe`): the plan
says no to a block, the river, a standing wall, the city's own furniture (stalls, fountains,
benches, carts, tree trunks: built later, near the player) and the side of a stairway; physics
(static colliders: landmarks, bridges, quays) walks the link in 0.5 m steps — at most 0.4 m up or
down per step, nothing at knee or chest height, headroom above. Nodes standing inside a collider
(a road crossing inside a monument) move to the nearest free spot, and atlas roads that run into a
monument's pier (the line misses the arch's passage) get a detour node. A road link the physics probe finds no way
along or beside (its line runs through a building's walls: the Clivus Palatinus, bent round Jupiter Stator, ran through the
walled court of the Porticus Margaritaria, a node in the court at (183, 113) and its links through the walls) takes no
other link onto it, and once the network is complete it is cut when that leaves a lone node (no link) or the network
joins its ends another way at most 2.5 times as long plus 60 m; otherwise it stays (the graph has no better way: the
Argiletum's link through the Forum of Nerva at (64, -25)-(84, -35) was one, whose way round is 950 m, until the Basilica
Aemilia's hall was made to stop short of it, `tests/argiletum.test.ts`; the NPC planner cuts such a
node when the walk finds it walled, `StreetNav.drop`). Core, 2026-10-10: 10 walled links, 6 cut (the lone nodes in the
Porticus Margaritaria's court, at Jupiter Stator's corner and in Trajan's Markets), 4 kept (`game.streets.walledLinks`).
`nearest` never answers with a node that has no link (a cut-off node, a door nothing reaches). The root cause of the
Clivus Palatinus's node is the plan: `detourRoad` picks the side of Jupiter Stator whose way round crosses the Porticus
Margaritaria, a precinct building it does not bend round. Keeping detours out of precinct buildings moves that road to the
east side, but any change to a road reshuffles every minor street and block in the city (1,283 of 1,773 streets and
1,479 of 1,816 blocks changed: the plan's subdivision shares one random sequence), so it is left for a pass that also
re-checks the story's pins and the life module's posts. Market stalls leave aisles
toward the streets the square links to. Spot kinds: `shopDoor`, `houseDoor` (along block frontages, one every
~12 m), `fountain`, `shrine`, `stall`, `bench`, `container` (amphora stacks and goods: GDD §12.3
street-level containers). `heading` is the way someone using the spot faces (a shopkeeper looks out
to the street). Exact spots of the detailed buildings (counters, stairs, yard wells…) come from
`game.city.blockSpots(id)` once a block's full level is built. The core forms one connected network
(> 95 % of nodes; tested), and the Porta Capena is connected to the Forum.

## Roads, kerbs and dead ends (M5a)

- **Roads round buildings.** The atlas roads are historical centrelines; the landmarks stand on their
  own footprints, so 15 roads ran through a temple, a camp, the Colosseum's pad or a warehouse
  (345 m of road inside blocking footprints; the bot's first stuck point, Via Nova through the Horrea
  Agrippiana, was one). `planCity` bends each such span round the building (`detour.ts`; `?detour=0`
  is the old plan for A/B): 345 m become 123 m. The ring is the footprint's convex hull pushed out by
  the road's half width plus a gap (5 m, wider past the bank of a raised pad: `blockerGap`, shrunk for a
  road that only clips the building: it grows to full at 15 m inside); the side is the shorter one unless
  it climbs a bank (the Colosseum's way round is the south side, 246 m, because the corridor between it and the Baths of
  Titus is a cliff); a road that runs 10 m or more into a building from its end is cut at the outline
  and joined to the roads round it. Left alone: arches, gates, fora, harbours, porticoes (walked
  through), buildings inside a forum or an open square (the roads there are the landmark crews'
  streets), grazes of under 1.5 m, and a road whose bend would split the network (`revertSplitting`).
  A bend that breaks a junction gets a short link road (`plan.stats.roadLinks`).
- **Pinned open ground** (`data.ts` PINNED_OPEN): the burned taberna (Mus and his knife-men; the pin is the shop's own lot, a
  gap in the row that `burnedShop.ts` fills) and the Marii's house (Festus' mother) are left open (`K.SCRAP`) whatever the street layout does: bending a road reshuffles the streets
  nearby, and a spawn inside a house wall is a fight that never starts (it happened: the Mus fight took 40 s and never ended).
  This is a story pin: both are content-specific and must move with the story's spawns.
- **Road ends.** `closeRoadEnds` (runs after the streets are planned) carries every atlas road that
  stopped in the open on to the next road, street, square or building within 45 m; a stairway whose
  foot lands behind a block gets a path to the street (the Scalae Caci's foot was walled in).
  `auditRoadEnds` lists the ends: 0 'dead' ends (5 before). In game: `window.__streetAudit()` (reach from the Forum, road ends by verdict).
- **Servian wall.** A road or street that meets a standing wall passes through it: the wall line
  is sampled every half metre and each piece is cut exactly where the plan raster says ROAD /
  STREET / PIAZZA (`freeRuns`, monuments.ts), the cut ends dressed as tufa jambs. Streets whose
  course ends at the wall band are carried through it to the street beyond (`stubs.ts`); atlas
  gates (not landmarks) keep their arch. Lanes that ended at a wall: 12 before, 3 now.
- **Dropped kerbs.** Where a minor street ends on a paved atlas road (`streetMouths`), the road's
  sidewalk on that side ramps down to the carriageway over the street's width plus 1.6 m either
  side (`StreetSpec.dips`): no kerb to step over at a lane mouth.
- **Mouths.** A minor street's line used to stop at the edge of the one it met, which left a wedge of earth at every slant
  corner and a full kerb across a lane. `streetJoins` carries each end on to the middle of the street or road it meets (up to
  4 m; never over a landmark, water or a built block); the street run into is laid first and wins, the other one tucks its
  edge under it (`tuckStart` / `tuckEnd`), and a vicus lets its kerb down there. The mouth is paved in the road's own stone.
- **Steps.** `trimSteepStreets` cuts a street where a cart could not go. Where the ground is right for stairs (no steeper than
  0.64, up to 32 m, level across) and the blocks left it open, `planCity` lays a flight between the two pieces, on the higher of its two sides
  (`plan.stats.streetFlights`), as a street of its own at the end of the list so that no block moves.
- **Aprons.** The edge of a paved street's sidewalk, of a lane, and of every plaza / junction /
  ground-cover surface runs out to the ground in a *walkable* slope (0.9 m, 0.6 m, and the plaza's
  0.3-0.4 m bevel, now in the collider): the crawl's 3–12 cm ledges at paving edges were a collider
  step against the terrain. An edge that is all earth ends `EARTH_LIP` (6 mm) over the drawn ground, its skirt as earthy
  as itself: a 2 cm lip with a bare-stone face was a black line along the street.
- **Reachability.** `tests/city.roads.test.ts`: from the Forum node 99.6 % of the street graph
  (98.3 % before), the leftovers are two lanes between courts; the Ludus Magnus, Colosseum,
  Porta Capena, Trajan's Forum and the Porta Carmentalis are on the main network. (In game 67 landmark door nodes
  have no street link, and the street router's nearest node to a destination can be one of them: known, see the report.)

## Who owns the ground

One rule (`townGround`, roads.ts), so that no surface ends without a reason:

- **The terrain owns the ground**: trodden earth in the town, grass outside it, slabs or gravel on a monument's
  own pad. Yards (`PlanBlock.yard` is always `dirt`) and unpaved open ground have no sheet of their own.
- **Streets, crossings and squares are laid on it** (`streetWork`), each in one material. A square is a rectangle
  that reaches its street's paving, in that street's stone (`piazzaShape`); on an alley it is earth.
- **Built edges are built, natural edges are gradual.** Carriageway and sidewalk part at a kerb. Where paving ends
  on bare ground the street builder writes how much earth lies on it into its vertices (`EARTH_K`, streets.ts: 1 at
  the foot of an edge, 0 on the kept middle; an end in the open runs out over `END_APRON`), and `SK_EDGE`
  (shaderPatch.ts) buries joints, then stones. No terrain height is read for it, so Low has it too.
  Outside the paving the mark of the town falls off over `VERGE` m, so grass thins out into earth.
  Between two pavings the edge is always built: a flat travertine course with a face (`COURSE`), never one slope through the other.
- **Out in the country a road has a verge, not a yard.** Its corridor is as wide in the plan as in town, but only the
  carriageway is laid: the rest (`countryVerge`) is not marked as trodden. The terrain wears it by the distance to the stones,
  1.25 to 4 m, unevenly, with grit (`verge` in splat.ts and its GLSL twin; no extra texture read), and grass tufts stand in it (`CityService.verge`).
- **A monument's paving is its own** (`slabs.ts`). The builders register it (`MeshBuilder.paving`, `LandmarkContext.paving`; a `solid`
  piece is a basin no street crosses). Carriageways and sidewalks win over slabs; aprons, bevels (`ConformOpts.yield`: not drawn there,
  still collide) and forecourts give way. `buildPlaza` with a register follows the ground between its corners (`groundPlaza`).
- **Paint follows the plan.** `terrain.markRoads(pavedLines(plan))` paints the basalt under the roads as the city
  bent them (`plan.drop` uses the same lines); the atlas centrelines left strips of basalt from nowhere to nowhere.

- **No idle ground.** `planOpenGround(plan, places)` settles all of it in one plan (at most three passes, each bounded; the grade
  comes from `gradeOf`, always finite, also at the edge of the phone's smaller plan; the site is measured once, `forecourtSite`, and
  the passes that only look for yards left thin are `thinOnly`. It runs on the phone's loading peak: no arrays, closures or keys a cell):
  - *Paved to the wall* (`forecourts.ts`): what lies between a sidewalk and a wall, round the monuments and within 16 m of a street,
    wherever the ground is no steeper than 0.3; the story's squares; alleys in the close-built quarters; the lane beside a flight of
    steps. It is laid by the plan's cells and runs in under its neighbours, so it has no outline; out to open ground it goes
    under the earth (`EARTH_K`), and earth lies on it in patches. A sidewalk's apron stays stone where it goes on (`ConformOpts.stone`).
    What stands there comes from `forecourtPieces.ts`: benches, tubs, herms, handcarts, a lacus, a tree with a seat, plots of a trade.
  - *Filled and closed* (`commons.ts`): a level yard wide enough for a circle of 7 m gets plots square to the street (thirteen uses, no
    use twice within 170 m while another fits) and a wall or fence with a gate along the street. A yard they cannot fill (`FILLED`) is paved after all.
  - *Slopes* get dry-stone terraces with vines and greens along the contour and a wall at the foot, or rock and scrub (always on the
    flanks of the Palatine and the Capitoline).
  - People's ways from the street to each plot are trodden, the rest is weeds: `worn` goes into `townGround`. Story places keep 2.4 m
    clear, and so does the straight way to them from the nearest street; the street graph goes round walls and plots (`commonsDiscs`); `plan.kept` and the Forum's view (`QUIET`) get no plots. What a landmark's builder has paved outside its footprint is not open
    ground: `landmarkPaving.ts` (GENERATED, `node scripts/audit/landmark-paving.mjs` after a landmark changes). Objects are `detail`: gone at 110 m.
  - `node scripts/audit/bare-ground.mjs` ranks what earth is left by how much of it people see, and counts it along a walk
    through every street (`bareGround.ts`).

`groundMap.ts` rasters which surface lies where, `groundAudit.ts` counts bad meetings on it (`cut`: edge with
neither kerb nor earth, `lawn`: grass right up to paving, `mats`: patches that touch nothing, `stray`: painted
basalt without a road): `node scripts/audit/ground-map.mjs --audit`, or `--at "name:x,z"` for a picture. Before the
rule: cut 181 of 243 km, lawn 34 km, 207 mats; with it cut 11 of 126 km, lawn 4.6 km, 5 mats.

## Solid ground: the street surfaces (phase 4b, STREETS)

Every surface `streetWork` lays (atlas road pieces, vici, lanes, junction squares,
piazzas) is built as a `Sheet` (`arch/fabric/streets.ts`) and written by `emitSheet`:

- **On the ground.** Each vertex keeps its height over the terrain (its datum `LIFT` plus the cross
  section). Under terrain v2 `heightAt` is linear on the b–c triangles of the 2 m lattice
  (`plan.ground`), so an edge is split exactly at the lattice line (x, z or x + z constant) where the
  ground leaves it most, and a triangle at the lattice point inside it that is furthest off, until
  nothing is more than 2 cm off (`CONFORM_TOL`); under v1 (bilinear) edges are halved at their
  midpoint and triangles split at their centroid. The split reads only the edge, so the two triangles
  of an edge and a kerb face on it split it alike (no cracks). Slivers under 1 mm are kept for their
  edges only. A conformed street has cross-sections every 3.2 m (`CONFORM_STEP`), at its own bends and
  where its kerbs ramp; its crown is two planes. City-wide (skirts included): 1.02 M triangles (0.91 M
  before), the largest gap 2.1 cm; `node scripts/audit/streets-cells.mjs --all` (and `--by-src`,
  `--edges`, `--holes`, `--probe x,z` to look at one place offline; `--lips` counts street-fit's raster
  lips between the street surfaces and the drawn ground, by pair and material with `--mats`, and flags
  those beside a surface steeper than 45°, which street-fit's raster takes for a wall: the steep clivi
  under G1a's ground). `scripts/audit/streets-probe.mjs --at x,z` is street-fit's spot check in the game.
- **One surface per place.** `PavingIndex` holds every surface's footprint and rank
  (`RANK`: road > junction > piazza > vicus > lane; equal ranks: the
  first registered wins). A road or street piece registers what it draws (`streetFootprint`: the quads
  between its own cross-sections, so pieces of one street meet exactly at bends; a road piece that would
  lap over itself, where the road comes back on itself closer than its own width (a hairpin, `unlap`: the
  Clivus Palatinus under the Palatine), is split half way round the turn, so its later leg is cut round the
  earlier one like any other street of its rank; minor streets' U-turns are left whole), a flight of steps its
  flights, a junction or piazza its polygon; only surfaces that are built (their
  item's point in the area) are registered. A surface is cut exactly (convex subtraction) inside the
  convex pieces of every surface that outranks it, so nothing is paved twice. Between two streets of one
  rank (road and road, vicus and vicus) only the core cuts (carriageway and sidewalks, `streetFootprint(spec,
  true)`): an apron overlapping the other street is laid with it and the higher shows, so they meet
  without a step (cut at the other's apron, a sidewalk 22 cm up stopped at that apron's foot). Between
  ranks the whole footprint cuts (laying both doubled the paving, and a vicus's apron runs down over an
  alley's mouth, which has no dropped kerb). The cut's points are shared per place, and the T-junctions it leaves
  (a vertex on a neighbour's edge or a kerb face's foot) are split out, so every edge meets vertex to
  vertex. (Block yards and floors, fill.ts, and landmark paving still lie under street aprons: most of
  the double paving street-fit counts; they would yield to `cityPavedAt`.)
- **Skirts.** Every open edge (beyond it nothing of the sheet: an outer edge or a cut) gets a vertical
  face in its own material down to the lowest ground under it minus 0.1 m (`SKIRT_DEPTH`; the drawn
  terrain drops 9 cm under the atlas roads and pads, `plan.drop`), no collider; an apron's or a bevel's
  outer edge (laid 2.2 cm over the ground) is lowered by that drop, so it meets the ground as drawn.
- **Colliders.** One welded (indexed, 1 mm) trimesh per sheet, made from the drawn top and kerb faces.
  Stair parapets (`parapetCollider`, atlas stairways and `buildStairs`) are boxes pitched with the
  flight, their top 0.9 m over the treads like the drawn parapet (an upright box reached the high end's
  top at the low end: a 2.8 m invisible wall).
- **Earth** over the edges: "Who owns the ground" above (`streetEdge` in `BatchPool`; not on landmarks' own paving,
  whose normals carry shelter in the same place).
- **Crossings** are the hull of their legs' cross-sections (`junctionPoly`), not a disc, as wide as each leg is drawn there (`roadDrawn`).
- **Short stretches.** `roadDrawn` draws a stretch under 9 m like its neighbours, and goes on past a monument's corner (under 4.5 m of its
  cells). The street graph keeps the stretches as found (`roadContexts`).
- **Edges.** A lane, or a road out of town, sinks under the earth in a 0.6 m apron; an open road across
  paving (the Via Sacra in the Forum) is as wide as its carriageway in town and ends in a flat travertine edge course
  (`apronMaterial`, by the plan's PLAZA ground beside the piece), so kerb and course run on in one line. Its 5 cm face has a
  slope over it that only collides (`ConformOpts.unseen`): people walking slowly stuck at the bare lip (npcwalls). It opens
  where another carriageway comes in (`ConformOpts.mouths`), and forecourts run up to it (`openRoadPaving`). A city street's apron is its
  sidewalk paving running down (a concrete band under a metre wide read as patchwork). A capped end
  with bare ground beyond it (all of it, or right beyond its middle: a street that stopped short of a
  road's apron left a strip of ground and a 12 cm edge) runs out to the ground in an end apron
  (`apronStart`/`apronEnd`, decided once every surface is registered). A junction's or piazza's rim is
  bevelled in stretches of at most 0.75 m (`BEVEL_STEP`) wherever ground lies beyond (one test per edge
  left an edge raw where a road took its middle). A piece whose neighbour piece is not built (the edge of
  the detail area) is capped there. `plan.drop` mirrors terrainData's road, pad and quay fields.
- **Steep streets.** `trimSteepStreets` (plan.ts, after the stubs are closed) ends a minor street
  where its grade over 4 m passes 44 % (`STREET_MAX_GRADE`) or the ground under it is steeper than
  35°: the pieces either side stay streets (the first keeps the id; `plan.cliffEnds` lists the new
  ends, which the street-end audit does not count as stubs). About 170 streets, 1 km in all.
- **Retaining walls.** Along `hm.features.retaining` (GROUND, terrain v2; empty under v1):
  tufa ashlar pieces of at most 4 m (`retainingPieces`), just outside the road's surface, up to the
  slope in a cut, down to the ground with a 0.9 m parapet on a fill, one box collider each, built in the
  street cell that holds them.
- **Dressing.** The terrain dressing lays no kerbstones where the city paves (`cityPavedAt`).

## Walls, gates and aqueducts

Servian wall stretches from the atlas in Grotta Oscura tufa ashlar: gaps where `partial`, broken
tops where `ruinous`, low stubs in open ground where `built-over`; nothing where the wall would
block a road or street (breached as wide as the way, with jambs: see M5a above). The Esquiline agger is an earth bank with a walkable promenade. It comes down to the ground
  at every road and street through it, by their lines and not only their cells (`aggerQuads`; tests/city.walls.test.ts), and wears `bank_grass`. Gates that
are not landmarks become obsolete single arches (or two broken piers). Aqueduct arcades follow the
atlas `channelElevation`: piers and arches with the covered channel on top, a solid wall where the
channel runs low, nothing underground; piers that would stand in a road are left out.

## Dev scene

`?scene=city&view=<name>[&hour=9.5][&extent=core|city][&walk=1]`, views: `subura`, `argiletum`,
`tuscus`, `velabrum`, `boarium`, `caelian`, `aventine`, `capena` (inside the Porta Capena),
`circus` (the street under the Palatine), `aerial`, `golden` (aerial over the golden path),
`capitol`, `palatine`, `far`, `aqueduct`, `arcades`, `neroniani`, `wall`, `gate`, `agger`,
`scalae`, `river`. Street views snap to the street graph and look along the street at eye height.
`window.cityView(name, turn?)` switches views; `window.cityCam(x, y, z, tx, ty, tz)` is a free
survey camera (game coordinates) that builds the detail around the eye first.

The game itself: `?scene=rome&quick=1` spawns at the Porta Capena at 04:30 (`&hour=8` for daylight).

## Performance (M4 Max, Chrome, 1280 × 720, `?scene=rome`, extent core, merged with the terrain dressing)

Load: the city builds in ~2.9 s (plan 0.63 s, far massing 0.69 s, street graph with its probes,
priming the spawn 0.97 s); the whole game is ready in ~8.5–9 s.

Street level (draw calls / triangles incl. the shadow pass, `__cityBreakdown()`; `?scene=city&view=`):

| Where | Total | City (blocks + streets) | Trees | Landmarks |
| --- | --- | --- | --- | --- |
| Porta Capena spawn (`scene=rome`) | 629 / 2.32 M | 110 / 858 k | 14 / 118 k | 457 / 898 k |
| Inside the Porta Capena | 647 / 2.42 M | 129 / 968 k | 14 / 118 k | 460 / 898 k |
| Circus street | 730 / 2.18 M | 115 / 678 k | 24 / 122 k | 534 / 934 k |
| Velabrum | 326 / 2.04 M | 125 / 1.02 M | 10 / 102 k | 155 / 581 k |
| Vicus Tuscus | 386 / 2.00 M | 132 / 999 k | 18 / 82 k | 188 / 546 k |
| Subura | 207 / 1.45 M | 128 / 881 k | 40 / 234 k | 24 / 1 k |
| Argiletum | 723 / 1.93 M | 98 / 473 k | 10 / 69 k | 552 / 934 k |

Along the golden path (11 points from the spawn to the Forum) the frame stays ≤ 744 draw calls and
≤ 2.3 M triangles at 60 fps; WebKit at the spawn: 639 / 2.32 M, 60 fps. Most of the city's
triangles are the full and mid blocks around the player and their shadows.

Physics and memory at the spawn: ~1.5 k city colliders (16.8 k in the world, 12.6 k of them the
dressing's trees outside the city), 1.5 ms per physics step (2.3 ms with `?city=0`, where the
dressing plants the whole city), ~2 MB of heap churn per frame. JS heap 755 MB (398 MB with
`?city=0`); the batches hold 7.1 M live vertices at the spawn (capacity 8.2 M) and 3.4 M after a
walk to the Forum (capacity 4.8 M, trimmed).

Walk tests (scripted, player physics, `scripts/shot.mjs`): the 183 s walk from the spawn to the
Rostra along the street graph has p99 23 ms per frame and no frame over 33 ms (the longest
streaming step is ~13 ms); the 75 s Velabrum walk has no stops. The 14 steepest stair edges of the
graph and 45 sampled plaza / landmark links are walked to the end by the player; walking straight
at shop fronts in the Velabrum and the Subura stops at the walls.

## Facades (R4b, 2026-10)

Plaster and brick fronts share one library material per colour. Their variety comes from three places:

- **A coat per building.** `massing.ts` `coat(seed, material)` is a colour that multiplies brick, plaster and
  roof tile, the same for the detailed building (`FillUnit.coat` → `BatchPool.addGroup`'s `tint`, a colour per
  batch instance, no extra draw) and for its far box. Batches of `PoolOptions.tinted` materials carry it.
- **What the wall can know in the shader** (`shaderPatch.ts` `SK_WEATHER`): a film of street dirt and damp by the
  height above the terrain, soft clouding, paint faded high up (`facade`). Nothing with an outline.
- **What only the builder knows** (`arch/fabric/stains.ts`): lost plaster and runs of dirt, see fabric.md "Weathered walls".

Specular AA (`SK_SPECAA`) is in every patched library
material, which the city batches copy (`BatchPool.copyMaterial` keeps `defines` and `onBeforeCompile`).
The far massing material is flat-shaded (no normal variance), so it needs none.

## Known gaps

- Block interiors are the filler's (shops, stairwells, yards); the far massing has no interiors.
- Yards inside large blocks can be big patches of earth from above; back insulae fill dense ones
  (the blocks' own business; the earth is the terrain's).
- `fill.ts` copies the kit's `fillBlock` loop: port kit changes by hand.
- The graph's road edges are physics-checked only where they cross a landmark footprint or the
  river; the Via Sacra climbing the Velia (around (295, 162)) is ~0.85 grade terrain, where a
  walker may slide back.
- Gates that are landmarks (the Porta Capena…) are other crews' work; until its hero builder lands
  the fallback gate has a passage (tiny change in `landmarks/builders/fallback.ts`).
- No NPCs here: `game.streets` and its spots are ready for the crowd module.

### M5a review fixes

- `linkIslands` (network.ts) now looks up to 120 m (was 60) for the main network, so the street graph is 99.3% reachable from the Forum; the four islands left (3 to 5 nodes, lanes walled in between courts) are pinned by `tests/city.roads.test.ts`.
- `buildPlaza({ bevelCollide })` (default false): only the city's own plazas (roads.ts junctions and piazzas, fill.ts) collide with the walkable bevel. Landmark builders using `buildPlaza` keep their old colliders. `buildStreet` is used only by the city and the `fabric` demo scene.
- The crawl's ledge test (`geomAudit.ts`) no longer counts a monotone ramp (apron, dropped kerb) as a ledge. The remaining new ledge cells are mostly the designed KERB step on roads that now pass the crawl stops (Via Labicana round the Colosseum).

### Phase 4b, LOOK: streamer

- Block LOD has **8 m of hysteresis** on each threshold (30, 85, 140 m; `LEVEL_HYSTERESIS`): the finer level shows once the camera is 8 m inside the radius and stays until it is 8 m outside (a block with no history uses the plain radius). Builds and evictions keep their own reach (1.25 x radius + 10, 1.35 x radius + 16), which already exceeds the held range.
- `CityStreamer.settle(pos, maxMs)` builds the street cells and the full/mid levels around `pos` within a time bound and reports what is missing; `gfx/prewarm.ts` calls it behind the loading screen (`boot.ts`, quick starts), together with the ground textures, the staged body builds and the people's shader programs, so the first view does not keep changing for 2.7 s. `?prewarm=0` skips it (`scripts/audit/look-prewarm.mjs` runs both).
