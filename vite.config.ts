import { defineConfig } from 'vite';

// Library build. The demo has its own config in examples/demo.
export default defineConfig({
  publicDir: false,
  build: {
    target: 'es2022',
    minify: false,
    sourcemap: true,
    lib: {
      entry: {
        'core/index': 'src/core/index.ts',
        'ui/index': 'src/ui/index.ts',
        'ui/define': 'src/ui/define.ts',
        'build/index': 'src/build/index.ts',
        'build/cli': 'src/build/cli.ts',
      },
      formats: ['es'],
    },
    rolldownOptions: {
      external: [/^node:/, /^lit(\/|$)/, 'minisearch'],
      output: {
        entryFileNames: '[name].js',
        chunkFileNames: 'chunks/[name]-[hash].js',
      },
    },
  },
});
