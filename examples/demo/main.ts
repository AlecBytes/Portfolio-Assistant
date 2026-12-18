import { createSemanticRetriever } from '../../src/semantic/index.js';
import '../../src/ui/define.js';

// Compiled by `npm run prepare:demo` into public/assistant, served beside this page.
const knowledgeUrl = 'assistant/';
const modelUrl = 'assistant/model/';

const assistant = document.querySelector('portfolio-assistant');
const appearance = document.querySelector<HTMLFormElement>('#appearance');
if (!assistant || !appearance) throw new Error('The demo page is missing elements.');

// The model loads when the visitor opens the assistant or focuses the question box. Until it is
// ready, and if it fails, the assistant answers with keyword matching.
assistant.semantic = createSemanticRetriever({ knowledgeUrl, modelUrl });
assistant.knowledge = await (await fetch(`${knowledgeUrl}knowledge.json`)).json();

appearance.addEventListener('change', () => {
  const data = new FormData(appearance);
  assistant.mode = data.get('mode') === 'floating' ? 'floating' : 'inline';
  const theme = data.get('theme');
  assistant.theme = theme === 'light' || theme === 'dark' ? theme : 'system';
});
