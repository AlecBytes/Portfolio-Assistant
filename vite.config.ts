import { defineConfig } from 'vite';

// Library build. The worker (vite.worker.config.ts) and the demo (examples/demo) have their own.
export default defineConfig({
  publicDir: false,
  build: {
    target: 'es2022',
    minify: false,
    sourcemap: true,
    lib: {
      entry: {
        'core/index': 'src/core/index.ts',
        'semantic/index': 'src/semantic/index.ts',
        'ui/index': 'src/ui/index.ts',
        'ui/define': 'src/ui/define.ts',
        'build/index': 'src/build/index.ts',
        'build/cli': 'src/build/cli.ts',
      },
      formats: ['es'],
    },
    rolldownOptions: {
      external: [
        /^node:/,
        /^lit(\/|$)/,
        'minisearch',
        /^onnxruntime-web(\/|$)/,
        '@huggingface/tokenizers',
      ],
      output: {
        entryFileNames: '[name].js',
        chunkFileNames: 'chunks/[name]-[hash].js',
      },
    },
  },
});
