// Packs the library, installs the tarball in an empty project and checks it as a consumer would.
// Requires `npm run build:lib` first.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { build } from 'vite';

const root = join(import.meta.dirname, '..');
const npmCli = process.env.npm_execpath;
assert(npmCli, 'Run this through npm: npm run verify:package');

const tscCli = join(
  dirname(createRequire(import.meta.url).resolve('typescript/package.json')),
  'bin/tsc',
);
const consumer = mkdtempSync(join(tmpdir(), 'portfolio-assistant-'));
const node = (...args) =>
  execFileSync(process.execPath, args, {
    cwd: consumer,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit'],
  });

async function bundle(source) {
  writeFileSync(join(consumer, 'entry.js'), source);
  const result = await build({
    root: consumer,
    configFile: false,
    logLevel: 'error',
    build: { write: false, rolldownOptions: { input: join(consumer, 'entry.js') } },
  });
  return result.output.map((file) => file.code ?? '').join('\n');
}

try {
  const [packed] = Object.values(
    JSON.parse(
      execFileSync(process.execPath, [npmCli, 'pack', '--json', '--pack-destination', consumer], {
        cwd: root,
        encoding: 'utf8',
      }),
    ),
  );
  assert(
    packed.files.some(({ path }) => path === 'dist/worker/semantic-worker.js'),
    'The worker is missing from the package.',
  );
  for (const { path } of packed.files) {
    assert.match(path, /^(dist\/|package\.json$|README\.md$|LICENSE$)/, `Unexpected file: ${path}`);
  }

  writeFileSync(join(consumer, 'package.json'), '{ "private": true, "type": "module" }');
  node(npmCli, 'install', '--no-audit', '--no-fund', '--ignore-scripts', `./${packed.filename}`);

  const sample = join(root, 'examples/demo/knowledge-base.json');
  // Node: core answers questions without any browser or network global; the UI registers nothing.
  writeFileSync(
    join(consumer, 'node.js'),
    `import assert from 'node:assert/strict';
    const traps = ['window', 'document', 'customElements', 'HTMLElement', 'Worker', 'fetch'];
    const originals = traps.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]);
    for (const name of traps) {
      Object.defineProperty(globalThis, name, {
        configurable: true,
        get() { throw new Error('core accessed ' + name); },
      });
    }
    const core = await import('@alecbytes/portfolio-assistant');
    const engine = core.createAssistantEngine(${readFileSync(sample, 'utf8')});
    const answer = await engine.query('What is Trail Log built with?');
    for (const [name, original] of originals) {
      delete globalThis[name];
      if (original) Object.defineProperty(globalThis, name, original);
    }
    assert.equal(answer.status, 'answered');
    assert.equal(answer.blocks[0].entryId, 'project-trail-log');
    assert.equal(core.VERSION, '${packed.version}');
    const ui = await import('@alecbytes/portfolio-assistant/ui');
    assert.equal(globalThis.customElements?.get(ui.DEFAULT_TAG_NAME), undefined);
    const { runCli } = await import('@alecbytes/portfolio-assistant/build');
    assert.equal(typeof runCli, 'function');`,
  );
  node('node.js');
  const bin = 'node_modules/@alecbytes/portfolio-assistant/dist/build/cli.js';
  assert.equal(node(bin, '--version').trim(), packed.version);
  assert.match(node(bin, 'compile', sample, '--out', 'knowledge'), /^Compiled/);

  // Semantic search needs the optional onnxruntime-web, and says how to install it.
  const prepare = spawnSync(process.execPath, [bin, 'prepare-model', '--out', 'model'], {
    cwd: consumer,
    encoding: 'utf8',
  });
  const missingRuntime = prepare.stderr;
  assert.equal(prepare.status, 1);
  assert.match(missingRuntime, /npm install onnxruntime-web@/);

  // Types resolve for both common module resolution modes.
  writeFileSync(
    join(consumer, 'types.ts'),
    `import { VERSION } from '@alecbytes/portfolio-assistant';
    import { definePortfolioAssistant } from '@alecbytes/portfolio-assistant/ui';
    import { createSemanticRetriever } from '@alecbytes/portfolio-assistant/semantic';
    import '@alecbytes/portfolio-assistant/ui/define';
    import { runCli } from '@alecbytes/portfolio-assistant/build';
    export const version: string = VERSION;
    export const semantic = createSemanticRetriever({ knowledgeUrl: '/a/', modelUrl: '/m/' }).status;
    export const define: (tagName?: string) => void = definePortfolioAssistant;
    export const heading: string = document.createElement('portfolio-assistant').heading;
    export const run: (args: string[], output: never) => Promise<number> = runCli;`,
  );
  for (const [module, moduleResolution] of [
    ['NodeNext', 'NodeNext'],
    ['ESNext', 'Bundler'],
  ]) {
    node(
      ...[tscCli, '--noEmit', '--strict', '--target', 'ES2022'],
      ...['--module', module, '--moduleResolution', moduleResolution, 'types.ts'],
    );
  }

  // Browser bundles: core stays headless, unused UI is dropped, registration is kept.
  const name = '@alecbytes/portfolio-assistant';
  const registration = /customElements\.define/;
  const core = await bundle(`import { VERSION } from '${name}'; console.log(VERSION);`);
  assert(core.includes(packed.version));
  assert.doesNotMatch(core, /customElements|HTMLElement|document|fetch\(|new Worker|\.onnx|\.wasm/);
  // The engine and validation run in browsers, so they must not pull in Node code.
  const engine = await bundle(
    `import { createAssistantEngine } from '${name}'; console.log(createAssistantEngine({}));`,
  );
  assert.match(engine, /schemaVersion/);
  assert.doesNotMatch(engine, /["'`]node:|createHash|browser-external|new Worker|customElements/);
  // The semantic client is small: the model runtime lives in the separately served worker.
  const client = await bundle(
    `import { createSemanticRetriever } from '${name}/semantic'; console.log(createSemanticRetriever);`,
  );
  assert(client.length < 20_000, `The semantic client is ${String(client.length)} bytes.`);
  assert.doesNotMatch(client, /InferenceSession|onnxruntime|minisearch/i);
  assert.doesNotMatch(await bundle(`import '${name}/ui';`), registration);
  assert.match(await bundle(`import '${name}/ui/define';`), registration);

  console.log(`Package OK: ${packed.files.length} files, ${packed.size} bytes packed`);
} finally {
  rmSync(consumer, { recursive: true, force: true });
}
