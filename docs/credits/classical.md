# Credits: materials and the classical architecture kit

Every third-party asset this module ships is listed below. Textures are CC0 (public domain,
no attribution required, credited anyway). The font is under the SIL Open Font License 1.1.
Textures were downloaded at 1K and re-encoded (resized ARM maps, JPEG quality 80–85) by
`src/gfx/textures/tools/fetch-textures.mjs`.

## Textures: Poly Haven (CC0, https://polyhaven.com/license)

| Set (`public/textures/…`) | Asset | Author(s) | Source |
| --- | --- | --- | --- |
| rock | rock_face | Greg Zaal, Dario Barresi | https://polyhaven.com/a/rock_face |
| concrete | stone_wall_03 | eye-candy.xyz | https://polyhaven.com/a/stone_wall_03 |
| wood | weathered_brown_planks | Dimitrios Savva, Rico Cilliers | https://polyhaven.com/a/weathered_brown_planks |
| wood_dark | old_wood_floor | Guillaume Monsergent | https://polyhaven.com/a/old_wood_floor |
| cobbles | cobblestone_floor_04 | Rob Tuytel | https://polyhaven.com/a/cobblestone_floor_04 |
| gravel | gravel_ground_01 | Rob Tuytel | https://polyhaven.com/a/gravel_ground_01 |
| dirt | dry_ground_rocks | Rob Tuytel | https://polyhaven.com/a/dry_ground_rocks |
| grass | forrest_ground_01 | Rob Tuytel | https://polyhaven.com/a/forrest_ground_01 |
| dry_grass | withered_grass | Charlotte Baglioni | https://polyhaven.com/a/withered_grass |
| sand | sand_01 | Rob Tuytel | https://polyhaven.com/a/sand_01 |
| mud | brown_mud_02 | Rob Tuytel | https://polyhaven.com/a/brown_mud_02 |
| bark | pine_bark | Dimitrios Savva | https://polyhaven.com/a/pine_bark |

## Textures: ambientCG (CC0, https://docs.ambientcg.com/license/)

| Set (`public/textures/…`) | Asset | Source |
| --- | --- | --- |
| marble (also marble_giallo) | Marble001 | https://ambientcg.com/view?id=Marble001 |
| marble_veined (also marble_pavonazzetto) | Marble012 | https://ambientcg.com/view?id=Marble012 |
| tufa | Rock049 | https://ambientcg.com/view?id=Rock049 |
| peperino | Concrete025 | https://ambientcg.com/view?id=Concrete025 |
| basalt (and the stone grain of paving_basalt) | Rock050 | https://ambientcg.com/view?id=Rock050 |
| brick | Bricks094 | https://ambientcg.com/view?id=Bricks094 |
| plaster (all plaster_* ids, terracotta) | Plaster001 | https://ambientcg.com/view?id=Plaster001 |
| roof_tile | RoofingTiles006 | https://ambientcg.com/view?id=RoofingTiles006 |
| paving_travertine (cut into slabs) | Travertine009 | https://ambientcg.com/view?id=Travertine009 |
| paving_travertine (its greyer slabs) | Travertine001 | https://ambientcg.com/view?id=Travertine001 |

ambientCG assets are created by Lennart Demes and published at ambientcg.com.

The block and slab patterns of paving_basalt and paving_travertine are made in `src/gfx/textures/tools/ground-textures.py`.

## Procedural textures (made in code; no third-party content)

Fabric, floor mosaic, painted stucco, gilded bronze, bronze, iron/lead, porphyry, opus
reticulatum, ashlar travertine, foliage (`src/gfx/textures/procedural.ts`). Also the column
frieze, the hieroglyphs and the obelisk's granite grain (`src/arch/common/relief.ts`), the
inscriptions and sign atlas pages (`src/arch/common/inscription.ts`), and the amphitheatre's
far-LOD facade, seat-row and colonnade textures (`src/arch/classical/amphitheatreFar.ts`).

## Font

| File | Font | Licence | Source |
| --- | --- | --- | --- |
| `public/textures/fonts/Cinzel-latin.woff2` | Cinzel (variable, latin subset), © 2020 The Cinzel Project Authors (Natanael Gama) | SIL Open Font License 1.1, see `public/textures/fonts/Cinzel-OFL.txt` | https://github.com/NDISCOVER/Cinzel, served via https://fonts.google.com/specimen/Cinzel |
