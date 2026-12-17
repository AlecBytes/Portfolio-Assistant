import { createAssistantEngine } from '../../src/core/index.js';
import { createSemanticRetriever, type SemanticStatus } from '../../src/semantic/index.js';
import '../../src/ui/define.js';

// Compiled by `npm run prepare:demo` into public/assistant, served beside this page.
const knowledgeUrl = 'assistant/';
const modelUrl = 'assistant/model/';

const form = document.querySelector<HTMLFormElement>('#search');
const input = document.querySelector<HTMLInputElement>('#question');
const status = document.querySelector('#semantic-status');
const answerOutput = document.querySelector('#answer');
const semanticOutput = document.querySelector('#semantic');
if (!form || !input || !status || !answerOutput || !semanticOutput) {
  throw new Error('The demo page is missing elements.');
}

const knowledge: unknown = await (await fetch(`${knowledgeUrl}knowledge.json`)).json();
const semantic = createSemanticRetriever({
  knowledgeUrl,
  modelUrl,
  onStatus: (next) => {
    status.textContent = describe(next);
  },
});
// The engine uses semantic search once it is ready, and answers lexically until then.
const engine = createAssistantEngine(knowledge, { semantic });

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
  answerOutput.textContent = '';
  semanticOutput.textContent = '';
  // The first question starts loading the model in the background; it does not wait for it.
  semantic.load().catch(() => undefined);
  void engine.query(question).then(async (result) => {
    answerOutput.textContent = JSON.stringify(result, null, 2);
    // Raw matches, for comparison. Asked after the engine, so that neither replaces the other.
    try {
      semanticOutput.textContent = JSON.stringify(await semantic.retrieve(question), null, 2);
    } catch (error) {
      semanticOutput.textContent = `Not available: ${error instanceof Error ? error.message : String(error)}`;
    }
  });
});
