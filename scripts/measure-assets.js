// Prints the size of each part of the demo build, raw and compressed, as a Markdown table.
// Requires `npm run build` first.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { brotliCompressSync, constants, gzipSync } from 'node:zlib';

const dist = join(import.meta.dirname, '..', 'examples', 'demo', 'dist');
const groups = [
  ['Page script (engine, chat component, semantic client)', /^assets\/.*\.js$/],
  ['Knowledge and manifest', /^[a-f0-9]{16}\/assistant\/(knowledge|manifest)\.json$/],
  ['Semantic vectors and index', /^[a-f0-9]{16}\/assistant\/semantic\//],
  ['Worker', /semantic-worker\.js$/],
  ['Tokenizer', /tokenizer.*\.json$/],
  ['WebAssembly runtime', /\.wasm$/],
  ['Model weights', /\.onnx$/],
];

function* files(folder) {
  for (const name of readdirSync(folder)) {
    const path = join(folder, name);
    if (statSync(path).isDirectory()) yield* files(path);
    else yield relative(dist, path).replaceAll('\\', '/');
  }
}

const totals = new Map(groups.map(([label]) => [label, { raw: 0, gzip: 0, brotli: 0 }]));
for (const path of files(dist)) {
  const group = groups.find(([, pattern]) => pattern.test(path));
  if (!group) continue;
  const data = readFileSync(join(dist, path));
  const total = totals.get(group[0]);
  total.raw += data.length;
  total.gzip += gzipSync(data, { level: 9 }).length;
  total.brotli += brotliCompressSync(data, {
    params: {
      [constants.BROTLI_PARAM_QUALITY]: 11,
      [constants.BROTLI_PARAM_SIZE_HINT]: data.length,
    },
  }).length;
}

const size = (bytes) =>
  bytes >= 100_000 ? `${(bytes / 1e6).toFixed(2)} MB` : `${(bytes / 1e3).toFixed(1)} kB`;
const rows = [...totals].map(
  ([label, t]) => `| ${label} | ${size(t.raw)} | ${size(t.gzip)} | ${size(t.brotli)} |`,
);
const sum = (key, from = 0, to = totals.size) =>
  [...totals.values()].slice(from, to).reduce((total, t) => total + t[key], 0);
const keyword = groups.findIndex(([label]) => label === 'Semantic vectors and index');
console.log('| Part | Size | gzip | Brotli |');
console.log('|---|---|---|---|');
console.log(rows.join('\n'));
console.log(
  `| **Keyword matching only** | **${size(sum('raw', 0, keyword))}** | **${size(sum('gzip', 0, keyword))}** | **${size(sum('brotli', 0, keyword))}** |`,
);
console.log(
  `| **With semantic search** | **${size(sum('raw'))}** | **${size(sum('gzip'))}** | **${size(sum('brotli'))}** |`,
);
