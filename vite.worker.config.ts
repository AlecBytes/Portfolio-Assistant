import { defineConfig, type Plugin } from 'vite';

const WASM_REFERENCE = 'new URL("ort-wasm-simd-threaded.wasm",import.meta.url)';

/**
 * ONNX Runtime refers to its WebAssembly binary with `new URL(..., import.meta.url)`, which Vite
 * would inline as base64. The worker passes the binary to ONNX Runtime itself, so the reference is
 * made opaque to Vite, and the build fails if a binary is inlined anyway.
 */
function keepWasmExternal(): Plugin {
  return {
    name: 'keep-wasm-external',
    enforce: 'pre',
    transform(code, id) {
      if (!id.includes('onnxruntime-web') || !code.includes(WASM_REFERENCE)) return null;
      return code.replaceAll(
        WASM_REFERENCE,
        WASM_REFERENCE.replace('import.meta.url', 'self.location.href'),
      );
    },
    generateBundle(_, bundle) {
      for (const output of Object.values(bundle)) {
        if (output.type === 'chunk' && output.code.includes('data:application/wasm')) {
          this.error(`${output.fileName} contains an inlined WebAssembly binary.`);
        }
      }
    },
  };
}

// The semantic search worker is one self-contained file, served from the site with the model.
export default defineConfig({
  publicDir: false,
  plugins: [keepWasmExternal()],
  build: {
    target: 'es2022',
    outDir: 'dist/worker',
    emptyOutDir: false,
    minify: true,
    lib: {
      entry: 'src/worker/semantic-worker.ts',
      formats: ['es'],
      fileName: () => 'semantic-worker.js',
    },
  },
});
