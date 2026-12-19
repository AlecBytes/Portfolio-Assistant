import { createSemanticRetriever } from '../../src/semantic/index.js';
import '../../src/ui/define.js';

declare const __ASSISTANT_URL__: string;
const knowledgeUrl = __ASSISTANT_URL__;
const modelUrl = knowledgeUrl + 'model/';

const assistant = document.querySelector('portfolio-assistant');
const appearance = document.querySelector<HTMLFormElement>('#appearance');
if (!assistant || !appearance) throw new Error('The demo page is missing elements.');

const configure = () => {
  const data = new FormData(appearance);
  assistant.mode = data.get('mode') === 'floating' ? 'floating' : 'inline';
  const theme = data.get('theme');
  assistant.theme = theme === 'light' || theme === 'dark' ? theme : 'system';
};
configure();
appearance.addEventListener('change', configure);

assistant.semantic = createSemanticRetriever({ knowledgeUrl, modelUrl });
assistant.knowledge = await (await fetch(knowledgeUrl + 'knowledge.json')).json();
