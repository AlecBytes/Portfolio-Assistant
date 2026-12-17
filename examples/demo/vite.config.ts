import { defineConfig } from 'vite';

export default defineConfig({
  root: import.meta.dirname,
  // GitHub Pages serves the demo from this subpath.
  base: '/Portfolio-Assistant/',
  build: { target: 'es2022', outDir: 'dist', emptyOutDir: true },
});
