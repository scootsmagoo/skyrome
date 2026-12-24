import { assemble } from './kit.mjs';
import { save } from './preview.mjs';
const kind = process.argv[2] ?? 'ox';
const A = await import(`./${kind}.mjs`);
const t = Date.now();
const B = { ...A };
const m = await assemble(B, { voxel: +(process.argv[4] ?? A.voxel ?? 0.01), tris: +(process.argv[3] ?? 6000), seg: 8 });
console.log(kind, 'raw', B.raw[Object.keys(B.raw)[0]].idx.length / 3, '->', m.idx.length / 3, 'tris', m.bare / 3, 'bare', m.v.length, 'verts err', m.error, Date.now() - t, 'ms');
save(m, A, kind, `${kind}-try`, { clay: process.argv[5] === 'clay' });
