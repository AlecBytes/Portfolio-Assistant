import { createAssistantEngine } from '../../src/core/index.js';
import { createSemanticRetriever, type SemanticStatus } from '../../src/semantic/index.js';
import '../../src/ui/define.js';

// Compiled by `npm run prepare:demo` into public/assistant, served beside this page.
const knowledgeUrl = 'assistant/';
const modelUrl = 'assistant/model/';

const form = document.querySelector<HTMLFormElement>('#search');
const input = document.querySelector<HTMLInputElement>('#question');
const status = document.querySelector('#semantic-status');
const lexicalOutput = document.querySelector('#lexical');
const semanticOutput = document.querySelector('#semantic');
if (!form || !input || !status || !lexicalOutput || !semanticOutput) {
  throw new Error('The demo page is missing elements.');
}

const knowledge: unknown = await (await fetch(`${knowledgeUrl}knowledge.json`)).json();
const engine = createAssistantEngine(knowledge);
const semantic = createSemanticRetriever({
  knowledgeUrl,
  modelUrl,
  onStatus: (next) => {
    status.textContent = describe(next);
  },
});

function describe(next: SemanticStatus): string {
  switch (next.state) {
    case 'loading':
      return next.totalBytes
        ? `loading ${String(Math.round((100 * next.loadedBytes) / next.totalBytes))}%`
        : 'loading';
    case 'unavailable':
      return `unavailable (${next.reason})`;
    default:
      return next.state;
  }
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  const question = input.value;
  // Keyword search answers at once; semantic search follows when it is ready.
  void engine.query(question).then((result) => {
    lexicalOutput.textContent = JSON.stringify(result, null, 2);
  });
  semanticOutput.textContent = '';
  semantic.retrieve(question).then(
    (matches) => {
      semanticOutput.textContent = JSON.stringify(matches, null, 2);
    },
    (error: unknown) => {
      semanticOutput.textContent = `Not available: ${error instanceof Error ? error.message : String(error)}`;
    },
  );
});
