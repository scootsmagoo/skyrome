import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

/**
 * The built scripts in plain ASCII: a browser keeps a script's text for the whole visit, two bytes a letter as soon as
 * one letter of it is not Latin (a dash, a Greek word), and that was 10 MB of a phone's memory. The escapes mean the same.
 */
const ascii = {
  name: 'ascii',
  apply: 'build' as const,
  generateBundle(_: unknown, bundle: Record<string, { type: string; code?: string }>) {
    for (const f of Object.values(bundle)) if (f.type === 'chunk' && f.code) f.code = f.code.replace(/[^\x00-\x7f]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);
  },
};

/**
 * The physics engine as a file of its own, not as 4 MB of letters inside the main script: those stayed in memory for the
 * whole visit, twice (the script's text and the string), and had to be turned back into the engine on the main thread.
 */
const rapierFile = {
  name: 'rapier-file',
  apply: 'build' as const,
  transform(this: { emitFile(f: object): string }, code: string, id: string) {
    if (!id.includes('rapier3d-compat')) return;
    const source = readFileSync(fileURLToPath(new URL('./node_modules/@dimforge/rapier3d-compat/dist/rapier_wasm3d_bg.wasm', import.meta.url)));
    let found = 0;
    const out = code.replace(/\w+\.toByteArray\("([A-Za-z0-9+/=]{100000,})"\)\.buffer/, (_all, text: string) => {
      if (!Buffer.from(text, 'base64').equals(source)) return _all;
      found++;
      return `fetch(import.meta.ROLLUP_FILE_URL_${this.emitFile({ type: 'asset', name: 'rapier.wasm', source })})`;
    });
    if (!found) throw new Error('rapier3d-compat has changed: its engine was not found in the script (vite.config.ts)');
    return { code: out, map: null };
  },
};

export default defineConfig({
  plugins: [rapierFile, ascii],
  worker: { plugins: () => [ascii] },
  // Relative base so the build works from the GitHub Pages subpath (/skyrome/).
  base: './',
  server: { port: 5173, host: '127.0.0.1' },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 4000,
  },
  test: {
    include: ['tests/**/*.test.ts', 'src/**/*.test.ts'],
    environment: 'node',
    // Some tests build whole districts; CI runners are a few times slower than a desktop Mac.
    testTimeout: 30000,
  },
} as any);
