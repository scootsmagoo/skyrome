#!/usr/bin/env node
/**
 * Contact sheets of scripts/look.mjs pictures: one run, or two side by side (before | after).
 *
 *   node scripts/look-sheet.mjs --a <dir> [--b <dir>] [--match subura] [--out sheet.png] [--width 900] [--cols 2] [--plain]
 *
 * With --b every row is one view, --a left and --b right. --plain leaves the names out (for a blind look).
 */
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright';

const args = Object.fromEntries(process.argv.slice(2).reduce((a, x, i, all) => (x.startsWith('--') ? [...a, [x.slice(2), all[i + 1] === undefined || all[i + 1].startsWith('--') ? true : all[i + 1]]] : a), []));
const re = new RegExp(args.match ?? '.');
const dirs = [args.a, args.b].filter(Boolean).map((d) => resolve(d));
const names = readdirSync(dirs[0]).filter((f) => f.endsWith('.png') && re.test(f) && dirs.every((d) => existsSync(join(d, f))));
const width = Number(args.width ?? 900);
const cols = dirs.length > 1 ? 2 : Number(args.cols ?? 2);
const cells = names.flatMap((n) => dirs.map((d, i) => `<figure><img src="data:image/png;base64,${readFileSync(join(d, n)).toString('base64')}">${args.plain ? '' : `<figcaption>${n.replace('.png', '')}${dirs.length > 1 ? (i ? ' · after' : ' · before') : ''}</figcaption>`}</figure>`));
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: cols * width, height: 600 } });
await page.setContent(`<style>body{margin:0;display:grid;grid-template-columns:repeat(${cols},${width}px);background:#111}figure{margin:0;position:relative}img{width:100%;display:block}figcaption{position:absolute;left:6px;top:6px;font:14px sans-serif;color:#fff;background:#000a;padding:2px 6px}</style>${cells.join('')}`);
await page.screenshot({ path: resolve(args.out ?? '.shots/sheet.png'), fullPage: true });
await browser.close();
console.log(`${names.length} views -> ${resolve(args.out ?? '.shots/sheet.png')}`);
