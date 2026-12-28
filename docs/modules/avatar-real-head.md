# Realistic heads (avatar-real/head, wave 2 C2b)

Hair, beards, painted faces, helmets and veils for the realistic bodies (`src/actors/avatar/real/head/`, plus
the painting hook in `real/skin.ts`). Entry point: `buildHead(ctx)` in `head/index.ts` (the `BuildHead` of
`real/types.ts`). Test bed: `?scene=avatars&avatar=real&bodies=1&heads=1` (see below).

## What `buildHead` returns

```ts
const head = buildHead({ app, rig, sex, lod, body });   // body: the reference-pose BodyArrays of that LOD
head.objects      // SkinnedMeshes in the bind pose: [hair+beard (hair material), helmet/veil/infula (avatarMaterial)]
head.frame        // HeadSurface (a RealHeadFrame): centre, radii, brow, ears, crown, chin, plus at(), normalAt() ...
head.skinPaint    // SkinPaint for skinMaterial(key, colour, maps, head.skinPaint)
head.setLod(0|1|2)   // hair/beard detail for the body LOD
// buildHead(ctx, hairLod) starts the hair at another level than ctx.lod (RealBody: the body's own)
head.dispose()       // release the cached geometry
bindHead(head.objects, avatar.skeleton, avatar.root)   // add + bind (the eyes do the same)
```

Integration notes for the avatar (C2a):
- Objects are skinned to the head bone only (a ponytail blends into neck and chest), so collapsing the head
  bone in first person hides hair, beard and headgear with the head. Call `bindHead` after the body is applied.
- The painted face needs the body's LOD 0 material to be `skinMaterial(sex + ":0", app.skin, maps, head.skinPaint)`
  (one material per appearance, the shader program is shared). LOD 1 and 2 keep the unpainted material.
- Hair geometry is cached per (sex, style, colour, beard, age, head size, height, LOD) and reference counted;
  a unique head costs 2 to 5 ms to build. `Cache.acquire` holds the entry before it trims: trimming first evicted
  (and disposed) the newest entry whenever the map was full of held ones, so its release found nothing and every new
  look past the cap leaked its uploaded hair geometry (about 45 a lap of 12 teleports; `tests/head-cache.test.ts`).
  The map may exceed its cap while avatars hold the entries (the crowd is about 140 heads, the cap 96).
- `setHairAlphaToCoverage(false)` for the tier without MSAA (main.ts calls it from the settings).
- `head/devScene.ts` shows the whole recipe (it loads LOD 0 of both bodies itself for the arrays).

## Pieces

| File | Purpose |
|---|---|
| `frame.ts` | `measureHead`: polar radius table (26 rows chin to crown x 36 azimuths) from the head-weighted vertices (weight on `head` >= 0.5) of the reference pose; ears removed by a per-row ellipse fit (`earOut`, `earTop`, `earBottom` kept); crown closed into a dome. `HeadSurface`: the table carried to a rig (uniform scale `rig.headH / ref.headH` about the head joint, as morph.ts does), with `at(yf, th)` (the old HeadFrame contract), `normalAt`, `radius`. |
| `hairTexture.ts` | One 1024x1024 RGBA texture painted once from a seed, hair by hair with a height, then shadowed (about 160 ms). Four regions (`HAIR_UV`): four **locks** (`LOCKS`: two dense, one of loose hairs, one ragged at both ends), four **curl clumps** (`CURLS`, the last a single ringlet), a **plait** (`PLAIT_TURNS` turns, repeats in v) and the **sheet** of combed hair. R tone, G openness (dims the highlight in the depth of a lock), B a random number per hair (on curls the hair's direction), A coverage (in the sheet: each hair's rank). |
| `hairMaterial.ts` | One `MeshStandardMaterial` for all hair. The texture's alpha goes to alpha-to-coverage as it is, with a small dither: three's own chunk sharpens it to a hard cut, which made every hairline and beard saw-toothed. The sheet thins out hair by hair where `fade` passes a hair's rank. Wrapped diffuse light, the head's own normals on both faces of a card, a Kajiya-Kay highlight along `strand` (weak on curls), no GGX highlight (white sparks at the rim). Low tier: a dithered alpha test. |
| `cards.ts` | `HairBuilder`: `card` (3 vertices across), `sheet` (a grid of combed hair), `braid`; vertex colours stored at 1 / `HAIR_GAIN` so they pack; per-vertex skin weights and `fade`. |
| `hair.ts` | Per `HairStyle`. Short hair is a thin sheet (`cap`) with locks or curl clumps spread evenly over it and combed from the crown; they lie flatter toward the hairline. Long hair is a combed sheet from the hairline to a tie (`parted` for women, `swept` for provincials), waved, with locks lying along it, the nape drawn up, and fine hair at the brow; then the `tail`, `knot` (bun), plaited coronet or the `diadem` of plaits. Under an open helmet, a felt cap (`hat`) or a man's drawn-up toga (`covered`) the hair lies flat and has locks only where they show. |
| `scalp.ts` | `Scalp`: the skull's skin by direction from the middle of the head (the polar table stands 3 to 12 mm off it at the forehead and the top, so caps had a floating rim). `hairlineOf` / `hairlineAt`: the height of the hairline round the head (temples, sideburns, over the ear, nape); `pt_hairline` in paintShader.ts paints the scalp to the same line: change both (a test compares the knots). |
| `beard.ts` | `short` and `full`: a sheet that thins out up the cheek, locks (curl clumps on a curly head) longest at the chin, a moustache of small locks parted under the nose. `stubble` is painted. |
| `gear.ts` | The existing `buildHelmet` (build/armor.ts, now exported) and `buildVeil` (build/head.ts, now exported) fitted through `legacyFrame(HeadSurface)`: ears pushed back in so bowls and cloth clear them. Plus the Vestal's infula and fillets. Output: one avatarMaterial mesh. |
| `paint.ts`, `paintShader.ts`, `real/skin.ts` | The painted face. The atlas has only baked normals and AO, so the face is painted from the bind-pose position: `q = (vRest - headJoint) / headScale` is the position in the reference head's frame, where brows (strand noise), lips (cupid's bow, mouth line), lid lines, lashes, crease, nostrils, nose-wing creases, blush, eye-socket shadow, stubble and beard-skin tone, age lines (forehead, crow's feet, nasolabial fold, eye bags, as albedo and a small bump) and the shadow of the hair roots above the hairline are drawn. `skThin` (ears, nose) adds light through thin skin in the direct-light hook. |

## Measurements (M4 Max, headless Chromium, `?scene=avatars&avatar=real`)

Hair triangles per head (LOD 0 / 1 / 2; before the art round in brackets; `head.test.ts` holds every style just above):

| Style | Now | Before |
|---|---|---|
| cropped | 2820 / 900 / 284 | 3304 / 1344 / 512 |
| curly-short | 2464 / 964 / 292 | 3568 / 1724 / 776 |
| receding | 2100 / 672 / 232 | 2304 / 984 / 408 |
| long-tied | 1684 / 574 / 218 | 2948 / 1392 / 708 |
| bun | 2512 / 564 / 228 | 2512 / 982 / 506 |
| braided-crown | 2628 / 630 / 272 | 3136 / 1192 / 784 |
| trajanic-tower | 2400 / 716 / 308 | 3464 / 1634 / 674 |
| veiled, vestal (+ veil) | 720 / 318 / 92, a man 1398 / 524 / 180 | 1584 / 624 / 312 |
| beard short | 1352 / 444 / 188 | 2288 / 584 / 496 |
| beard full | 1912 / 512 / 208 | 3404 / 872 / 632 |

51 bodies (30-person crowd, lineup, player) from 9 m: 145 draws / 622 k triangles without heads, 194 / 681 k with.

## Known limits

- Hair is cards: no hair physics (a tail follows the head and neck bones only), no shadow casting from the cards.
- Faces are the two sculpts, shaped per person by thirty-odd axes ("Faces at rest and everyone's own", below).
- Beards and hairlines: the cap fades through a density ramp (noise thresholded in hairMaterial.ts); card roots start inside the dense part of the cap so no flat card roots float over skin. A dark full beard still has a fairly hard outer silhouette along the jaw. Painted skin variants are trimmed FIFO beyond 96 (skin.ts); C2a's crowd cache should still key on look.
- `hairConfig.ts` holds the alpha-to-coverage switch so main.ts does not import hair code at boot.
- The helmets and veil are the wave-1 designs unchanged (a murmillo's visor is big on the real head).
- In the avatars scene the pale patches on the cheek are the 60 m sun shadow map (see avatar-real.md), not the paint.


## Wave 3 (C3b): faces alive, eyes, beards

**The paint was in the wrong place for most people (fixed).** Since wave 2 the head is measured on the body already
morphed to the rig, but `measureHead` still used the reference eye centres and `makeSkinPaint` subtracted the
REFERENCE head joint from in-rig heights. Everyone not 1.75 m (man) or 1.62 m (woman) had the lips, nose, brows and
hairline painted centimetres off: a short woman got the hair-root stipple over her whole upper face (the "dark mask"),
men their lip line on the chin. Now `measureHead(body, sex, rig)` carries the reference eyes into the rig, `HeadSurface`
has `kRef` (the head's scale against the reference, whatever it was measured on), and the paint is relative to the
rig's head joint in the reference head's metres. A test morphs both bodies to 1.45 and 1.92 m and checks the paint
lands within 4 mm of the reference.

Paint polish: the hair roots are a fine stipple over a few millimetres at the hairline (no blotches); forehead lines
are soft furrows; the nose is less red; the inside of the mouth is dark and matte (seen when the jaw opens).

**faceRig.ts** (measured once per body template, reference pose):
- `measureJaw`: the vertices below the mouth line (the line drops toward the jaw line beside the mouth, so the cheeks
  stay), the chin, the jaw's underside and the lower half of the mouth's inside, with their weights; the hinge in front
  of the ear canal (`jawHinge`).
- `measureLids`: rays from the eye's centre through the face's triangles give, across the eye (azimuth -70 to +70
  degrees), the elevations of the upper and lower lid edges (the male eye opens from about +18 to -35 degrees on its
  axis; corners closed).
- `beardJawAttributes`: the same jaw for beard cards (below the mouth line, in front of the ears; the moustache stays).

**Eyes** (real/skin.ts `eyeMaterial(iris, skin, lids, key)`, a `MeshPhysicalMaterial`):
- lids painted on the eyeball outside the opening (since "Faces at rest" only a backing: the lid mesh moves);
- the shadow of the upper lid and lashes on the top of the ball, darker corners, a lash fringe along the upper edge
  (denser outward) and a faint lower one;
- the iris and pupil turn with the gaze (the lids stay with the head);
- a clear coat (the tear film) over a slightly rough sclera, a catchlight from the sky, matte lid skin.
Blink and gaze come from the avatar's parameter slot (real/deform.ts); a baked head piece (gore) keeps open eyes.

**Beards**: the cap and cards are laid on the face's own skin (the four nearest head vertices of the morphed body,
pushed out along their normals) instead of the head's polar table, which is the outermost silhouette and left the beard
a centimetre off the jaw like a slab. They ride the jaw (`aDef0` on the hair geometry; the hair material carries the
deformation).

**Hair**: the stipple at the cap's edge no longer leaves lone square specks on the forehead (the sparse end of the
fade is cut, the painted roots carry the edge). Curly-short curls lie closer to the scalp, smaller and denser.

Known limits: the gaze is the same for both eyes (no
convergence); the Trajanic tower's curls (orbis comarum) are tighter snails now but still flat coils; a full beard's lower edge is still hard.

## Character polish (curls, hairlines, crowns)

What the owner saw: curly styles were rows of rolled "9"-shaped coils (the Trajanic diadem was 24 tube coils, a bun a
flat spiral disc), hairlines a stipple of square dots, and buns and tails showed a bare patch of scalp at the crown.

- **Crowns.** `measureHead` closed the top of the polar table with a hemisphere from 0.88, which cut under the real
  skull: the skin stood up to 20 mm outside the surface in the top rows, so every cap sank into the head there. Each top
  row is now capped by the farthest skin within its own band (the window of the row measure had inflated them into a
  flat disc). Skin is within 0.4 mm of the surface everywhere above 0.9 now.
- **Curls are texture, not geometry.** A curl is a card of the curl-clump region bulging off the cap (`curlCard`,
  8 triangles); curly-short is about 300 of them in two layers, the Trajanic diadem about 130 over a bed of lying ones.
  The curl texture holds 150 locks wound in loops over a soft rim, so a head of them reads as a dense mass with a soft
  silhouette. Curly-short fell from 5752 to 3568 triangles at LOD 0, the tower from 5794 to 3464.
- **Hairlines.** The fade region is continuous streaks along the hair (three scales of value noise) and the cap carries
  its density as a vertex attribute (`fade`), with u round the head and v up the meridian, so the texture is spatial
  (before, v was the density itself: every solid row sampled the same texel row, which drew the cap as thin lines up
  the meridian). The material keeps streaks above the density with a soft threshold. The same cap serves thinning: a
  receding crown shows scalp through streaks instead of a cap with a hole.
- **Knots and plaits.** `knot()` (buns, the nodus) is two rings of plait with the braid's bumps and a button; the
  plait texture is a three-bundle braid. Tubes run their v unwrapped (the texture repeats in v): the old per-vertex
  modulo smeared the texture backwards across one segment per repeat.
- **A shared-head bug.** `RealBody.makeHead` built the head from the cached entry's appearance, and `realKey` leaves
  hair, beard and eyes out, so two people with the same body key (sex, age, build, height to the mm, skin, garments,
  footwear, armour) got the first one's hair, and `setAppearance` with a new hair style changed nothing (the avatars
  test bed's `setAppearance` lineup was all one head). The head and the eyes now come from the avatar's own look.
- **Beards.** The cap's fading top band is shorter (4 cm full, 2.2 cm short) and denser, so the cheeks read as beard
  rather than bare streaks; the hanging cards and moustache are unchanged.

## Hair that grows out of the head (art round, AD 113)

- **The side hairline was at 0.69 of the head**, high over the ears, on everybody: men looked shaved and women's
  parted hair looked like a man's crop. It now follows a real line (`hairlineAt`) with sideburns, and the painted scalp
  under it thins into the skin over about a centimetre.
- **The saw-tooth edges** came from three.js's alpha-to-coverage chunk (see hairMaterial.ts), **the floating rims** from
  the polar table (see scalp.ts), **the white dots in grey hair** from the GGX highlight on cards facing away.
- Brows are single painted hairs, stubble is finer, a veiled man (a priest) has short hair under his toga and not a
  woman's parting.
- Hair keeps its colour and outline from LOD 0 to 2: cards get fewer and wider, and lie 1.5 and 4.5 mm further out.

**Polish after a blind comparison.** The court ladies' diadem (`trajanic-tower`) is plaits in tiers over parted, waved
hair (Marciana, Matidia); built of ringlets it read as a man's curly crop. Curls carry the direction of their hairs in
the texture's B channel, so the light runs round each winding (`hrCurl`, not in Low), over a darker bed and with loose
ones on top. Crop locks differ in length, breadth (whole or half locks) and lean together in drifts. A balding man's
ring thins out over 15 mm more at the temples (`thinEdge`, and the painted scalp).

Known limits: hair does not move; a tight curl's outline still shows single clumps at 1 m; the four locks repeat if you
look for them; the hair casts no shadow on the face.

## Faces at rest and everyone's own

**At rest** (`faceFit.ts`, on the templates at load, 15 to 25 ms a sex). The sculpts were modelled with the eyes wide, the
lips parted and an eyeball bigger than its opening: everyone stared, with white all round, and showed a black slit for a
mouth. `fitFace` scales the ball by `EYE_FIT`, turns the lids of every LOD about the eye's centre onto one analytic
opening (`EyeOpening`; `lidEdge` in TS and `lid_edge` in the shaders are the same curve) and closes the lips on a line
between them (the lower lip's vertices are remembered, so the jaw still parts them). The lids are geometry in a blink:
channels 8 and 9 of real/deform.ts turn them about the eye, they meet at `LID_MEET`. `FaceDriver.restLids` keeps some
people's eyes a little heavier than others'.

**Whose face** (`identity.ts`). `faceOf(app)` draws 34 axes (jaw, chin, nose, brow, lips, cheeks, skull, ears, flesh, and
three that make the halves differ) from a hash of what one is born with (`faceKey`: sex, skin, hair colour, height, build;
not clothes, haircut or beard), shifted by sex, age, build and the skin's origin. `faceShapes` evaluates the axes on a
template LOD as sparse shapes with first-order normals; `applyFace` lays them on before the rig's morph (LOD 0 to 2). The
eye region only moves as a whole, with the ball. A new axis goes at the END of `FACE_AXES`: the draw is in order, so one
put in the middle gives everybody after it a new face.

**Paint on the features.** The paint reads each vertex's place on the TEMPLATE's head (`aFace`, RealBody `facePositions`),
so brows, lips and lids follow the shape; hairline and beard still use the head in the rig. A geometry without the
attribute (a severed head) reads w = 1 and falls back to the pose. Lip colour comes from the person's skin.

**Skin light** (`real/skin.ts`). `SELF_SHADOW`: skin looks for its sun shadow 5 cm toward the sun, because a texel of the
map is centimetres and a nose or brow in it fell on the cheek as a hard patch. `skinAo`: multi-bounce occlusion with a
floor (the linear term went below zero at our intensity: black ear holes). `skinScatter`: light runs past the terminator,
red farthest (more where the head is thin: ears, nostrils), and the baked occlusion shades direct light too, tinted to
blood. `FORM_LIGHT` (`avatar/material.ts`) gives the light of the sky a direction, so a face in the shade keeps its shape.
`BACKLIGHT` and the gloss ceilings there keep a lamp behind somebody from drawing them round with bright pixels. Hair,
skin and cloth replace lines of three's own lighting chunk; `skin.test.ts` says so when an update rewords one. Look at
people with `node scripts/people-look.mjs` (the same six, in sun, shade and at night, at the player's cameras). Skin and eyes
write the post chain's character mark (`AO_MARK`), so screen-space AO does not darken them a second time. Pores, mottle
and moles are the `SK_FINE` define, left out on the Low tier.

**LOD 1** (`farFace.ts`): the head takes avatarMaterial's `face` pattern, and two small eyes (36 triangles) in the same draw.
