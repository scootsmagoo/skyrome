/**
 * The few objects the quests put out (things.ts): each is one mesh with colours in its vertices, so
 * one draw call, and a few hundred triangles. They share one material.
 */
import * as THREE from 'three';
import { mergeGeometries, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

let material: THREE.MeshStandardMaterial | null = null;
const mat = () => (material ??= new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, side: THREE.DoubleSide }));

/** A geometry in one colour, moved into place, ready to merge. */
function part(g: THREE.BufferGeometry, color: number, x = 0, y = 0, z = 0, ry = 0, rz = 0): THREE.BufferGeometry {
  const out = g.index ? g.toNonIndexed() : g;
  out.deleteAttribute('uv');
  out.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, rz)), new THREE.Vector3(1, 1, 1)));
  const c = new THREE.Color(color);
  const n = out.getAttribute('position').count;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
  out.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return out;
}

function solid(parts: THREE.BufferGeometry[]): THREE.Mesh {
  const g = mergeGeometries(parts)!;
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat());
  m.castShadow = true;
  m.receiveShadow = true;
  // The geometry is this object's own: free it when the thing is taken away.
  m.addEventListener('removed', () => g.dispose());
  return m;
}

/** A cloak on a peg: a cone of cloth pinched at the top, with folds. */
function hung(width: number, drop: number): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(0.05, width / 2, drop, 14, 4, true);
  const p = g.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const z = p.getZ(i);
    const a = Math.atan2(z, x);
    const down = 0.5 - p.getY(i) / drop;
    const r = Math.hypot(x, z) * (1 + 0.16 * Math.sin(a * 5) * down);
    p.setXYZ(i, Math.cos(a) * r, p.getY(i), Math.sin(a) * r * 0.42);
  }
  return g;
}

/** A rail of numbered pegs on two posts, with cloaks. Peg one (the left end, seen from the street) has the brushed one. */
export function makePegs(own: boolean): THREE.Mesh {
  const wood = 0x5a3f28;
  const parts = [
    part(new THREE.BoxGeometry(0.09, 1.95, 0.09), wood, -1.25, 0.97, 0),
    part(new THREE.BoxGeometry(0.09, 1.95, 0.09), wood, 1.25, 0.97, 0),
    part(new THREE.BoxGeometry(2.7, 0.13, 0.05), 0x6b4a2e, 0, 1.78, 0),
    part(new THREE.BoxGeometry(0.5, 0.05, 0.4), wood, -1.25, 0.03, 0),
    part(new THREE.BoxGeometry(0.5, 0.05, 0.4), wood, 1.25, 0.03, 0),
  ];
  const cloaks = [0x7c3a2c, 0x6b5236, 0x8a8064, 0, 0x4c5a4a, 0x9c7a44];
  cloaks.forEach((c, i) => {
    // Peg one is on his right hand, which is the street's left.
    const x = 1.02 - i * 0.41;
    parts.push(part(new THREE.CylinderGeometry(0.014, 0.014, 0.14, 6).rotateX(Math.PI / 2), 0x3e2a1a, x, 1.76, 0.07));
    parts.push(part(new THREE.BoxGeometry(0.07, 0.05, 0.01), 0xd9c9a0, x, 1.83, 0.03));
    if (!c || (i === 0 && !own)) return;
    const drop = 1.05 + ((i * 37) % 5) * 0.04;
    parts.push(part(hung(0.46, drop), c, x, 1.74 - drop / 2, 0.1, i * 0.7));
  });
  return solid(parts);
}

/** A bundle rolled in a towel, on the ground. */
export function makeSack(): THREE.Mesh {
  const g = new THREE.SphereGeometry(0.24, 12, 8).scale(1.5, 0.72, 0.95);
  return solid([
    part(g, 0xcbbd9c, 0, 0.16, 0),
    part(new THREE.TorusGeometry(0.2, 0.018, 5, 12).rotateY(Math.PI / 2), 0x6b5236, 0.13, 0.16, 0),
    part(new THREE.TorusGeometry(0.2, 0.018, 5, 12).rotateY(Math.PI / 2), 0x6b5236, -0.13, 0.16, 0),
    part(new THREE.SphereGeometry(0.1, 7, 5).scale(1.3, 0.8, 1), 0x6b5236, 0.33, 0.17, 0.02),
  ]);
}

const LEAD = 0x6d7278;

/** One pig of lead: a long loaf. */
const pig = () => new THREE.CylinderGeometry(0.055, 0.085, 0.5, 4).rotateY(Math.PI / 4).rotateZ(Math.PI / 2).scale(1, 0.75, 1);

export function makePig(): THREE.Mesh {
  return solid([part(pig(), LEAD, 0, 0.05, 0, 0.6)]);
}

/** A lead-worker's yard: a trestle with his work on it, a melting-pot on bricks, and what he deals in beside it. */
export const LEAD_LAMP = { x: 0.6, y: 1.16, z: -0.16 };

export function makeLeadYard(kind: 'pipes' | 'weights' | 'pigs'): THREE.Mesh {
  const wood = 0x5f452c;
  const parts = [
    part(new THREE.BoxGeometry(1.5, 0.06, 0.62), 0x74573a, 0, 0.78, 0),
    ...[-0.62, 0.62].flatMap((x) => [-0.22, 0.22].map((z) => part(new THREE.BoxGeometry(0.07, 0.78, 0.07), wood, x, 0.39, z))),
    // The melting-pot on its bricks, soot-black.
    ...[0, 1, 2].map((i) => part(new THREE.BoxGeometry(0.2, 0.22, 0.12), 0x8a4a34, 1.35 + Math.cos(i * 2.1) * 0.2, 0.11, Math.sin(i * 2.1) * 0.2, i * 2.1)),
    part(new THREE.SphereGeometry(0.2, 10, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), 0x2b2826, 1.35, 0.42, 0),
    part(new THREE.CircleGeometry(0.18, 10).rotateX(-Math.PI / 2), 0x9aa0a6, 1.35, 0.38, 0),
  ];
  // A clay lamp on the bench, on a block (its flame is the light's own glow: LEAD_LAMP).
  parts.push(part(new THREE.BoxGeometry(0.14, 0.22, 0.14), wood, LEAD_LAMP.x, 0.92, LEAD_LAMP.z));
  parts.push(part(new THREE.CylinderGeometry(0.06, 0.045, 0.04, 9), 0xa4623c, LEAD_LAMP.x, 1.05, LEAD_LAMP.z));
  if (kind === 'pipes') {
    for (let i = 0; i < 6; i++) parts.push(part(new THREE.CylinderGeometry(0.055, 0.055, 1.7, 7, 1, true).rotateZ(Math.PI / 2), LEAD, -0.05, 0.06 + (i > 3 ? 0.1 : 0), 0.62 + (i % 4) * 0.12 + (i > 3 ? 0.06 : 0), 0.03 * i));
    parts.push(part(new THREE.CylinderGeometry(0.05, 0.05, 0.9, 7, 1, true).rotateZ(Math.PI / 2), LEAD, -0.2, 0.86, 0));
  } else if (kind === 'weights') {
    for (let i = 0; i < 7; i++) parts.push(part(new THREE.CylinderGeometry(0.05 + (i % 3) * 0.018, 0.06 + (i % 3) * 0.018, 0.07 + (i % 3) * 0.02, 8), LEAD, -0.6 + i * 0.17, 0.85, (i % 2) * 0.14 - 0.07));
  } else {
    for (let r = 0; r < 3; r++) for (let i = 0; i < 4 - r; i++) parts.push(part(pig(), LEAD, -0.35 + (r % 2) * 0.02, 0.06 + r * 0.115, 0.68 + r * 0.09 + i * 0.18, 0.05 * (i - r)));
    parts.push(part(new THREE.BoxGeometry(0.26, 0.02, 0.2), 0xb8a582, 0.3, 0.82, 0.05, 0.4));
  }
  return solid(parts);
}

/** Beans thrown on the paving: `n` of them over a hand's or an arm's breadth, black, among pale husks (the husks are what one sees by night). */
export function makeBeans(n: number, spread: number, seed = 1): THREE.Mesh {
  let s = seed * 7919 + 13;
  const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < n; i++) {
    const a = r() * Math.PI * 2;
    const d = Math.sqrt(r()) * spread;
    const husk = i % 3 === 0;
    const g = husk ? new THREE.PlaneGeometry(0.075, 0.035).rotateX(-Math.PI / 2 + 0.25) : new THREE.SphereGeometry(0.021, 6, 4).scale(1.35, 0.8, 1);
    parts.push(part(g, husk ? 0xc9b98c : 0x1d1613, Math.cos(a) * d, 0.065, Math.sin(a) * d, r() * 6));
  }
  return solid(parts);
}

/** A lean-to: a patched sheet from a pole at the back to the ground in front of nobody, straw under it, a pot. */
export function makeLeanTo(): THREE.Mesh {
  const wood = 0x5f452c;
  const sheet = new THREE.PlaneGeometry(2.5, 2.1, 5, 4);
  const p = sheet.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const v = (p.getY(i) + 1.05) / 2.1; // 0 at the ground, 1 at the ridge
    // It hangs in the middle and is held out by a stone at each corner.
    p.setXYZ(i, x, v * 1.45 - 0.16 * Math.sin(v * Math.PI) * Math.cos(x * 1.25), -0.75 + v * 1.35);
  }
  return solid([
    part(sheet, 0x9a8a6c),
    part(new THREE.PlaneGeometry(0.5, 0.42).rotateX(-0.82), 0x7c3a2c, 0.5, 0.62, -0.2),
    part(new THREE.CylinderGeometry(0.035, 0.04, 1.5, 6), wood, -1.2, 0.75, 0.6),
    part(new THREE.CylinderGeometry(0.035, 0.04, 1.5, 6), wood, 1.2, 0.75, 0.6),
    part(new THREE.CylinderGeometry(0.03, 0.03, 2.5, 6).rotateZ(Math.PI / 2), wood, 0, 1.46, 0.6),
    part(new THREE.BoxGeometry(2.1, 0.09, 1.0), 0xb59a5a, 0, 0.09, 0.05, 0.03),
    part(new THREE.DodecahedronGeometry(0.13), 0x7d776c, -1.15, 0.12, -0.8),
    part(new THREE.DodecahedronGeometry(0.13), 0x7d776c, 1.15, 0.12, -0.8),
    part(new THREE.SphereGeometry(0.13, 9, 6).scale(1, 0.9, 1), 0x3a2f28, 1.45, 0.16, 0.7),
  ]);
}

let bronze: THREE.MeshStandardMaterial | null = null;

/** A bronze pot with two handles, `r` metres across the belly's half: Helpis's, for banging, and a very much larger one. */
export function makePot(r: number, shine: boolean): THREE.Mesh {
  const c = shine ? 0xd9974a : 0x7a5a38;
  const prof: [number, number][] = [[0, 0], [0.45, 0.02], [0.82, 0.25], [1, 0.62], [0.97, 0.95], [0.78, 1.28], [0.7, 1.4], [0.86, 1.55], [0.82, 1.56], [0.66, 1.42], [0.72, 1.2], [0.9, 0.9], [0.92, 0.6], [0.7, 0.2], [0, 0.08]];
  const m = solid([
    part(new THREE.LatheGeometry(prof.map(([x, y]) => new THREE.Vector2(x * r, y * r)), 20), c),
    ...[1, -1].map((s) => part(new THREE.TorusGeometry(r * 0.26, r * 0.055, 5, 12), shine ? 0xb87a38 : 0x5d432a, s * r * 1.02, r * 1.12, 0)),
  ]);
  // Turned on a wheel: round, with its edges. (Without an index it works on the geometry itself.)
  toCreasedNormals(m.geometry, 0.7);
  if (shine) m.material = bronze ??= new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.24, metalness: 0.85, side: THREE.DoubleSide });
  return m;
}

/**
 * What is left of the burned shop: a corner of wall, sooty to the top, with the stumps of its joists, and one
 * charred beam leaning on it, or lying in front of it once somebody has pushed it. Goes a metre into the ground (slopes).
 */
export function makeBurntCorner(down: boolean): THREE.Mesh {
  const soot = 0x2b2420;
  const char = 0x1d1815;
  const plaster = 0xc2a98a;
  const singed = 0x8a7461;
  const parts: THREE.BufferGeometry[] = [];
  // The back wall in courses, each shorter than the one under it, plaster low down and soot above.
  const course = (w: number, x: number, y: number, h: number, c: number) => parts.push(part(new THREE.BoxGeometry(w, h, 0.42), c, x, y, -0.75));
  course(3.6, 0, -0.35, 1.5, plaster);
  course(3.5, -0.05, 0.7, 0.6, 0xa98f74);
  course(3.0, -0.28, 1.25, 0.5, singed);
  course(2.3, -0.6, 1.7, 0.4, 0x54463b);
  course(1.2, -1.1, 2.08, 0.36, soot);
  // The side wall, lower.
  parts.push(part(new THREE.BoxGeometry(0.42, 1.5, 2.0), plaster, -1.6, -0.35, 0.3));
  parts.push(part(new THREE.BoxGeometry(0.42, 0.55, 1.5), 0xa98f74, -1.6, 0.67, 0.05));
  parts.push(part(new THREE.BoxGeometry(0.42, 0.5, 0.8), singed, -1.6, 1.2, -0.3));
  // Where the fire came up: a black tongue on the plaster, in front of the courses.
  parts.push(part(new THREE.BoxGeometry(0.8, 1.9, 0.02), soot, 0.75, 0.75, -0.53), part(new THREE.BoxGeometry(0.35, 1.2, 0.02), 0x54463b, 0.2, 0.4, -0.53));
  // Joists burnt off short, bricks, and ash on the floor.
  for (const x of [-1.0, -0.3]) parts.push(part(new THREE.BoxGeometry(0.16, 0.16, 0.5), char, x, 1.62, -0.42));
  for (const [x, z, r] of [[1.3, -0.2, 0.4], [0.9, 0.5, 1.2], [-0.9, 0.7, 2.1], [1.7, 0.4, 0.9], [-0.4, 0.1, 2.8]]) parts.push(part(new THREE.BoxGeometry(0.34, 0.16, 0.2), r > 1 ? 0x6e4636 : soot, x, 0.1, z, r));
  parts.push(part(new THREE.CylinderGeometry(1.35, 1.55, 0.1, 14), 0x35302c, 0, 0.03, 0.15));
  const beam = new THREE.BoxGeometry(0.24, 2.7, 0.2);
  if (down) parts.push(part(beam.rotateZ(Math.PI / 2), char, 0.2, 0.18, 0.95, 0.25));
  else parts.push(part(beam.translate(0, 1.33, 0).rotateX(-0.3), char, 0.75, 0, 0.3));
  return solid(parts);
}

const OAK = 0x6b4d30;

/** A beam `length` long from its own origin along +x, squared with an adze: no two ends alike. */
export function makeBeam(length: number): THREE.Mesh {
  return solid([
    part(new THREE.BoxGeometry(length, 0.17, 0.15), OAK, length / 2, 0, 0),
    part(new THREE.BoxGeometry(0.3, 0.19, 0.165), 0x5a3f28, length - 0.16, 0, 0),
    part(new THREE.BoxGeometry(0.1, 0.19, 0.17), 0x4a3526, length * 0.4, 0, 0),
    part(new THREE.BoxGeometry(0.26, 0.05, 0.16), 0xd8d2c2, length * 0.62, 0.02, 0),
  ]);
}

/** A street door taken off its pins: three boards, two battens, a ring. Upright, its middle at the origin. */
export function makeDoor(): THREE.Mesh {
  return solid([
    ...[-0.25, 0, 0.25].map((x, i) => part(new THREE.BoxGeometry(0.245, 1.75, 0.05), [0x5f452c, 0x6b4d30, 0x634a32][i], x, 0, 0)),
    ...[-0.6, 0.6].map((y) => part(new THREE.BoxGeometry(0.72, 0.11, 0.04), 0x4a3526, 0, y, -0.045)),
    part(new THREE.TorusGeometry(0.055, 0.012, 5, 12), 0x3a332c, 0.27, 0.05, 0.045),
  ]);
}

/** A flat basket with `n` left shoes in it. */
export function makeShoes(n: number): THREE.Mesh {
  const parts = [part(new THREE.CylinderGeometry(0.27, 0.2, 0.17, 12, 1, true), 0xa8864f, 0, 0.085, 0), part(new THREE.CircleGeometry(0.21, 12).rotateX(-Math.PI / 2), 0x7a5c34, 0, 0.03, 0)];
  for (let i = 0; i < n; i++) {
    const a = i * 2.4;
    const d = 0.05 + 0.13 * ((i * 0.37) % 1);
    parts.push(part(new THREE.SphereGeometry(0.05, 7, 5).scale(0.85, 0.7, 2.1), [0x5a3a26, 0x7c4a2c, 0x3e2a1e][i % 3], Math.cos(a) * d, 0.13 + (i % 4) * 0.035, Math.sin(a) * d, a * 1.3));
  }
  return solid(parts);
}

/** Dough on a board, under half a cloth. */
export function makeDough(): THREE.Mesh {
  return solid([
    part(new THREE.BoxGeometry(0.62, 0.025, 0.36), 0x9a7a4e),
    ...[-0.19, 0, 0.19].map((x) => part(new THREE.SphereGeometry(0.095, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.75, 1), 0xe2d3b0, x, 0.012, 0.02)),
    part(new THREE.BoxGeometry(0.3, 0.012, 0.37), 0xcbbd9c, -0.17, 0.085, 0),
  ]);
}

/** The stair as it is now: plaster, laths and stones pushed out of a doorway. Its origin is a step in front of the wall (−z). */
export function makeRubble(): THREE.Mesh {
  let s = 97;
  const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 46; i++) {
    // A heap against the wall, highest in the door.
    const x = (r() * 2 - 1) * 1.15;
    const z = r() * r() * 1.5;
    const top = Math.max(0.05, (1.15 - Math.abs(x) * 0.5) * (1 - z / 1.5));
    const y = top * (0.35 + r() * 0.65);
    const k = 0.1 + r() * 0.19;
    const c = [0xb9a98e, 0xc9bda4, 0x8d7f6c, 0x9c6b4e, 0x7d766b][i % 5];
    parts.push(part(i % 3 ? new THREE.DodecahedronGeometry(k) : new THREE.BoxGeometry(k * 2.6, k * 0.5, k * 1.7), c, x, y, z, r() * 6, (r() - 0.5) * 1.2));
  }
  parts.push(part(new THREE.SphereGeometry(1, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1.35, 0.95, 1.05), 0xa89a82, 0, -0.08, 0));
  // Two treads of the stair and the laths of a ceiling, on top of it all.
  for (const [x, y, z, a, b] of [[-0.35, 0.95, 0.35, 0.5, 0.5], [0.45, 0.75, 0.6, -0.7, -0.35]]) parts.push(part(new THREE.BoxGeometry(0.95, 0.06, 0.24), OAK, x, y, z, a, b));
  for (let i = 0; i < 6; i++) parts.push(part(new THREE.CylinderGeometry(0.014, 0.014, 0.9, 4).rotateZ(1.2), 0x6e5a3c, (r() - 0.5) * 1.6, 0.6 + r() * 0.4, 0.3 + r() * 0.6, r() * 3, r() - 0.5));
  for (const g of parts) g.translate(0, 0, -0.95);
  return solid(parts);
}

/** A wooden ladle, held by the end. */
export function makeLadle(): THREE.Mesh {
  return solid([
    part(new THREE.CylinderGeometry(0.011, 0.014, 0.42, 6), 0x8a6a42, 0, 0.17, 0.02),
    part(new THREE.SphereGeometry(0.05, 10, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2).rotateX(-1.1), 0x7a5a36, 0, 0.4, 0.05),
  ]);
}

/** The King of the Drain's throne: three bath-house benches (two to sit on, one behind), a cloak over the back, and a carpet. It looks along +z. */
export function makeThrone(): THREE.Mesh {
  const bench = (x: number, y: number, z: number, wood: number, up = false): THREE.BufferGeometry[] => {
    const g = [new THREE.BoxGeometry(1.15, 0.06, 0.36), ...[-0.45, 0.45].map((k) => new THREE.BoxGeometry(0.07, 0.38, 0.32).translate(k, -0.22, 0))];
    return g.map((b, i) => part(up ? b.rotateX(Math.PI / 2) : b, i ? 0x5a4028 : wood, x, y, z));
  };
  return solid([
    part(new THREE.BoxGeometry(1.5, 0.02, 2.9), 0x7a2622, 0, 0.06, 0.9),
    ...[-0.62, 0.62].map((x) => part(new THREE.BoxGeometry(0.1, 0.022, 2.9), 0xb8923f, x, 0.061, 0.9)),
    ...bench(0, 0.44, 0, 0x8a6a42),
    ...bench(0, 0.89, -0.06, 0x7a5c38),
    ...bench(0, 1.28, -0.3, 0x8f7048, true),
    part(hung(0.95, 0.75), 0x6a4a72, 0.12, 1.12, -0.24),
    part(new THREE.BoxGeometry(0.1, 0.035, 0.25), 0x6b4a2c, -0.3, 0.09, 0.05, 0.4),
  ]);
}
