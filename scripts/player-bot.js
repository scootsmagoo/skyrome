/**
 * A player for Chapters 5 to 7 (docs/STORY.md), run IN THE PAGE by scripts/play-through.mjs from `?part=stairs`.
 * Unlike the golden-path bot it can be hurt and die: it walks by the route the game draws, looks at a thing until its
 * prompt is up and presses Use, taps the answers, and fights with attack, block and dodge. With `touch` everything
 * goes through the on-screen controls: pointer events at screen positions, sent to whatever is really there.
 *
 * What it does next is a list of steps, each with its own `when`; what a player would find unclear is kept in
 * `window.__pb.unclear`: no marker, a marker somewhere else than the thing, a prompt that will not come up, a way that
 * jams. `style` 'a' and 'b' take different ways through the same chapters.
 */
(() => {
  const game = window.__skyrome.game;
  const O = window.__pbOpts ?? {};
  const B = O.style === 'b';
  const p = game.player;
  const Q5 = 'mq-05-tabula';
  const Q6 = 'mq-06-sacculus';
  const Q7 = 'mq-07-aurum';
  const L = (window.__pb = { t0: performance.now(), events: [], unclear: [], errors: [], deaths: [], fights: [], chapters: {}, walked: 0, words: 0, step: '', done: false, shots: [], taken: [] });
  const now = () => performance.now();
  const at = () => +((now() - L.t0) / 1000).toFixed(1);
  const pos = () => [p.position.x, p.position.y, p.position.z].map((v) => +v.toFixed(1));
  const log = (...a) => L.events.push([at(), ...a]);
  const unclear = (kind, detail) => {
    const key = `${L.step}/${kind}/${detail}`;
    if (L.unclear.some((u) => u.key === key)) return;
    L.unclear.push({ key, t: at(), step: L.step, kind, detail, pos: pos(), cell: cell(), hud: hud() });
    log('UNCLEAR', L.step, kind, detail, `at ${pos()}`);
    L.shots.push(`unclear-${kind.replace(/\W+/g, '-')}`);
  };
  const cell = () => game.interiors?.current?.() ?? null;
  const S = (q) => game.quests.status(q)?.stage ?? '';
  const running = (q) => !!game.quests.status(q)?.running;
  const completed = (q) => !!game.quests.status(q)?.completed;
  const F = (f) => game.quests.flags.get(f);
  const V = (q) => game.quests.state(q)?.vars ?? {};
  const has = (id) => (game.player.inventory?.count?.(id) ?? 0) > 0;
  const hour = () => game.time.hour;
  const hud = () => {
    for (const q of [Q5, Q6, Q7]) {
      if (!running(q)) continue;
      const open = game.quests.objectives(q).filter((o) => o.active && !o.done);
      const o = open.find((x) => !x.optional) ?? open[0];
      if (o) return o.text;
    }
    return null;
  };

  // ------------------------------------------------------------------ hands

  const W = () => window.innerWidth;
  const H = () => window.innerHeight;
  const fingers = new Map();
  let nextFinger = 100;
  const pointer = (type, f, x, y, el) => {
    f.x = x;
    f.y = y;
    el.dispatchEvent(new PointerEvent(type, { pointerId: f.id, pointerType: 'touch', isPrimary: false, clientX: x, clientY: y, bubbles: true, cancelable: true, buttons: type === 'pointerup' ? 0 : 1 }));
  };
  const down = (name, x, y) => {
    const el = document.elementFromPoint(x, y);
    // (a thumb put down on the black of a fade is lifted and put down again)
    if (!el || fingers.has(name) || !el.closest('.touch-root')) return null;
    const f = { id: nextFinger++, el, x, y };
    fingers.set(name, f);
    pointer('pointerdown', f, x, y, el);
    return f;
  };
  const move = (name, x, y) => {
    const f = fingers.get(name);
    if (f) pointer('pointermove', f, x, y, f.el);
  };
  const up = (name) => {
    const f = fingers.get(name);
    if (!f) return;
    fingers.delete(name);
    pointer('pointerup', f, f.x, f.y, f.el);
  };
  const BUTTON = { KeyE: 'interact', KeyF: 'attack', KeyQ: 'block', KeyC: 'sneak', KeyR: 'ready', ShiftLeft: 'sprint', AltLeft: 'dodge' };
  /** The middle of an on-screen button; unclear when something else lies over it. */
  const buttonAt = (id) => {
    const el = document.querySelector(`.touch-${id}`);
    const r = el?.getBoundingClientRect();
    if (!r?.width) return null;
    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    const hit = document.elementFromPoint(x, y);
    if (!hit || !(el === hit || el.contains(hit))) return hit?.className ? unclear('button covered', `${id} by .${hit.className}`) : null;
    return { x, y };
  };
  const keys = new Set();
  const hold = (code, on) => {
    if (on === keys.has(code)) return;
    if (O.touch) {
      if (on) {
        const b = buttonAt(BUTTON[code]);
        if (!b || !down(code, b.x, b.y)) return;
      } else up(code);
    } else game.input.simulate(code, on);
    if (on) keys.add(code);
    else keys.delete(code);
  };
  const tap = (code) => {
    if (keys.has(code)) return;
    hold(code, true);
    setTimeout(() => hold(code, false), 90);
  };
  /** Forward (1), back (-1), sideways: the stick, or the keys. */
  const go = (fwd, side = 0) => {
    if (!O.touch) {
      hold('KeyW', fwd > 0);
      hold('KeyS', fwd < 0);
      hold('KeyD', side > 0);
      hold('KeyA', side < 0);
      return;
    }
    if (!fwd && !side) return void up('stick');
    const cx = W() * 0.22;
    const cy = H() - 120;
    if (!fingers.has('stick') && !down('stick', cx, cy)) return;
    move('stick', fingers.get('stick') ? cx + side * 60 : cx, cy - fwd * 60);
  };
  const still = () => (go(0), hold('ShiftLeft', false));
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  /** Turn toward a point, as fast as a hand does (about 400 degrees a second). */
  const look = (t, dt = 0.05) => {
    const ey = p.position.y + 1.6;
    const yaw = Math.atan2(-(t.x - p.position.x), -(t.z - p.position.z));
    const d = Math.hypot(t.x - p.position.x, t.z - p.position.z);
    const pitch = Math.max(-0.9, Math.min(0.5, Math.atan2((t.y ?? ey - 0.3) - ey, d + 1.8)));
    const cap = 7 * dt;
    const dy = Math.max(-cap, Math.min(cap, wrap(yaw - p.yaw)));
    const dp = Math.max(-cap, Math.min(cap, pitch - p.pitch));
    if (!O.touch) {
      p.yaw += dy;
      p.pitch += dp;
    } else if (Math.abs(dy) + Math.abs(dp) > 0.02) {
      // (0.0062 rad a pixel; a drag that runs off the side lifts the thumb and begins again)
      const f = fingers.get('look');
      if (!f) down('look', W() * 0.6, H() * 0.32);
      else {
        const x = f.x - dy / 0.0062;
        const y = f.y - dp / 0.0062;
        if (x < 20 || x > W() - 20 || y < 90 || y > H() * 0.6) up('look');
        else move('look', x, y);
      }
    } else up('look');
    return Math.abs(wrap(yaw - p.yaw));
  };
  /** "You have died. Load your latest save?" */
  const loadButton = () => [...document.querySelectorAll('button')].find((b) => /Load$/.test(b.textContent.trim()) && b.getClientRects().length);
  /** Click or tap an element where it is on the screen. */
  const press = (el, what) => {
    el.scrollIntoView?.({ block: 'nearest' });
    const r = el.getBoundingClientRect();
    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    const hit = document.elementFromPoint(x, y);
    if (!hit || !(hit === el || el.contains(hit) || hit.contains(el))) unclear('covered on screen', `${what} by .${hit?.className ?? 'nothing'}`);
    if (O.touch && r.height < 24) unclear('small target', `${what} ${Math.round(r.width)}x${Math.round(r.height)}`);
    (hit && el.contains(hit) ? hit : el).dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: x, clientY: y }));
  };

  // ------------------------------------------------------------------ feet

  const flat = (a) => Math.hypot(a.x - p.position.x, a.z - p.position.z);
  let goal = null;
  const Route = game.questRoute.constructor;
  const route = new Route(game, () => goal);
  let jam = { x: 1e6, z: 0, t: now(), n: 0, cell: null, px: 0, pz: 0 };
  let dodgeSide = 1;
  let unstuckUntil = 0;
  let lastPos = p.position.clone();
  let noWay = null;
  let far = { key: '', best: 0, t: 0 };
  /** Walk toward `to` (world, in any cell) by the game's own route. True once within `stop` of it, on its floor. */
  function walk(key, to, stop = 2, opts = {}) {
    if (!to) return false;
    goal = { key, x: to.x, y: to.y ?? p.position.y, z: to.z, target: opts.target };
    route.update(0.05);
    const toCell = opts.cell !== undefined ? opts.cell : (game.interiors?.cellAt?.(goal) ?? null);
    const same = toCell === cell();
    if (same && flat(goal) < stop && Math.abs(goal.y - p.position.y) < 2.4) {
      still();
      return true;
    }
    const leg = route.legs[0];
    let next = goal;
    let end = false;
    if (leg?.line?.n) {
      noWay = null;
      const line = leg.line;
      let acc = 0;
      next = { x: line.x(line.n - 1), z: line.z(line.n - 1) };
      end = true;
      for (let i = 1; i < line.n; i++) {
        acc += Math.hypot(line.x(i) - line.x(i - 1), line.z(i) - line.z(i - 1));
        if (acc > route.along + (cell() ? 0.7 : 1.6)) {
          next = { x: line.x(i), z: line.z(i) };
          end = i === line.n - 1;
          break;
        }
      }
    } else if (!same) {
      noWay ??= now();
      if (now() - noWay > 4000) (noWay = null), unclear('no way drawn', `${key} (${route.status})`);
    }
    // At a door on the way: use it.
    if (leg?.door && end && flat(next) < 2.2) {
      const link = route.doors().find((d) => d.id === leg.door);
      const it = [...game.interactions.items].find((i) => i.id === leg.door) ?? nearestItem(link?.at, leg.door.startsWith('into:') ? 2.6 : 1.2);
      if (it) return use(it), false;
    }
    // Moving, and no nearer for half a minute: the line on the ground leads nowhere.
    const left = flat(goal);
    if (far.key !== key || left < far.best - 2) far = { key, best: left, t: now() };
    else if (now() - far.t > 30000) (far.t = now()), unclear('no nearer', `${key}, ${left.toFixed(0)} m to go (${route.status})`);
    if (Math.hypot(p.position.x - jam.x, p.position.z - jam.z) > 5 || jam.cell !== cell()) jam = { x: p.position.x, z: p.position.z, t: now(), n: 0, cell: cell(), px: p.position.x, pz: p.position.z };
    if (now() < unstuckUntil) {
      // Round it: off to one side of the way, then the other, a little further each time.
      const a = Math.atan2(next.x - p.position.x, next.z - p.position.z) + dodgeSide * Math.min(2.4, 1.2 + jam.n * 0.15);
      look({ x: p.position.x + Math.sin(a) * 4, z: p.position.z + Math.cos(a) * 4 });
      go(1);
      jam.t = now();
      return false;
    }
    look({ x: next.x, z: next.z });
    const off = Math.abs(wrap(Math.atan2(-(next.x - p.position.x), -(next.z - p.position.z)) - p.yaw));
    go(off < 1.1 ? 1 : 0);
    hold('ShiftLeft', !opts.slow && off < 0.4 && !cell() && flat(goal) > 14);
    if (Math.hypot(p.position.x - jam.px, p.position.z - jam.pz) > 0.8) (jam.px = p.position.x), (jam.pz = p.position.z), (jam.t = now());
    else if (now() - jam.t > 2200) {
      jam.n++;
      dodgeSide = -dodgeSide;
      unstuckUntil = now() + 700 + 250 * jam.n;
      jam.t = now();
      if (jam.n === 3) unclear('jammed', `${key}, next ${next.x.toFixed(1)},${next.z.toFixed(1)}, ${flat(goal).toFixed(0)} m to go`);
      if (jam.n > 10) {
        const g = cell() ? next : (game.population?.nav?.snap?.(next.x, next.z, 8) ?? next);
        log('teleport', key);
        L.teleports = (L.teleports ?? 0) + 1;
        p.teleport({ x: g.x, y: (cell() ? p.position.y : (game.heightmap?.heightAt(g.x, g.z) ?? p.position.y)) + 0.4, z: g.z });
        jam.x = 1e6;
      }
    }
    return false;
  }
  const items = () => [...game.interactions.items].filter((i) => (!i.enabled || i.enabled()) && i.position().y > -1000);
  const find = (re) => items().filter((i) => re.test(i.id)).sort((a, b) => flat(a.position()) - flat(b.position()))[0] ?? null;
  // (a door, not the man who stands before it)
  const nearestItem = (v, r) => (v ? (items().filter((i) => !/^npc:/.test(i.id) && Math.hypot(i.position().x - v.x, i.position().z - v.z) < r)[0] ?? null) : null);

  let aim = { id: '', since: 0, pressed: 0, n: 0 };
  /** Look at it until its prompt is up, then press Use. */
  function use(it) {
    const ip = it.position();
    if (aim.id !== it.id || now() - aim.last > 600) aim = { id: it.id, since: now(), pressed: 0, n: 0 };
    aim.last = now();
    still();
    // (just used: a door fades, a talk opens)
    if (aim.pressed && now() - aim.pressed < 1400) return true;
    look(ip);
    if (game.interactions.focus === it) {
      aim.pressed = now();
      aim.since = now();
      aim.n++;
      log('use', it.label(), it.verb());
      tap('KeyE');
      if (aim.n === 5) unclear('used five times, nothing', it.id);
      return true;
    }
    const waited = now() - aim.since;
    if (waited > 2500 && waited < 6000) go(flat(ip) > 1.2 ? 1 : -1);
    if (waited > 6000) go(0, Math.sin(now() / 700) > 0 ? 1 : -1);
    if (waited > 9000) {
      unclear('prompt will not come up', `${it.id} at ${flat(ip).toFixed(1)} m, prompt is ${game.interactions.focus?.id ?? 'none'}`);
      aim.since = now();
      it.interact(game);
      log('used by hand', it.id);
    }
    return true;
  }
  /** Walk to an interactable and use it. False when there is none. */
  const goUse = (re, opts = {}) => {
    const it = find(re);
    if (!it) return false;
    const ip = it.position();
    const c = game.interiors?.cellAt?.(ip) ?? null;
    if (walk(`use:${it.id}`, { x: ip.x, y: ip.y - 0.8, z: ip.z }, opts.stop ?? Math.min(1.9, (it.reach ?? 3) - 0.4), { cell: c, ...opts })) use(it);
    return true;
  };
  /** Walk to somebody and speak to them; `where` is a place to go when they are not about yet. */
  const goTalk = (npc, where) => {
    const a = game.actors?.get?.(npc);
    const t = a?.position ?? game.quests.resolveTarget(where ?? { kind: 'npc', id: npc });
    if (!t) return void (still(), unclear('nobody to find', npc));
    if (!walk(`talk:${npc}`, t, 2.1, { cell: game.interiors?.cellAt?.(t) ?? null })) return;
    const it = items().find((i) => i.id === `npc:${npc}`);
    if (it) use(it);
    else if (now() - (L.noNpc ?? 0) > 8000) (L.noNpc = now()), unclear('not at the marker', npc);
  };
  const goPlace = (target, stop = 2) => {
    const t = game.quests.resolveTarget(target);
    if (!t) return unclear('marker unresolved', JSON.stringify(target)), false;
    return walk(`place:${target.id}`, t, stop, { target });
  };

  // ------------------------------------------------------------------ mouth

  /** What to answer, in order of liking; what is not listed is asked once, then goodbye. */
  const SAY = {
    'mq05-capito': ['I live here', 'Who was the other', 'you told him', 'Where’s the note', 'What did he say', 'Ones you can spare', B ? 'The stairs' : 'coming to kill me', 'Up the stairs', B ? 'and shout' : 'say anything', 'Anything. Loud', 'Not even that'],
    'mq05-lodger': [B ? 'Ssh' : 'Festus is dead', 'to kill me', 'Now.', B ? 'Get under the bed' : 'in the bed', 'Leave your boots', 'Don’t move the box'],
    'mq05-after': ['Somebody told him', 'He’s from Brundisium', 'see to the floor'],
    'mq05-list': ['What does it say', 'man with the fish', 'What have they said', 'I know what the pig is', 'It’s a pig', 'That’s mine', 'Rufa gave it', 'for the roof', 'Where did you get it', 'Who by'],
    'npc-custos-peregrinus': ['one sock', 'It’s mine', 'when it’s been moved'],
    'npc-pudens': ['Give him the knife', 'front of the whole Forum', 'Caesar was for later', 'What do you want me for', 'All right', ...(O.seven ? [] : ['The money']), 'What do I say', 'Tell him', 'agreed to', 'Hold that end', 'Go on', 'I don’t know', 'I’ll pay it', 'Is it over', 'Where it comes from', 'Who’s had my bag', 'Can I see the slip', 'the Lion', 'Mardonius.', 'You told two', 'What did you think', '(Take one.)'],
    'npc-horrearius': ['What other one', 'Lift what', 'Where do you want them', 'likes it at the gate', 'He thinks that you like', 'He’s very well', 'Who has the bays', 'I’ll carry'],
    'mq06-foreman': ['another job', 'A hundred', 'It was a rat', 'big rat'],
    'npc-baiulus-alter': B ? ['What’s in it', 'Where have you been', 'He waits at the gate', 'I’m the other one'] : ['Don’t let me stop you'],
    'mq06-caught': ['horse', 'Ten'],
    'npc-euhodus': ['Show him the Dacian arrow', 'I’ll take three hundred', 'same as he had', 'You want me to buy', 'Ten', 'In a centurion', 'Who did you sell'],
    'npc-hermogenes': ['the sack on the scale', 'drachm', 'What others', 'going to see him'],
    'mq06-heads': [B ? 'I’m a customer' : 'lampstands'],
    'npc-avitus': ['stand by the wall', 'Take it', 'You. I’ve come', 'I’ve come from Pudens', 'two hundred knives', 'four thousand', 'take the eleven', 'You’re coming', 'under arrest', 'Treason', 'It isn’t a market', 'False measure'],
    'mq06-papers': ['Read it again', 'Leave the page'],
    'npc-malchus': ['Nobody', 'What’s pepper', 'seven everywhere', 'Work out', 'Who does your stars', '“Nails, forty', 'Rufa.', 'drachm', 'dead man’s sock'],
    'npc-asclepiodotus': ['Yes.', 'about the pig', 'Can I see', 'only a pig'],
    'npc-gemellus': ['meant to be', 'Thank you'],
    'mq07-supper': ['It’s chickens', 'What did Festus lend', 'What are you doing here', 'Eat your beans', 'chickens'],
    'mq07-lamp': ['under Mardonius', 'one of the six', 'ring of oil'],
    'npc-cassius-ursus': ['don’t want the baths', 'Help him with the lamps', 'Which of your Lions'],
    'mq07-eye': [B ? 'Look at the new one' : 'Look at Mardonius', B ? 'Cover the right' : 'Cover the left'],
    'npc-mardonius': ['Take it', '“Three, I heard', 'which gate', 'You carried him', 'Who told you', 'Get up', 'No.'],
    'mq07-home': ['He was the one who', 'Festus’s gate'],
  };
  const said = new Set();
  let sayT = 0;
  let lastNode = '';
  let answer = null;
  let posed = 0;
  const shown = new Set();
  function speak() {
    const v = game.dialogue.view;
    if (!v || now() - sayT < 450) return;
    sayT = now();
    const node = `${v.dialogueId}/${v.nodeId}`;
    if (node !== lastNode) {
      lastNode = node;
      L.words += `${v.text} ${v.choices.map((c) => c.text).join(' ')}`.split(/\s+/).length;
      (L.talk ??= []).push(node);
      answer = null;
      // --talk: a picture of every line of these conversations, once the camera has cut and the face has come up.
      posed = O.talk && new RegExp(O.talk).test(v.dialogueId) ? now() : 0;
    }
    if (posed) {
      if (now() - posed < 2600) return;
      const name = `talk-${node.replace('/', '-')}`;
      if (!shown.has(name)) return void (shown.add(name), L.shots.push(name));
      if (!L.taken.includes(name)) return;
      // (standing for a picture is not play)
      L.t0 += now() - posed;
      posed = 0;
    }
    // Somebody in the street who was in the way: excuse me.
    if (v.dialogueId === 'citizens') return void game.dialogue.end();
    if (!v.choices.length) {
      const c = document.querySelector('.dlg-continue');
      if (c && c.getClientRects().length) press(c, 'Continue');
      else game.dialogue.advance();
      return;
    }
    const open = v.choices.map((c, i) => ({ c, i, k: `${node}#${c.text.slice(0, 30)}` })).filter((x) => x.c.enabled !== false);
    // The answer given and nothing come of it: the same one again.
    let pick = answer && open.find((x) => x.k === answer.k);
    if (pick && ++answer.n === 5) unclear('an answer that does not take', pick.k);
    if (!pick) for (const s of SAY[v.dialogueId] ?? []) if ((pick = open.find((x) => x.c.text.includes(s) && !said.has(x.k)))) break;
    pick ??= open.find((x) => !said.has(x.k) && !x.c.end && !x.c.exit && !/goodbye|nothing|not today|never mind|no, thank/i.test(x.c.text));
    pick ??= open[open.length - 1];
    if (!pick) return void game.dialogue.end();
    const els = document.querySelectorAll('.dlg-choice');
    const el = els[pick.i];
    // (the answers come up when the line has been written out: a press finishes it)
    if (!el || !el.getClientRects().length) return void document.querySelector('.dlg-line')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    if (answer?.k !== pick.k) log('say', v.dialogueId, pick.c.text.slice(0, 60)), (answer = { k: pick.k, n: 1 });
    said.add(pick.k);
    press(el, `answer ${pick.i + 1}`);
  }

  // ------------------------------------------------------------------ blows

  let fight = null;
  let react = { a: null, at: 0, how: '' };
  let swingT = 0;
  function foes() {
    const core = game.combat?.core;
    const pc = game.combat?.playerC;
    if (!core || !pc) return [];
    return core.list.filter((c) => c !== pc && c.status === 'active' && !String(c.team ?? '').startsWith('spared') && c.target === pc && flat(c.position) < 14 && Math.abs(c.position.y - p.position.y) < 1.8);
  }
  const hp = (c) => Math.round(c.vitals.health.current);
  function blows(list, dt) {
    const pc = game.combat.playerC;
    const core = game.combat.core;
    const t = list.sort((a, b) => flat(a.position) - flat(b.position))[0];
    if (!fight) {
      fight = { step: L.step, t: at(), hp: hp(pc), foes: new Set() };
      log('fight', list.map((c) => c.id).join(','));
      L.shots.push('fight');
    }
    list.forEach((c) => fight.foes.add(c.id));
    look({ x: t.position.x, y: t.position.y + 1.2, z: t.position.z }, dt * 1.4);
    hold('ShiftLeft', false);
    const d = flat(t.position);
    // A blow is on its way: a person sees two of three, a quarter of a second late, and puts something in front of it.
    const a = list.map((c) => c.action).find((x) => x && x.hitAt !== undefined && !x.resolved && x.hitAt > core.now);
    if (a && d < 3.4) {
      if (react.a !== a) react = { a, at: core.now + 0.18 + Math.random() * 0.12, how: Math.random() < 0.68 ? (a.unblockable ? 'dodge' : 'block') : 'miss' };
      if (core.now >= react.at && react.how === 'dodge') (react.how = 'done'), go(-1), tap('AltLeft');
      if (core.now >= react.at && react.how === 'block') hold('KeyQ', true), go(0);
      if (react.how !== 'miss') return;
    } else hold('KeyQ', false);
    go(d > 2 ? 1 : d < 0.9 ? -1 : 0);
    if (!pc.drawn && now() - swingT > 900) return (swingT = now()), tap('KeyR');
    if (d < 2.5 && now() - swingT > 430) (swingT = now()), tap('KeyF');
    if (pc.entangled?.(core.now)) tap('KeyE');
    // Half a minute and still at it: say how it stands.
    if (at() - (fight.told ?? fight.t) > 30) {
      fight.told = at();
      unclear('long fight', '');
      log('still fighting', list.map((c) => `${c.id} ${flat(c.position).toFixed(1)} m hp ${hp(c)} ${c.action?.kind ?? c.state ?? ''}`).join('; '), `me hp ${hp(pc)} st ${Math.round(pc.vitals.stamina?.current ?? -1)} drawn ${pc.drawn} keys ${[...keys]} fingers ${[...fingers.keys()]}`);
    }
  }
  function fightOver() {
    const pc = game.combat.playerC;
    hold('KeyQ', false);
    const f = { step: fight.step, foes: [...fight.foes], seconds: +(at() - fight.t).toFixed(1), from: fight.hp, to: hp(pc), max: Math.round(pc.vitals.health.max) };
    L.fights.push(f);
    log('fight over', JSON.stringify(f));
    fight = null;
    still();
  }
  /** The yield panel (CombatSystem.openYieldChoice): arrest them if that is offered, else spare. */
  let panelT = 0;
  function yieldPanel(top) {
    if (now() - panelT < 700) return;
    panelT = now();
    const v = top.view;
    if (v.ended) return void game.ui.close(top);
    if (!v.choices.length) return void v.advance?.();
    const i = [/arrest|bind|take|custod|quietly/i, /spare|mitte|let/i, /./].map((re) => v.choices.findIndex((c) => !c.disabled && re.test(c.text))).find((k) => k >= 0) ?? 0;
    const els = document.querySelectorAll('.dlg-choice');
    log('decide', v.choices[i]?.text);
    if (els[i]?.getClientRects().length) press(els[i], `decision ${i + 1}`);
    else v.choose(i);
  }

  // ------------------------------------------------------------------ steps

  let waitT = 0;
  /** Wait until an hour, by the dialog a player opens. */
  const waitTill = (h) => {
    still();
    if (now() - waitT < 2500) return;
    waitT = now();
    if (O.touch) {
      const b = buttonAt('wait');
      if (!b) return unclear('no way to wait', 'touch');
      down('wait', b.x, b.y);
      up('wait');
    } else window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyT', key: 't', bubbles: true })), window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyT', key: 't', bubbles: true }));
    const hours = Math.max(1, Math.ceil((h - hour() + 24) % 24));
    setTimeout(() => {
      if (game.ui.top?.id !== 'wait') {
        log('wait refused', game.ui.top?.id ?? 'no dialog');
        return;
      }
      log('wait', `${hours} h from ${hour().toFixed(1)}`);
      game.ui.top.set(hours);
      press(document.querySelector('.wt-btns .sr-btn-primary'), 'Wait');
    }, 500);
  };
  const day = () => hour() >= 6.5 && hour() < 17;
  const dark = () => hour() >= 20 || hour() < 3;
  const proven = (id) => F(`board:${id}`) === true;
  const STAIR = 'gen:scala-mariorum';
  const inStair = () => cell() === STAIR;
  const phase = () => V(Q5).nightPhase;
  const set = (k) => V(Q5)[k] === true;
  const carrying = () => has('quest-saccus-frumenti');
  const HEAVY = [false, true, false, true, true];
  const crouch = (on) => {
    if (!!p.sneaking === on || now() - (L.crouchT ?? 0) < 700) return;
    L.crouchT = now();
    tap('KeyC');
  };
  /** Keep some way behind him; stand when he stands. */
  const behind = (npc, far) => {
    const a = game.actors?.get?.(npc);
    if (!a) return void still();
    const d = flat(a.position);
    if (d > far) walk(`behind:${npc}`, a.position, far, { slow: d < far + 9, cell: null });
    else still(), look(a.position);
  };

  const STEPS = [
    // -------------------------------------------------------------- Chapter 5
    ['5 to bed', () => S(Q5) === 'summons' && !V(Q5).nightOver, () => void (goUse(/mq05-stairs/) || unclear('no stairs to go up', ''))],
    ['5 set the stairs', () => S(Q5) === 'night' && phase() === 'set' && inStair() && (B ? !set('setBeans') || !set('setPot') : !set('setLamps') || !set('setBeans') || !set('setPot')), () => {
      const re = !B && !set('setLamps') ? /mq05-lamps/ : !set('setBeans') ? /mq05-beans/ : /mq05-pot/;
      goUse(re);
    }],
    ['5 put out the light', () => S(Q5) === 'night' && phase() === 'set', () => void goUse(inStair() ? /mq05-light/ : /mq05-stairs/)],
    ['5 put it back', () => S(Q5) === 'night' && phase() === 'second' && !!find(/mq05-(lamps|beans|pot)$/), () => void goUse(/mq05-(lamps|beans|pot)$/)],
    ['5 wait in the dark', () => S(Q5) === 'night' && ['first', 'meet', 'second', 'killer'].includes(phase()), () => {
      const w = game.interiors.toWorld(STAIR, { x: 3.4, y: 3.23, z: 10.2 });
      const door = game.interiors.toWorld(STAIR, { x: 1.2, y: 4.2, z: 9.1 });
      if (w && walk('dark', w, 0.8, { cell: STAIR })) look(door);
    }],
    ['5 search him', () => S(Q5) === 'search', () => void (goUse(/^body:npc-sicarius/) || still())],
    ['5 back to bed', () => S(Q5) === 'gate' && !F('mq05-camp-open'), () => void (goUse(inStair() ? /mq05-bed/ : /mq05-stairs/) || waitTill(6))],
    ['5 the gate', () => S(Q5) === 'gate', () => goTalk('npc-custos-peregrinus')],
    ['5 by day, followed', () => S(Q5) === 'followed' || (S(Q5) === 'summons' && V(Q5).nightOver), () => (hour() < 5.5 || hour() > 19 ? waitTill(6) : goPlace({ kind: 'location', id: 'peregrina-gate-front' }))],
    ['5 Pudens', () => S(Q5) === 'pudens', () => goTalk('npc-pudens')],
    ['5 the board', () => S(Q5) === 'board', () => {
      // (Pudens stands before it: a player who gets his prompt instead speaks to him)
      if (flat(find(/mq05-board/)?.position() ?? p.position) < 2.4 && game.interactions.focus?.id === 'npc:npc-pudens' && now() - aim.since > 1500) return goTalk('npc-pudens');
      goUse(/mq05-board/);
    }],
    // -------------------------------------------------------------- Chapter 6
    ['6 the lead', () => !O.seven && completed(Q5) && !running(Q6) && !completed(Q6), () => goTalk('npc-pudens')],
    ['6 the keeper', () => S(Q6) === 'lead' || (S(Q6) === 'names' && !F('mq06-porter')), () => (day() ? goTalk('npc-horrearius') : waitTill(8))],
    ['6 the sacks', () => F('mq06-porter') === 'hired', () => {
      const n = Number(V(Q6).sacksIn ?? 0);
      // Style a drops the first heavy one, and learns; style b never does.
      crouch(carrying() && HEAVY[n] && !B && Number(V(Q6).sackDrops ?? 0) > 0);
      goUse(carrying() ? /mq06-put/ : find(/mq06-fallen/) ? /mq06-fallen/ : /mq06-pile/, { slow: carrying() });
    }],
    ['6 upright again', () => !!p.sneaking && !carrying() && !currentRite(), () => crouch(false)],
    ['6 the sack is his', () => running(Q6) && V(Q6).other === 'bag', () => void (B ? goTalk('npc-hermogenes') : goUse(/mq06-scales/) || goPlace({ kind: 'location', id: 'tabernae-aemiliae' }))],
    ['6 the other porter', () => S(Q6) === 'names' && ['off', 'known'].includes(V(Q6).other), () => behind('npc-baiulus-alter', B && V(Q6).other === 'off' ? 2 : 15)],
    ['6 what is in the sacks', () => S(Q6) === 'names' && !proven('pinarius-avitus') && F('mq06-bay-open'), () => void goUse(/mq06-sacks/)],
    ['6 Euhodus', () => S(Q6) === 'names' && !proven('euhodus'), () => {
      if (!day()) return waitTill(8);
      if (B) return goTalk('npc-euhodus');
      const him = game.actors?.get?.('npc-euhodus');
      if (!him || flat(him.position) > 26 || !find(/mq06-book/)) return void goTalk('npc-euhodus');
      goUse(/mq06-book/, { slow: true });
    }],
    ['6 Hermogenes', () => S(Q6) === 'names' && !proven('hermogenes') && V(Q6).other !== 'in', () => (day() ? goTalk('npc-hermogenes') : waitTill(8))],
    ['6 the count', () => ['names', 'avitus'].includes(S(Q6)) && !F('mq06-heads') && day() && (L.headsTries ?? 0) < 1, () => {
      if (goPlace({ kind: 'location', id: 'interior:taberna-mariorum:helpis' }, 2.6)) {
        L.headsT ??= now();
        if (now() - L.headsT > 12000) (L.headsTries = 1), unclear('nothing happened at the lamp shop', 'heads');
      }
    }],
    ['6 Avitus', () => S(Q6) === 'avitus', () => goTalk('npc-avitus')],
    ['6 his chest', () => S(Q6) === 'report' && !V(Q6).papers && !!find(/mq06-chest/), () => void goUse(/mq06-chest/)],
    ['6 the report', () => S(Q6) === 'report', () => (day() ? goTalk('npc-pudens') : waitTill(8))],
    // -------------------------------------------------------------- Chapter 7
    ['7 the lead', () => (O.seven || completed(Q6)) && !running(Q7) && !completed(Q7), () => (day() ? goTalk('npc-pudens') : waitTill(8))],
    ['7 Malchus', () => S(Q7) === 'lead' || (S(Q7) === 'names' && (!F('mq07-pepper-cheap') || !F('mq07-chaldaean-named'))), () => (day() ? goTalk('npc-malchus') : waitTill(8))],
    ['7 the sack', () => S(Q7) === 'names' && !proven('mercator-piperis'), () => (day() ? void (goUse(/mq07-sack/) || goPlace({ kind: 'location', id: 'interior:piperataria-bay:sacks' })) : waitTill(8))],
    ['7 the astrologer', () => S(Q7) === 'names' && !proven('asclepiodotus') && !has('quest-genitura-caesaris') && !has('quest-tabula-siderum'), () => {
      if (hour() < 9.2 || hour() > 20.5) return waitTill(10);
      if (cell() !== 'domus-asclepiodoti') return void goPlace({ kind: 'location', id: 'interior:domus-asclepiodoti:client' });
      if (!goUse(/mq07-nativity/)) goTalk('npc-asclepiodotus');
    }],
    ['7 Gemellus', () => S(Q7) === 'names' && !proven('asclepiodotus'), () => (day() ? goTalk('npc-gemellus') : waitTill(9))],
    ['7 supper', () => S(Q7) === 'names' && !F('mq07-supper') && !proven('mardonius'), () => {
      if (hour() < 17.2 && hour() > 4) {
        // Home first, then wait there for it.
        const shop = game.locations.get('insula-mariorum').position;
        return void ((cell() === 'taberna-mariorum' || walk('home', shop, 5, { cell: null })) && waitTill(18));
      }
      if (goPlace({ kind: 'location', id: 'interior:taberna-mariorum:helpis' }, 2.6)) {
        L.supperT ??= now();
        if (now() - L.supperT > 15000) (L.supperT = now()), unclear('no supper', `hour ${hour().toFixed(1)}`);
      }
    }],
    ['7 who the Lion is', () => S(Q7) === 'names' && !F('mq07-cave-known'), () => (day() ? goTalk('npc-pudens') : waitTill(8))],
    ['7 the barracks', () => S(Q7) === 'names' && !B && !F('mq07-lamp') && F('mq07-slip'), () => {
      if (cell() !== 'peregrina-barracks') return void (day() ? goPlace({ kind: 'location', id: 'interior:peregrina-barracks:mardonius-box' }) : waitTill(8));
      goUse(/mq07-lamp-box/) || goPlace({ kind: 'location', id: 'interior:peregrina-barracks:mardonius-box' });
    }],
    ['7 the lamp goes home', () => S(Q7) === 'names' && F('mq07-lamp') && !F('mq07-fuscus') && !proven('mardonius'), () => void goPlace({ kind: 'location', id: 'interior:taberna-mariorum:helpis' }, 2.6)],
    ['7 the Father', () => S(Q7) === 'names' && !proven('mardonius'), () => {
      if (hour() > 5 && hour() < 19.2) return waitTill(20);
      if (cell() !== 'mithraeum-subura') return void goPlace({ kind: 'location', id: 'interior:mithraeum-subura:father' });
      goTalk('npc-cassius-ursus');
    }],
    ['7 the rite', () => S(Q7) === 'feast' && !!currentRite(), () => rite()],
    ['7 down to the cave', () => S(Q7) === 'feast' && !V(Q7).riteDone, () => {
      if (!dark()) return waitTill(21);
      if (cell() !== 'mithraeum-subura') return void goPlace({ kind: 'location', id: 'mithraeum-door' }) || void goPlace({ kind: 'location', id: 'interior:mithraeum-subura:entry' });
      goUse(/mq07-place/) || still();
    }],
    ['7 Mardonius', () => S(Q7) === 'feast', () => goTalk('npc-mardonius')],
    ['7 the report', () => S(Q7) === 'report', () => (day() ? goTalk('npc-pudens') : waitTill(8))],
  ];

  /** The rite, from what the others are doing (their poses are seen; the bot reads the beat a second and a half late). */
  function currentRite() {
    return S(Q7) === 'feast' && !V(Q7).riteDone && !find(/mq07-place/) && cell() === 'mithraeum-subura' && !!V(Q7).feastSaid && !game.dialogue.active && L.sat;
  }
  let riteSeen = { key: '', t: 0, yaw: 0 };
  function rite() {
    go(0);
    const malchus = game.actors?.get?.('npc-initiate-1');
    const loop = malchus?.brain?.loop ?? malchus?.loop ?? '';
    const away = Math.cos((malchus?.heading ?? 0) - riteSeen.yaw) < 0;
    const key = `${loop}/${away}`;
    if (key !== riteSeen.key) (riteSeen.key = key), (riteSeen.t = now()), log('rite', key);
    if (now() - riteSeen.t < 1500) return;
    crouch(loop === 'sitGround');
    if (loop === 'sitGround' || loop === 'pray') return;
    const h = malchus?.heading ?? 0;
    look({ x: p.position.x + Math.sin(h) * 5, z: p.position.z + Math.cos(h) * 5 });
  }

  // ------------------------------------------------------------------ the loop

  const ev = game.events;
  ev.on('quest:stage', (e) => [Q5, Q6, Q7].includes(e.questId) && (log('stage', e.questId, e.stage), L.shots.push(`stage-${e.questId.slice(3, 5)}-${e.stage}`)));
  ev.on('quest:completed', (e) => {
    log('completed', e.questId);
    L.chapters[e.questId] = { at: at(), words: L.words };
  });
  ev.on('combat:rescued', () => {
    if (!L.dead) L.deaths.push({ t: at(), step: L.step, pos: pos() });
    log('rescued', L.step);
  });
  ev.on('ui:subtitle', (e) => (log('sub', e.speaker ?? '', e.text), (L.heard = (L.heard ?? 0) + String(e.text).split(/\s+/).length)));
  ev.on('rpg:notify', (e) => log('note', e.text));
  ev.on('ui:notify', (e) => log('note', e.text));
  ev.on('crime:committed', (e) => log('CRIME', JSON.stringify(e).slice(0, 80)));
  ev.on('interact:used', (e) => {
    if (e.target.id.includes('mq07-place')) (L.sat = true), (riteSeen = { key: '', t: now(), yaw: p.heading ?? 0 });
  });
  window.addEventListener('error', (e) => L.errors.push(String(e.message)));

  let stepT = now();
  let last = now();
  L.timer = setInterval(() => {
    try {
      const dt = Math.min(0.2, (now() - last) / 1000);
      last = now();
      if (L.done) return;
      const moved = Math.hypot(p.position.x - lastPos.x, p.position.z - lastPos.z);
      if (moved < 8) L.walked += moved;
      lastPos = p.position.clone();
      const pc = game.combat?.playerC;
      // (the controls go away in a fade or a menu, and the thumbs come off them)
      if (O.touch && fingers.size && !document.documentElement.classList.contains('touch-on')) fingers.clear(), keys.clear();
      if (pc && !pc.active) {
        // Dead: the game offers the last save, and a player takes it.
        if (!pc.vitals.dead) return;
        if (!L.dead) {
          L.dead = true;
          L.deaths.push({ t: at(), step: L.step, pos: pos() });
          log('DEATH', L.step, fight ? [...fight.foes].join(',') : '');
          L.shots.push('death');
          fight = null;
        }
        const load = loadButton();
        if (load && now() - (L.menuT ?? 0) > 2000) (L.menuT = now()), log('load', 'the last save'), press(load, 'Load');
        return;
      }
      L.dead = false;
      if (game.dialogue?.active) {
        if (fight) fightOver();
        still();
        up('look');
        return speak();
      }
      const top = game.ui?.top;
      if (top?.id === 'dialogue' && top.view) return still(), yieldPanel(top);
      if (top?.id === 'wait') return;
      if (top) {
        still();
        if (now() - (L.menuT ?? 0) < 900) return;
        L.menuT = now();
        if (top.id === 'confirm' && loadButton()) return log('load', 'the last save'), press(loadButton(), 'Load');
        // (a chest opened by mistake for the bed beside it is shut again)
        if (top.view?.takeAll && !/chest/i.test(top.view.title ?? '')) {
          const all = [...document.querySelectorAll('.container-frame .sr-hint')].find((e) => / all$/.test(e.textContent));
          log('take all', top.view.title ?? '');
          if (all) press(all, 'Take all');
          else top.view.takeAll();
          return;
        }
        log('close', top.id);
        return void game.ui.closeAll?.();
      }
      const list = foes();
      if (list.length) return blows(list, dt);
      if (fight) return fightOver();
      // (nobody cares for a drawn sword in the street)
      if (pc.drawn && now() - swingT > 1500) (swingT = now()), tap('KeyR');
      const step = STEPS.find((s) => s[1]());
      if (!step) {
        still();
        if (completed(Q7)) (L.done = true), log('ALL DONE');
        else if (now() - stepT > 15000) (stepT = now()), unclear('nothing to do', `${S(Q5)} ${S(Q6)} ${S(Q7)}`);
        return;
      }
      if (step[0] !== L.step) {
        L.step = step[0];
        stepT = now();
        log('step', step[0], `HUD: ${hud()}`);
        if (!hud()) unclear('the HUD says nothing', '');
        jam.x = 1e6;
      }
      if (now() - stepT > 240000) (stepT = now()), unclear('four minutes at it', '');
      step[2]();
    } catch (err) {
      const m = `bot: ${err?.message ?? err} ${String(err?.stack ?? '').split('\n')[1] ?? ''}`;
      if (!L.errors.includes(m)) L.errors.push(m);
    }
  }, 50);
})();
