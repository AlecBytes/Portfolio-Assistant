import { createSemanticRetriever } from '../../src/semantic/index.js';
import '../../src/ui/define.js';

declare const __ASSISTANT_URL__: string;
const knowledgeUrl = __ASSISTANT_URL__;
const modelUrl = knowledgeUrl + 'model/';

const assistant = document.querySelector('portfolio-assistant');
const appearance = document.querySelector<HTMLFormElement>('#appearance');
const example = document.querySelector<HTMLElement>('#example');
const copy = document.querySelector<HTMLButtonElement>('#copy');
if (!assistant || !appearance || !example || !copy)
  throw new Error('The demo page is missing elements.');

const configure = () => {
  const data = new FormData(appearance);
  assistant.mode = data.get('mode') === 'floating' ? 'floating' : 'inline';
  const theme = data.get('theme');
  assistant.theme = theme === 'light' || theme === 'dark' ? theme : 'system';
  copy.textContent = 'Copy example';
  example.textContent = `<portfolio-assistant mode="${assistant.mode}" theme="${assistant.theme}"
  style="--pa-color-accent: #126351"></portfolio-assistant>
<script type="module">
  import '@alecbytes/portfolio-assistant/ui/define';
  import { createSemanticRetriever } from '@alecbytes/portfolio-assistant/semantic';

  const chat = document.querySelector('portfolio-assistant');
  const knowledgeUrl = import.meta.env.BASE_URL + 'assistant/';
  chat.semantic = createSemanticRetriever({ knowledgeUrl, modelUrl: knowledgeUrl + 'model/' });
  chat.knowledge = await (await fetch(knowledgeUrl + 'knowledge.json')).json();
</script>`;
};
configure();
appearance.addEventListener('change', configure);
const copyExample = async () => {
  try {
    await navigator.clipboard.writeText(example.textContent);
    copy.textContent = 'Copied!';
  } catch {
    window.getSelection()?.selectAllChildren(example);
    copy.textContent = 'Selected for manual copy';
  }
};
copy.addEventListener('click', () => {
  void copyExample();
});

assistant.semantic = createSemanticRetriever({ knowledgeUrl, modelUrl });
assistant.knowledge = await (await fetch(knowledgeUrl + 'knowledge.json')).json();
