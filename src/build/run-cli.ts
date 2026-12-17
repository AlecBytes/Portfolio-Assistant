import { parseArgs } from 'node:util';
import { VERSION } from '../core/index.js';

export interface CliOutput {
  stdout: (text: string) => void;
  stderr: (text: string) => void;
}

const HELP = `Usage: portfolio-assistant [options]

Options:
  -h, --help     Show this help
  -v, --version  Show the version

Knowledge base commands are not implemented yet.`;

/** Runs the CLI with the given arguments and returns the process exit code. */
export function runCli(args: readonly string[], output: CliOutput): number {
  let parsed;
  try {
    parsed = parseArgs({
      args: [...args],
      allowPositionals: true,
      options: {
        help: { type: 'boolean', short: 'h' },
        version: { type: 'boolean', short: 'v' },
      },
    });
  } catch (error) {
    output.stderr(error instanceof Error ? error.message : String(error));
    return 2;
  }

  const [command] = parsed.positionals;
  if (command !== undefined) {
    output.stderr(`Unknown command: ${command}\n\n${HELP}`);
    return 2;
  }
  output.stdout(parsed.values.version ? VERSION : HELP);
  return 0;
}
