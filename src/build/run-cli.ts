import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { KnowledgeBaseError, VERSION, type KnowledgeBaseIssue } from '../core/index.js';
import { compileKnowledgeBase, type ArtifactGenerator } from './compile.js';
import { ModelAssetError, prepareModel, semanticArtifact } from './semantic.js';

export interface CliOutput {
  stdout: (text: string) => void;
  stderr: (text: string) => void;
}

const MAX_SOURCE_MEGABYTES = 4;

const HELP = `Usage: portfolio-assistant <command> [options]

Commands:
  validate <file>             Check a knowledge base file
  compile <file> --out <dir>  Check it, then write the files to deploy
  prepare-model --out <dir>   Write the files a browser needs for semantic search

Options:
  -o, --out <dir>         Output folder
  -s, --semantic <dir>    For compile: add vectors, using a folder from prepare-model
  -c, --cache <dir>       For prepare-model: where to keep downloads
                          (default: node_modules/.cache/portfolio-assistant)
  -h, --help              Show this help
  -v, --version           Show the version

prepare-model downloads the pinned model from huggingface.co once, and needs
onnxruntime-web installed. Browsers then load every file from your own site.

Everything in a knowledge base becomes public: any visitor can read the deployed files.`;

/** A problem the user can fix, reported without a stack trace. */
class CliError extends Error {
  constructor(
    message: string,
    readonly exitCode: 1 | 2,
  ) {
    super(message);
  }
}

/**
 * Runs the command-line tool and returns the process exit code: 0 for success, 1 for an invalid
 * knowledge base or a file problem, and 2 for incorrect usage.
 */
export async function runCli(args: readonly string[], output: CliOutput): Promise<number> {
  try {
    output.stdout(await run(args));
    return 0;
  } catch (error) {
    if (error instanceof KnowledgeBaseError) {
      output.stderr([error.message, ...error.issues.map(formatIssue)].join('\n'));
      return 1;
    }
    if (error instanceof ModelAssetError) {
      output.stderr(error.message);
      return 1;
    }
    if (error instanceof CliError) {
      output.stderr(error.message);
      return error.exitCode;
    }
    throw error;
  }
}

async function run(args: readonly string[]): Promise<string> {
  const { values, positionals } = parse(args);
  const [command, file, ...extra] = positionals;
  if (values.version) return VERSION;
  if (values.help || command === undefined) return HELP;

  if (command === 'prepare-model') {
    if (file !== undefined) throw new CliError('prepare-model takes no file.', 2);
    if (!values.out) throw new CliError('prepare-model needs an output folder: --out <dir>', 2);
    const cacheDir = values.cache ?? join('node_modules', '.cache', 'portfolio-assistant');
    const written = await prepareModel({
      outDir: values.out,
      cacheDir,
      log: (text) => {
        console.error(text);
      },
    });
    return [
      'Prepared semantic search files:',
      ...written.map((name) => `  ${join(values.out ?? '', name)}`),
    ].join('\n');
  }
  if (values.cache !== undefined) throw new CliError('Only prepare-model uses --cache.', 2);
  if (command !== 'validate' && command !== 'compile') {
    throw new CliError(`Unknown command: ${command}\n\n${HELP}`, 2);
  }
  if (file === undefined || extra.length > 0) {
    throw new CliError(`${command} needs exactly one knowledge base file.`, 2);
  }
  if (command === 'validate') {
    if (values.out !== undefined || values.semantic !== undefined) {
      throw new CliError('validate does not use --out or --semantic.', 2);
    }
    const { manifest } = await compileKnowledgeBase(await readSource(file));
    return `Valid. Entries: ${String(manifest.entryCount)}`;
  }
  if (!values.out) throw new CliError('compile needs an output folder: --out <dir>', 2);
  const generators = values.semantic === undefined ? [] : [semanticArtifact(values.semantic)];
  return compile(file, values.out, generators);
}

async function compile(
  file: string,
  outputFolder: string,
  generators: ArtifactGenerator[],
): Promise<string> {
  const { manifest, files } = await compileKnowledgeBase(await readSource(file), generators);
  const targets = files.map(({ path, data }) => ({ path: join(outputFolder, path), data }));
  if (targets.some(({ path }) => resolve(path) === resolve(file))) {
    throw new CliError('The output would overwrite the source file. Choose another folder.', 2);
  }
  try {
    for (const { path, data } of targets) {
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, data);
    }
  } catch (error) {
    throw new CliError(`Cannot write to the output folder: ${messageOf(error)}`, 1);
  }
  return [
    `Compiled. Entries: ${String(manifest.entryCount)}`,
    `Content hash: ${manifest.contentHash}`,
    ...targets.map(({ path }) => `  ${path}`),
  ].join('\n');
}

function parse(args: readonly string[]) {
  try {
    return parseArgs({
      args: [...args],
      allowPositionals: true,
      options: {
        out: { type: 'string', short: 'o' },
        semantic: { type: 'string', short: 's' },
        cache: { type: 'string', short: 'c' },
        help: { type: 'boolean', short: 'h' },
        version: { type: 'boolean', short: 'v' },
      },
    });
  } catch (error) {
    throw new CliError(messageOf(error), 2);
  }
}

async function readSource(file: string): Promise<unknown> {
  let text: string;
  try {
    const { size } = await stat(file);
    if (size > MAX_SOURCE_MEGABYTES * 1024 * 1024) {
      throw new Error(`the file is larger than ${String(MAX_SOURCE_MEGABYTES)} MB`);
    }
    text = await readFile(file, 'utf8');
  } catch (error) {
    throw new CliError(`Cannot read the knowledge base: ${messageOf(error)}`, 1);
  }
  try {
    // Some Windows editors add a byte order mark, which JSON.parse rejects.
    return JSON.parse(text.replace(/^\ufeff/, '')) as unknown;
  } catch (error) {
    throw new CliError(`The knowledge base is not valid JSON: ${messageOf(error)}`, 1);
  }
}

function formatIssue({ path, message, entryId }: KnowledgeBaseIssue): string {
  const entry = entryId === undefined ? '' : ` (entry "${entryId}")`;
  return `  ${path || 'document'}${entry}: ${message}`;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
