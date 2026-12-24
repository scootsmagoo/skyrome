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

export default defineConfig({
  plugins: [ascii],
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
