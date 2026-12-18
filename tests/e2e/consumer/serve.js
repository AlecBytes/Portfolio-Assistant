// Builds a site the way a consumer would, from the packed package, and serves it for the browser
// tests: install the tarball and onnxruntime-web, prepare the model and compile knowledge with the
// package's CLI, bundle with Vite under a non-root base path, then preview. Requires
// `npm run build:lib` first, and npm's cache or network access for the package's dependencies.
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { build, preview } from 'vite';

const root = join(import.meta.dirname, '..', '..', '..');
const site = join(root, 'node_modules', '.cache', 'portfolio-assistant-consumer');
const base = '/apps/portfolio/';
// Run through npm or npx, which both set this; npx's own script sits beside npm's.
const npm = process.env.npm_execpath?.replace(/npx-cli\.js$/, 'npm-cli.js');
if (!npm) throw new Error('Run the browser tests through npm: npm run test:e2e');
const run = (...args) =>
  execFileSync(process.execPath, args, { cwd: site, stdio: ['ignore', 'ignore', 'inherit'] });

rmSync(site, { recursive: true, force: true });
mkdirSync(site, { recursive: true });
const [packed] = JSON.parse(
  execFileSync(process.execPath, [npm, 'pack', '--json', '--pack-destination', site], {
    cwd: root,
    encoding: 'utf8',
  }),
);
writeFileSync(join(site, 'package.json'), '{ "private": true, "type": "module" }');
run(npm, 'install', '--no-audit', '--no-fund', `./${packed.filename}`, 'onnxruntime-web@1.31.1');

const cli = join('node_modules', '@alecbytes', 'portfolio-assistant', 'dist', 'build', 'cli.js');
const cache = join(root, 'node_modules', '.cache', 'portfolio-assistant');
run(cli, 'prepare-model', '--out', 'public/assistant/model', '--cache', cache);
run(
  cli,
  'compile',
  join(root, 'tests', 'evaluation', 'held-out-profile.json'),
  ...['--semantic', 'public/assistant/model', '--out', 'public/assistant'],
);

writeFileSync(
  join(site, 'index.html'),
  `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Consumer site</title>
    <link rel="icon" href="data:," />
  </head>
  <body>
    <main>
      <h1>Casey Example</h1>
      <portfolio-assistant heading="Ask about Casey"></portfolio-assistant>
    </main>
    <script type="module" src="./main.js"></script>
  </body>
</html>
`,
);
writeFileSync(
  join(site, 'main.js'),
  `import '@alecbytes/portfolio-assistant/ui/define';
import { createSemanticRetriever } from '@alecbytes/portfolio-assistant/semantic';

const assets = import.meta.env.BASE_URL + 'assistant/';
const assistant = document.querySelector('portfolio-assistant');
assistant.semantic = createSemanticRetriever({ knowledgeUrl: assets, modelUrl: assets + 'model/' });
assistant.knowledge = await (await fetch(assets + 'knowledge.json')).json();
`,
);

const config = {
  root: site,
  base,
  configFile: false,
  logLevel: 'warn',
  build: { target: 'es2022' },
  preview: { host: '127.0.0.1', port: 4175, strictPort: true },
};
await build(config);
const server = await preview(config);
server.printUrls();
