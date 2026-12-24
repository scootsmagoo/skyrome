# Phone check, December 2026 (iPhone 15 Pro, Safari, after the new version is on the site)
Close the other tabs. Open each address in a new tab, in this order, and send a screenshot of the small panel at the top left. If a page goes blank or loads twice, wait: the panel's `LAST VISIT` line then says where it died.
1. `https://scootsmagoo.github.io/skyrome/?diag=1`: start a game and walk for 10 minutes, Forum, Subura, then the river. **Still alive: the phone problem is solved; stop here.**
2. If 1 says `DIED LOADING … at "<step>"`: loading takes too much at once, and the step's name says what to cut. If it says `DIED IN PLAY after N s`: loading fits, and playing fills the memory. `WEBGL CONTEXT LOST` means the graphics memory, not the page's.
3. Only if 1 died: `https://scootsmagoo.github.io/skyrome/?diag=1&lite=proc,ktx,atlas,ground,flush,gens,bodies,rapier,detail,area,sound` (without the new way of clearing up while loading). Gets further than 1: that trick is wrong for a real iPhone and must go.
4. `https://scootsmagoo.github.io/skyrome/?diag=1&npcs=0` (no people), 5 minutes of walking. Lives where 1 died: the people are what is too much.
5. `https://scootsmagoo.github.io/skyrome/?diag=1&city=0` (monuments only, no houses). Lives where 1 and 4 died: the houses and streets are.
6. `https://scootsmagoo.github.io/skyrome/?diag=1&lite=0` (all phone savings off). Lives too: we saved more than we had to, and phones can get better pictures. Dies: the savings are needed; that is expected.
7. `https://scootsmagoo.github.io/skyrome/?diag=1&scene=sandbox` (an empty test yard). If even this dies, it is not memory but something Safari does not support: send the red lines of the panel.
