/**
 * The table behind "does a blow feel right" (scripts/fight-lab.mjs runs it when no --run is given):
 * for the player's light and power attack and a foe's, in 60 Hz frames: key press to the first motion of the weapon,
 * to the swing's sound, to the hit; frames the world stands still; free to act again; how far the target is
 * pushed. Then the mean and worst frame of a four-man fight.
 *
 *   node scripts/fight-lab.mjs [--enemy grassator] [--kit 0] [--pweapon gladius] [--pshield none] [--fps 1]
 */
export default async ({ open, log, args }) => {
  const q = (o) => 'scene=arena&crowd=0&audio=0&' + o;
  if (args.fps !== '1') {
    const { lab, page } = await open(q(`enemy=${args.enemy ?? 'grassator'}&kit=${args.kit ?? 0}&noai=1&foegod=1&pshield=${args.pshield ?? 'none'}&pweapon=${args.pweapon ?? 'gladius'}`));
    const run = (name, who, act, n = 110) =>
      lab(`(L, g, core) => {
        const f = core.list.find((c) => !c.isPlayer), p = core.player;
        f.yieldedOnce = true; f.stun = null; f.action = null; if (f.profile) f.profile.fleeAt = 0;
        f.guardWanted = false; f.target = p; f.poise.current = f.poise.max; f.poise.immune = 0;
        p.vitals.set('health', p.vitals.health.max); p.vitals.set('stamina', 100);
        L.place(f, 1.6); g.combat.setLock(f); L.step(80, false);
        L.events.length = 0; L.trace.length = 0; L.f0 = L.frame;
        L.step(1); const rest = L.trace[0].who[${who}];
        for (let i = 1; i < ${n}; i++) { ${act} L.step(1); }
        const at = (t) => t.f - L.f0, me = (t) => t.who[${who}], you = (t) => t.who[${1 - who}];
        const local = (s) => [s.tip[0] - s.x, s.tip[1], s.tip[2] - s.z];
        const r0 = local(rest);
        const moved = L.trace.find((t) => { const a = local(me(t)); return Math.hypot(a[0] - r0[0], a[1] - r0[1], a[2] - r0[2]) > 0.06; });
        const hit = L.events.find((e) => e.k === 'combat:hit'), sfx = L.events.filter((e) => e.k === 'sfx');
        const hf = hit ? hit.f - L.f0 : null;
        const before = L.trace.find((t) => at(t) === hf - 1);
        const free = L.trace.find((t) => hf && at(t) > hf && !me(t).act);
        const last = L.trace[L.trace.length - 1];
        return { name: ${JSON.stringify(name)}, press: 1, motion: moved && at(moved), sounds: sfx.slice(0, 4).map((e) => e.id + '@' + (e.f - L.f0)).join(' '), hit: hf, damage: hit?.d, still: L.trace.filter((t) => t.ts < 0.5).length, free: free && at(free), pushed: before && +Math.hypot(you(last).x - you(before).x, you(last).z - you(before).z).toFixed(2) };
      }`);
    const T = (a, b) => `if (i === ${a}) L.key('KeyF', true); if (i === ${b}) L.key('KeyF', false);`;
    for (const r of [await run('you: light', 0, T(1, 7)), await run('you: power', 0, T(1, 38)), await run('foe: light', 1, "if (i === 1) core.startAttack(f, 'light');"), await run('foe: power', 1, "if (i === 1) core.startAttack(f, 'power');")]) log(JSON.stringify(r));
    await page.close();
  }
  const { lab } = await open(q('enemy=grassator&count=4&god=1&foegod=1&pshield=none&pweapon=gladius'));
  const cost = await lab(`(L, g, core) => {
    // Once round first: three.js compiles a material's shader the first time it is in view (15-37 ms a frame), which
    // the city does behind its loading screen (gfx/prewarm.ts) and this bare arena does not.
    for (let k = 0; k < 8; k++) { g.player.yaw += Math.PI / 4; L.step(3, false); }
    L.step(120, false);
    const sys = g.combat, t = [], c = [], info = [];
    const u = sys.update.bind(sys), x = sys.fixedUpdate?.bind(sys); let own = 0;
    const timed = (fn) => (...a) => { const s = performance.now(); fn(...a); own += performance.now() - s; };
    sys.update = timed(u); if (x) sys.fixedUpdate = timed(x);
    const rnd = g.renderer?.renderer ?? g.renderer;
    for (let i = 0; i < 900; i++) {
      if (i % 24 === 0) L.key('KeyF', true); if (i % 24 === 6) L.key('KeyF', false);
      own = 0; const s = performance.now(); g.stepFrames(1); t.push(performance.now() - s); c.push(own);
      if (rnd?.info) info.push(rnd.info.render.calls);
    }
    const st = (a) => { const b = [...a].sort((m, n) => m - n); return { mean: +(a.reduce((m, n) => m + n, 0) / a.length).toFixed(2), p95: +b[Math.floor(b.length * 0.95)].toFixed(2), worst: +b[b.length - 1].toFixed(2) }; };
    return { frame: st(t), combatOnly: st(c), draws: info.length ? st(info) : null };
  }`);
  log('four men, CPU ms a frame', JSON.stringify(cost));
};
