#!/usr/bin/env node
import { runCli } from './run-cli.js';

process.exitCode = await runCli(process.argv.slice(2), {
  stdout: (text) => {
    console.log(text);
  },
  stderr: (text) => {
    console.error(text);
  },
});
