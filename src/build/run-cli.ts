import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { KnowledgeBaseError, VERSION, type KnowledgeBaseIssue } from '../core/index.js';
import { compileKnowledgeBase } from './compile.js';

export interface CliOutput {
  stdout: (text: string) => void;
  stderr: (text: string) => void;
}

const MAX_SOURCE_MEGABYTES = 4;

const HELP = `Usage: portfolio-assistant <command> [options]

Commands:
  validate <file>             Check a knowledge base file
  compile <file> --out <dir>  Check it, then write the files to deploy

Options:
  -o, --out <dir>  Output folder for compile
  -h, --help       Show this help
  -v, --version    Show the version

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

  if (command !== 'validate' && command !== 'compile') {
    throw new CliError(`Unknown command: ${command}\n\n${HELP}`, 2);
  }
  if (file === undefined || extra.length > 0) {
    throw new CliError(`${command} needs exactly one knowledge base file.`, 2);
  }
  if (command === 'validate') {
    if (values.out !== undefined) throw new CliError('validate does not use --out.', 2);
    const { manifest } = await compileKnowledgeBase(await readSource(file));
    return `Valid. Entries: ${String(manifest.entryCount)}`;
  }
  if (!values.out) throw new CliError('compile needs an output folder: --out <dir>', 2);
  return compile(file, values.out);
}

async function compile(file: string, outputFolder: string): Promise<string> {
  const { manifest, files } = await compileKnowledgeBase(await readSource(file));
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
