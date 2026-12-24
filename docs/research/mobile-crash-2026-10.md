# Mobile crash (iPhone Safari), October 2026

## Symptom
On an iPhone 15-class phone the loading bar ran twice and then the page went blank. That is iOS killing
the tab's WebContent process for memory: Safari reloads the page once, the second load dies the same
way, and Safari gives up. Chrome on iOS is WebKit too and behaves the same.

## Diagnosis
Nothing fails to parse or run on WebKit. A production build boots to `ready` in Playwright WebKit with
iPhone emulation, with no page errors. Samplers per program, WebGL extensions and the JS APIs used are all
within what iOS offers. The cause is memory at boot:

- During the landmark and city builds the JS heap climbs to about 1.1 GB with a forced GC (1.3 to
  1.5 GB without one). Most of it is ArrayBuffers: the landmark batches' vertex arrays (about 375 MB, 15.5M
  non-indexed vertices), procedural texture pixels, and Rapier's WASM memory (about 56 MB).
- The GPU estimate (from hooking `texStorage`, `bufferData` and `renderbufferStorage`) was about 1.15 GB.
  Of that, 712 MB was textures; the procedural 1024² sets were over half of it.
- BatchedMesh arrays upload on the first draw, so every CPU copy is alive until the first frame. This is
  why CPU and GPU peak together.
- An iPhone was rated High: its GPU calls itself "Apple GPU", and Safari has no `deviceMemory`.

Measurements are Chromium with SwiftShader, a production build, 393×852 at DPR 3, and the default `/`
boot. They are comparable between rows, not absolute.

| | CPU heap peak (GC'd) | CPU peak, no forced GC | GPU estimate | Combined peak (sampled) |
|---|---|---|---|---|
| Before | 1101 MB | 1448 MB | 1158 MB | 1599 MB |
| After the phone savers | 954 MB | 1310 MB | 757 MB | 1191 MB |

## What phones get now
- **The Low tier.** Auto picks Low on any phone (`isMobileDevice` in `src/core/graphics.ts`), with a
  pixel ratio of 2 at render scale 0.75. `?mobile=1` or `?mobile=0` forces the answer either way.
- **Memory savers** (`src/gfx/mobileLite.ts`; turn them off with `?lite=0`, pick them with
  `?lite=proc,ktx,...`). Later rounds added `flush`, `gens`, `detail`, `bodies` and `rapier` (see the
  status below). The first four, with approximate GPU savings that overlap:

  | Saver | What changes | Saved |
  |---|---|---|
  | `atlas` | Inscription atlas pages at 512 px | about 200 MB |
  | `ktx` | No top mip on the KTX2 photo sets | about 105 MB |
  | `proc` | Procedural sets box-filtered to half size | about 85 MB |
  | `ground` | Smaller terrain layer arrays | about 46 MB |

- **Readable failures** (`src/core/bootGuard.ts`):
  - an error before `ready` shows a banner instead of a blank page;
  - a lost WebGL context shows a Reload screen;
  - on a phone, a load that died before 20 s of play leaves a note the next load shows.

## Status, 12 October 2026 (evening)
Each round below was tried on the owner's iPhone 15 Pro.

| Round | Commit | Result on the phone |
|---|---|---|
| Low tier and lighter textures | 6659dd9 | Died as the loading bar finished |
| Upload during loading (`flush`) | 85d27cd | Once died at "Baths of Nero"; once showed the world for a moment |
| Batch generations and `detail` | 4f84f1e | Loads, plays about 16 s, dies (page memory, not context loss); once came back under the city after the crash |
| Portrait touch layout, play-time churn (`bodies`, `rapier`, crowd 0.3) | 9849ffe, a975e9a | Died 10 s into play; once during loading; once the view from under the city |
| Allocation-free polygon loops, core-sized world (`area`) | eae559a, 760de9f | Not tried yet |

**Play-time churn.** Measured with `node scripts/perf-gc.mjs --view forum --seconds 20 --walk --query "mobile=1"`.
Walking allocated about 9 GB a minute before these rounds and about 4.3 GB after the earlier phone flags. The
`bodies`, `rapier` and crowd changes bring it to about 2.5 GB a minute. Most of it was people's bodies being built
(`paintLeg`, `morphBody`, `paintTorso`, head cards).

**Under the city after a crash.** Not diagnosed. Phones now show the first errors after loading in a banner,
which should explain it next time.

## Measure phone memory in WebKit, not Chrome (13 October)
Chrome's numbers (V8) badly understated the iPhone. Run the phone path in Playwright's WebKit, which has
JavaScriptCore and WebKit's allocators like iOS. Sample the `WPEWebProcess` resident memory from `/proc`, and
split it by mapping in `/proc/<pid>/smaps`:

| Mapping | What it holds |
|---|---|
| `[anon:WKFastMalloc]` | WebKit's allocator: JS objects and arrays, WebCore |
| `[anon:JSGigacage]` | Typed-array backing stores |
| `[heap]` | glibc malloc. Here that is mostly the software GL driver, which on an iPhone lives in the separate GPU process and does not count |

Two things make WebKit on this machine differ from an iPhone:
- **The GC thinks it has 128 GB.** JavaScriptCore sizes its full-collection thresholds from the RAM it sees, so
  it piles up gigabytes of garbage. Launch it with `JSC_forceRAMSize=3221225472` to act like a phone.
- **`JSC_logGC=1`** logs every collection, with heap sizes.

With 3 GB forced, the phone path (eae559a, 760de9f) peaks at about 3.5 GB of process memory, about 1.2 GB of it
the software GL heap. That puts the iPhone page at roughly 1.4–2.3 GB.

| Run | Peak | Note |
|---|---|---|
| Savers off (`?lite=0`) | 4.3 GB | |
| No city (`?city=0`) | 3.2 GB | The city costs only about 0.3 GB |
| `?scene=sandbox` | 0.9 GB | |

Without the forced RAM, the same build peaks at 5–6 GB, mostly about 2 GB of JS garbage in `WKFastMalloc`. That
garbage is freed only some 10–20 s into play.

**Boot allocation.** A sampling heap profile with collected objects counts every allocation (CDP
`HeapProfiler.startSampling`, `includeObjectsCollectedByMajorGC` and `includeObjectsCollectedByMinorGC`).
- The boot allocated about 20 GB of short-lived JS objects.
- The worst sources were array destructuring in point-in-polygon loops: `const [x, z] = p` allocates an iterator.
- Fixing those (eae559a, same output) brought it to about 13 GB.
- The next ones are spread thin: the heightmap's per-cell `fn` (0.5 GB), three.js shader string `replace`s
  (0.4 GB), `mergeVertices` (0.4 GB) and geometry sweeps (0.7 GB).

## December 2026: measured again, and cut

`node scripts/phone-memory.mjs --dist a,b --rounds 2 --minutes 3` does the measuring of the chapter above by itself: a
production build in WebKit told it has 3 GB, the page process split by `/proc/<pid>/smaps` four times a second, while
loading and then on a fixed walk (Forum, Subura, Quirinal, Esquiline, Colosseum, Forum) at 9 m/s.

**A trap.** A browser that is driven keeps the default settings, so everything measured before this chapter was the phone
savers at the **High** tier. The script asks for `graphics=low`, which a phone gets by itself.

MB of the page process, each build twice, three minutes of walking (middle of each third):

| build | peak while loading | settled | walk, by thirds | level at the end | gpu | programs |
|---|---|---|---|---|---|---|
| `760de9f` (October) | 2622, 2028 | 1128, 1186 | 1004 / 997 / 969, 1097 / 1091 / 1059 | 984, 1068 | 665, 672 | 180 |
| `15035c6` (live) | 1959, 2126 | 1074, 1291 | 1068 / 1061 / 1028, 1069 / 1075 / 1044 | 1050, 1054 | 665, 661 | 203 |
| `d17416a` (the whole city, before this) | 1938, 2023 | 1033, 974 | 967 / 962 / 958, 969 / 993 / 977 | 960, 973 | 557, 558 | 136 |
| now | 1612, 1669 | 914, 888 | 888 / 891 / 894, 916 / 919 / 931 | 928, 899 | 586, 585 | 112 |

The highest single moment of the walk has not moved (October 1054 and 1141, now 1077 and 1199): it is garbage waiting for a
collection, and stays 400 MB under the loading's peak. Asking for collections in play could cost frames, so it was left.

What the numbers leave out: the graphics memory (`gpu` is counted at the WebGL calls; on an iPhone it belongs to another
process, but to the same phone); the software renderer's own memory (`driver`); Safari's own share, the pictures of the page
it keeps for the screen, and how iOS behaves when it runs short. Draw calls are skipped. A phone's own numbers will differ; the
order of the builds should not. Two runs of one build differ by up to 600 MB at the peak (when a collection happens to come)
and by some 90 MB on the walk.

**Where it went** (every page of WebKit's allocator copied out of the settled process and sorted by what is in it; V8's heap
snapshot for the owners):
- V8 needs 310 MB for the same game: 118 MB of objects, 189 MB of arrays. WebKit's process held 920.
- 415 MB of it were pages of small objects, of which its own collector calls 110 MB alive. It never moves objects, so a page
  stays as long as one of them lives, and the page count is set by the worst moment of the loading.
- The scripts' text was 20 MB (two bytes a letter as soon as one letter of a file is not Latin), and the physics engine was
  4 MB of letters in the main script, kept twice.
- The peak is garbage. The engine collects after new memory worth half of what it holds: 400 to 500 MB of it.

**What was done**
- `collect` (`src/gfx/collect.ts`): a collection is made due at every step of the loading. A page cannot ask for one, but an
  `ArrayBuffer` nobody writes to counts in full and takes no memory (a WebAssembly memory does not work for this).
  That alone gave 140 MB: emptied blocks go back only while the page is idle. So `clearUp` also rests 200 to 400 ms after the
  heavy steps (plan, far houses, street graph, landmark uploads, every half second of the first streets). **Not known:** whether iOS
  too gives such a buffer no real memory. Address 3 of `phone-check-2026-12.md` is there to tell.
- The city's plan makes a third less garbage (index loops for `map` and `slice` in the inner loops; the same plan to the last bit).
- `sound`: the sounds are made after the loading, not at its peak, and their worker goes when it is done.
- What waits for a first draw (levels of detail and far stand-ins of places never visited: 50 MB of arrays) goes to the GPU
  at the end of the loading; the upload draws with a plain stand-in material, which saved compiling 40 programs twice.
- Body maps at 1024 px and on the GPU at once; at most 20 body shapes kept (17 MB of maps, some of shapes).
- Built scripts in plain ASCII, the physics engine as a `.wasm` file (`vite.config.ts`).
- Building houses while walking makes a third less garbage (`bendGeometry`, `timberBox`, `MeshBuilder.append`).

**Ten minutes** (`--route long --minutes 10`, 5.4 km: the tour twice and out to the Aventine): the middle of each minute was
906, 909, 928, 895, 894, 903, 896, 900, 903, 892 MB, and 886 at the end. It does not climb.

**Not worth doing**
- Pooling the scratch arrays of a body build (item 1 of the play-time list below): bodies are now 45 MB of the 12 GB a minute of
  fast walking allocates.
- Fewer or smaller city cells on phones: all city batches together hold 19 MB on the Low tier.
- The 18 landmarks at the edge: `area` already leaves them out on phones.

## If phones still die
While loading (ranked by expected win):
1. **Upload each landmark batch as it is built, then free its arrays.** Done (`flush`, then `gens`: batches
   capped at 500k vertices are uploaded as they fill).
2. **Index the landmark batches.** Done (December): about 100 MB less GPU memory on phones.
3. **Pre-size the landmark batch capacity.** Done (presize, clamped to the generation cap).
4. **Start `loadRealBodies` after the city on phones.** Not done; bodies are about 65 MB live, and the
   measured peak difference was within noise.
5. **Load the priority-2 landmarks at low detail.** Done (`detail`).

At play time (the current crash), the next levers are:
1. (Not worth it any more, see December.) **Pool or reuse the scratch typed arrays of a body build** (morph, paint, assemble), or raise the morph LRU from 12
   entries (about 70 looks are live). JavaScriptCore probably doesn't free that garbage in time.
2. **Spread the street-sheet and polygon work** (`emitSheet`, `pointInPolygon`, about 100 MB a minute) over frames.
3. **Rapier's `computeColliderMovement` wrapper** allocates about 125 MB a minute.
4. **Bisect on the phone with `?lite=`** to see which flags matter, for example
   `?lite=proc,ktx,atlas,ground,flush,gens,detail` against `?lite=1`.

## Checklist on a real iPhone
The short one for December is `phone-check-2026-12.md`; `?diag=1` now says how the last visit ended.

1. `?scene=sandbox` (about 150 MB): if this fails, the cause is WebGL or an API, not memory.
2. `?scene=city` (close to the full game, with no player or UI): if this dies, the city content is the
   limit.
3. `/` (phone defaults), then `/?lite=0` to see whether the savers matter.
4. Safari's Web Inspector, from a Mac, shows the console and the memory timeline. After a crash, the
   next load's banner says so.
