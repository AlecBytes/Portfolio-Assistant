import { resolve } from 'node:path';
import { defineConfig } from 'vite';

// Test pages for the chat component, built from source and served by the browser tests.
const page = (name: string) => resolve(import.meta.dirname, `${name}.html`);

export default defineConfig({
  root: import.meta.dirname,
  logLevel: 'warn',
  build: {
    target: 'es2022',
    // Outside the project tree: Vitest fails when it finds these built pages among the sources.
    outDir: resolve(import.meta.dirname, '../../../node_modules/.cache/portfolio-assistant-e2e'),
    emptyOutDir: true,
    rolldownOptions: { input: [page('plain'), page('react'), page('states')] },
  },
  preview: { host: '127.0.0.1', port: 4174, strictPort: true },
});
