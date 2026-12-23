#!/usr/bin/env node
/**
 * Pictures of settled garments on the reference body, before the game sees them:
 *   node tools/characters/drape/preview.mjs male:top,tunic_knee,paenula/female:slip,stola out.png [--zoom=2 --mid=1.3]
 * One row per outfit: front, quarter, side and back. Every garment in the list is drawn (the kept simulation, full resolution).
 */
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { ROOT } from './body.mjs';

const [list, out] = process.argv.slice(2);
const outfits = list.split('/').map((o) => o.split(':'));
const zoom = Number(process.argv.find((a) => a.startsWith('--zoom='))?.slice(7) ?? 1);
const mid = Number(process.argv.find((a) => a.startsWith('--mid='))?.slice(6) ?? 0.92);
const load = (sex, ids) => ids.split(',').map((id) => {
  const m = JSON.parse(readFileSync(join(ROOT, '.cache', 'garments', `${sex}_${id}.json`), 'utf8'));
  return { id, position: m.position, normal: m.normal, index: m.index };
});
const vite = await createServer({ root: ROOT, logLevel: 'silent', server: { host: '127.0.0.1', port: 0, hmr: false, watch: null } });
await vite.listen();
const url = `http://127.0.0.1:${vite.httpServer.address().port}`;
const browser = await chromium.launch({ args: ['--use-angle=vulkan', '--enable-features=Vulkan', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 2000, height: 900 * outfits.length } });
page.on('pageerror', (e) => console.log(e.message));
await page.route('**/drape-preview', (r) => r.fulfill({ contentType: 'text/html', body: `<!doctype html><body style="margin:0"><canvas id=c width=2000 height=${900 * outfits.length}></canvas><script type=module>import * as T from "/node_modules/three/build/three.module.js"; import {GLTFLoader} from "/node_modules/three/examples/jsm/loaders/GLTFLoader.js"; window.T=T; window.L=GLTFLoader;</script>` }));
await page.goto(`${url}/drape-preview`);
await page.waitForFunction(() => window.L);
await page.evaluate(
  async ({ rows, zoom, mid }) => {
    const { T } = window;
    const r = new T.WebGLRenderer({ canvas: document.getElementById('c'), antialias: true, preserveDrawingBuffer: true });
    r.shadowMap.enabled = true;
    r.setScissorTest(true);
    for (const [row, { sex, data }] of rows.entries()) {
    const sc = new T.Scene();
    sc.background = new T.Color(0x8a9099);
    sc.add(new T.HemisphereLight(0xdfe8ff, 0x8a7a66, 1.3));
    const sun = new T.DirectionalLight(0xfff2dd, 3);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -1.2, right: 1.2, top: 1.2, bottom: -1.2, far: 12 });
    sun.shadow.normalBias = 0.01;
    sc.add(sun, sun.target);
    const g = await new window.L().loadAsync(`/public/models/people/${sex}.glb`);
    g.scene.traverse((o) => {
      if (o.name !== `${sex}_lod0`) return;
      sc.add(Object.assign(new T.Mesh(o.geometry, new T.MeshStandardMaterial({ color: 0xb98a68, roughness: 0.8 })), { castShadow: true, receiveShadow: true }));
    });
    const cols = [0xd8cfba, 0xc9b896, 0x7a6248, 0xe6e2d8];
    data.forEach((d, k) => {
      const b = new T.BufferGeometry();
      b.setAttribute('position', new T.Float32BufferAttribute(d.position, 3));
      b.setAttribute('normal', new T.Float32BufferAttribute(d.normal, 3));
      b.setIndex(d.index);
      sc.add(Object.assign(new T.Mesh(b, new T.MeshStandardMaterial({ color: cols[k % 4], roughness: 0.95, side: T.DoubleSide })), { castShadow: true, receiveShadow: true }));
    });
    [0, 40, 90, 180].forEach((deg, k) => {
      const a = (deg * Math.PI) / 180;
      const cam = new T.PerspectiveCamera(28 / zoom, 500 / 900, 0.1, 20);
      cam.position.set(Math.sin(a) * 4, mid + 0.1, Math.cos(a) * 4);
      cam.lookAt(0, mid, 0);
      sun.position.set(Math.sin(a - 0.8) * 5, 5, Math.cos(a - 0.8) * 5);
      sun.target.position.set(0, 0.9, 0);
      r.setViewport(k * 500, (rows.length - 1 - row) * 900, 500, 900);
      r.setScissor(k * 500, (rows.length - 1 - row) * 900, 500, 900);
      r.render(sc, cam);
    });
    }
  },
  { rows: outfits.map(([sex, ids]) => ({ sex, data: load(sex, ids) })), zoom, mid },
);
await page.screenshot({ path: resolve(out) });
await browser.close();
await vite.close();
process.exit(0);
