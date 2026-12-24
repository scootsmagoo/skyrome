/**
 * The fight laboratory's page side (injected by scripts/fight-lab.mjs): it takes the game off the
 * browser's clock and steps it one 60 Hz frame at a time, so an exchange can be filmed frame by frame
 * and measured exactly, whatever the machine is doing. Keys go through the real input map.
 */
(() => {
  const game = window.__skyrome.game;
  const combat = game.combat;
  const core = combat.core;
  const V = game.player.root.position.constructor;
  const lab = (window.__lab = { frame: 0, trace: [], events: [], cells: [] });
  game.stop();
  const tip = new V();
  const grip = new V();
  const tmp = new V();

  /** Grip and point of the weapon a combatant's avatar carries (or its fist). */
  const blade = (c) => {
    const av = c.view?.avatar;
    if (!av) return null;
    av.syncWorld?.();
    const m = av.equipment?.weaponMesh;
    if (!m || !av.equipment.weapon || av.equipment.weapon === 'none') {
      av.getSocket('handR').getWorldPosition(grip);
      return { grip: grip.toArray(), tip: grip.toArray(), left: av.getSocket('handL').getWorldPosition(tmp).toArray() };
    }
    if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
    m.updateWorldMatrix(true, false);
    const b = m.geometry.boundingBox;
    // The weapon runs along its longest axis from the hand.
    const size = b.getSize(tmp);
    const ax = size.x > size.y && size.x > size.z ? 'x' : size.y > size.z ? 'y' : 'z';
    tip.set(0, 0, 0);
    tip[ax] = Math.abs(b.max[ax]) > Math.abs(b.min[ax]) ? b.max[ax] : b.min[ax];
    grip.set(0, 0, 0);
    return { grip: m.localToWorld(grip).toArray(), tip: m.localToWorld(tip).toArray() };
  };
  /** Closest distance from a weapon (grip to point) to a standing body's trunk: < its radius = it meets the body. */
  const bladeToBody = (bl, c) => {
    if (!bl) return null;
    const p = c.view.avatar.getSocket('chest').getWorldPosition(new V());
    let best = 9;
    for (let i = 0; i <= 12; i++) {
      const t = i / 12;
      const x = bl.grip[0] + (bl.tip[0] - bl.grip[0]) * t;
      const y = bl.grip[1] + (bl.tip[1] - bl.grip[1]) * t;
      const z = bl.grip[2] + (bl.tip[2] - bl.grip[2]) * t;
      const dy = Math.max(0, Math.abs(y - (p.y - 0.15)) - 0.45);
      best = Math.min(best, Math.hypot(x - p.x, z - p.z, dy));
    }
    return +best.toFixed(3);
  };
  lab.blade = blade;
  lab.bladeToBody = bladeToBody;

  for (const k of ['sfx', 'combat:hit', 'combat:parry', 'combat:fled', 'combat:knockout', 'actor:killed', 'actor:yielded', 'combat:playerDefeated', 'ui:subtitle', 'ui:notify'])
    game.events.on(k, (e) => lab.events.push({ f: lab.frame, k, ...(k === 'sfx' ? { id: e.id, v: e.volume } : k === 'combat:hit' ? { a: e.attackerId, t: e.targetId, d: +e.damage.toFixed(1), blocked: e.blocked, parried: e.parried, kind: e.kind, power: e.power, riposte: e.riposte, stagger: e.stagger } : { text: e.text, id: e.actorId ?? e.victimId })}));

  const snap = (c) => {
    const bl = blade(c);
    return { id: c.id, x: +c.position.x.toFixed(3), z: +c.position.z.toFixed(3), h: +c.heading.toFixed(3), hp: +c.vitals.health.current.toFixed(1), st: +c.vitals.stamina.current.toFixed(0), act: c.action?.kind ?? (c.stun ? c.stun.kind : c.guardActive ? 'guard' : ''), res: !!c.action?.resolved, wind: c.inWindup(core.now), status: c.status, brain: c.brain?.state, grip: bl?.grip, tip: bl?.tip, left: bl?.left };
  };
  /** Advance n frames, tracing each one. */
  lab.step = (n = 1, trace = true) => {
    for (let i = 0; i < n; i++) {
      game.stepFrames(1);
      lab.frame++;
      if (trace) {
        const cam = game.camera;
        lab.trace.push({ f: lab.frame, ts: +game.timeScale.toFixed(3), now: +core.now.toFixed(4), cam: [cam.position.x, cam.position.y, cam.position.z].map((v) => +v.toFixed(3)), rot: [cam.rotation.x, cam.rotation.y, cam.rotation.z].map((v) => +v.toFixed(4)), fov: +cam.fov.toFixed(2), who: core.list.map(snap) });
      }
    }
  };
  lab.key = (code, down) => game.input.simulate(code, down);
  /** Keep the current picture as a cell of the sheet. */
  lab.shot = (label, w = 400, h = 250, zoom = 1) => {
    const src = game.canvas;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    // No alpha: the frame's alpha is its brightness (FXAA wants it), and with it kept a PNG or JPEG divides by it:
    // yellow and washed out. Over opaque black the pixels are the frame's own.
    const g = c.getContext('2d', { alpha: false });
    const sw = src.width / zoom;
    const sh = Math.min(src.height / zoom, (sw * h) / w);
    g.drawImage(src, (src.width - sw) / 2, (src.height - sh) / 2, sw, sh, 0, 0, w, h);
    g.fillStyle = '#000a';
    g.fillRect(0, 0, w, 18);
    g.fillStyle = '#fff';
    g.font = '13px sans-serif';
    g.fillText(label, 5, 13);
    lab.cells.push(c);
  };
  lab.sheet = (cols = 5) => {
    const n = lab.cells.length;
    if (!n) return null;
    const { width: w, height: h } = lab.cells[0];
    const c = document.createElement('canvas');
    c.width = cols * w;
    c.height = Math.ceil(n / cols) * h;
    const g = c.getContext('2d', { alpha: false });
    lab.cells.forEach((k, i) => g.drawImage(k, (i % cols) * w, Math.floor(i / cols) * h));
    lab.cells.length = 0;
    return c.toDataURL('image/png');
  };
  /** Film `n` frames, a picture every `every`. */
  lab.film = (n, every = 2, o = {}) => {
    for (let i = 0; i < n; i++) {
      o.each?.(i);
      lab.step(1);
      if (i % every === 0) {
        const p = core.player;
        const e = core.list.find((c) => c !== p && c.target === p) ?? core.list.find((c) => c !== p);
        const s = (c) => (c ? (c.action?.kind ?? (c.stun ? c.stun.kind : c.guardActive ? 'guard' : '-')) + (c.action?.hitAt !== undefined ? (c.action.resolved ? '*' : '') : '') : '');
        lab.shot(`${i}  you:${s(p)}  foe:${s(e)}  x${game.timeScale.toFixed(2)}`, o.w, o.h, o.zoom);
      }
    }
  };
  /** Stand the player `d` m in front of a foe, both facing, everything calm. */
  lab.place = (foe, d = 1.5) => {
    const p = game.player;
    const at = foe.position;
    p.teleport({ x: at.x, y: at.y + 0.02, z: at.z + d }, Math.PI);
    p.yaw = 0;
    p.pitch = -0.12;
    foe.body.heading = 0;
  };
})();
