# Animals: the ox, the mule, the dog

Every living animal in the streets: the oxen before a night cart, the cattle of the Forum Boarium, the carters' mules, the
mill's donkey (a small mule), the strays, Hilara, the dog asleep by the popina at the Porta Capena.

- Code: `src/npc/animals/` (runtime), `tools/animals/` (the sculpting), `src/world/landmarks/livestock.ts` (animals a landmark brings)
- Files: `public/models/animals/<kind>.bin`, about 0.42 MB for the three, fetched when the first of a kind is wanted
- Test bed: `?scene=animals&hour=10&kind=ox|mule|dog` (`window.__animals.cam([x,y,z],[x,y,z],fov)`, `.hold(seconds)`)
- Tests: `tests/animals.test.ts`; the funeral's ox in `tests/palcirc-world.test.ts`
- Third-party assets: none. `docs/credits/npc.md`

## How they are made

`node tools/animals/build.mjs [ox mule dog] [--pictures]` (20 s each, no browser; the same input gives the same file).
`<kind>.mjs` describes the animal as muscles and bones: tubes and ellipsoids that melt into each other, hollows cut out of
them, the joints, where the coat is dark or pale, the harness laid on the skin. `sdf.mjs` turns that into one closed skin,
`kit.mjs` thins it (more triangles for the head), and takes bone weights, the lie of the hair and soft shade from the same shapes.
`node tools/animals/try.mjs ox` draws six views in software to `.shots/animals/`.

| | triangles near / from 7 m / from 20 m | harness | file |
| --- | --- | --- | --- |
| ox | 7,500 / 1,900 / 680 | (yoke: the landmark's) | 152 KB |
| mule | 7,100 / 1,800 / 620 | 1,320 / 810 / 250 | 164 KB |
| dog | 4,100 / 1,100 / 420 | – | 101 KB |

## How they are used

```ts
import { Quadruped, Herd } from '../npc/animals';
const mule = new Quadruped('mule', { coat: 2, size: 1.05, ground: (x, z) => floorY(x, z) });
scene.add(mule.root);            // move root, and it walks at the speed it is moved; leave it, and it stands about
mule.feed(true);  mule.reach(worldPoint);  mule.chew(5);  mule.mouth.add(thing);  mule.neck.add(bell);
```

- **Nobody drives them.** The pose is worked out when three.js is about to draw the animal (`Skeleton.update`), so one out of
  sight costs nothing. Speed is read from how far `root` has moved. Feet are planted in the world and the legs solved back from them
  (`pose.ts`, no three.js): they do not slide at any speed or frame rate. Gaits per kind in `traits.ts` (walk, trot, and the dog's gallop).
- **One material** (`coat.ts`) for all kinds and coats: an animal's colours travel in the first two matrices of its bone
  texture; the hair is a 256² texture drawn in code. Low graphics leaves out the slope of the hairs.
- **A pause** (a conversation) stops them, except one with `directed = true`; whoever directs it calls `game.invalidate()` each frame.
- **`Herd`**: animals that stand in one place. Within 24 m each is alive; further off they are one instanced draw for each way of
  standing. Landmarks collect theirs with `Livestock` (frames face −z like props) and get bodies for them.
- `animalNear('ox', worldPoint, 1.5)` finds one that was drawn lately: the funeral (`content/funus.ts`) has the near ox take the wreath.
