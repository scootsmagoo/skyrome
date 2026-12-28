# Action effects (`src/fx/`)

What a body does to the world, shown where and when it happens: the trace of a blade, dust and splashes under feet, what
flies off cloth, wood and steel under a blow, rain striking the ground. One system (`game.fx`, installed by the combat
module), two draws at most, both hidden while there is nothing to show.

| File | What it is |
| --- | --- |
| `ActionFx.ts` | The system: collects blades, steps, falls and rain, and decides how many of what. Runs after the camera (priority 102). |
| `trail.ts`, `trails.ts` | A blade's trace: the last 0.09 s of where its grip and point were (pure), and the one ribbon mesh for all of them. |
| `surface.ts` | How much dust or splash a foot raises, by surface, gait, speed and wetness, and its colour (pure). |
| `contact.ts` | Where a blow meets a body or a shield, and what answers: flesh, cloth, chips, sparks (pure). |
| `pool.ts`, `particles.ts` | The particles: a ring of 1024 (640 on Low) written once at birth; the vertex shader moves them. |
| `light.ts` | What something white gives back at a place now: sky, sun or moon with one ray for shade, the lamps near it. |

- **Any module can use it:** `game.fx.puff(at, { n, color, size })`, `game.fx.impact('chips', at, dir, power)`, `game.fx.lightAt(x, y, z, out)`.
- **Traces** are the weapon's real path, read off the posed avatar, never a drawn arc. They are sampled in the game's scaled
  time, so they stand still through a hit-stop. Alpha follows the point's speed (nothing under 5 m/s) and the cut itself counts four times the
  wind-up. A blade that is moved faster than an arm can (a parry's recoil) ends the trace instead of drawing a line. Bare
  hands, bows and slings leave none. In first person the trace is carried with the view.
- **Steps** are the footstep sounds' own (`audio.footsteps.onStep`: the foot, the ground, the gait, how hard), so what is seen
  and heard agree. The sounds read the terrain and not the streets laid over it; `seenSurface` makes earth under a stone street
  count as cobbles for the dust. Animals' hooves report through `hooves.onPlant` (`npc/animals/pose.ts`). Above a wetness of 0.22
  there is no dust, and splashes begin.
- **Rain** lets each drop fall down a ray from 50 m over the eye, so a roof with a collider keeps the ground under it dry; the great halls' roofs
  have none, and there the room the sounds have found (`ambience.forcedReverb`) stops it.
- **Light.** Particles carry the light of the place they were born in. They are dark at night and warm at sunset; only
  sparks shine. A new light source needs nothing here as long as it is in the light pool.
- **Compositing.** `overPicture()` leaves the target's alpha alone: characters are marked there for the ambient occlusion
  (`AO_MARK`). Use it for any other transparent thing drawn over people.
- **A/B:** `game.fx.show.trails / impacts / feet / rain = false`.
- **Not done on purpose:** no motion blur or speed lines at a sprint, no dust from cart wheels (they drive at night at walking pace).

Tests: `tests/fx.test.ts`.
