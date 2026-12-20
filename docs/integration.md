# Consumer integration

## Generic integration
1. Install a version-pinned package (a local tarball or tagged release during beta; npm after approval).
2. Write and review public JSON entries per [knowledge base](knowledge-base.md).
3. Run the build CLI to validate and compile the knowledge, and optionally prepare the model and embed the entries; serve the output, the model files and the worker from your own origin.
4. Load the knowledge on the client and give it to the engine or the [chat component](chat-interface.md). Register the component in browser code only.
5. Customize text, suggestions and theme; check keyboard use, mobile widths and the keyword-only fallback.
6. Run production network and privacy checks. Rebuild whenever the knowledge or model configuration changes.

A consumer never needs inference keys or service accounts.

## Install on a Vite site
This walkthrough adds the assistant to an existing [Vite](https://vite.dev) site, with semantic search. The package is not on the npm registry yet, so you build it from this repository. You need Git and Node 24.

1. Build the package:

   ```sh
   git clone https://github.com/AlecBytes/Portfolio-Assistant.git
   cd Portfolio-Assistant
   npm ci
   npm run build:lib
   npm pack
   ```

   This creates `alecbytes-portfolio-assistant-0.0.0.tgz`. The version in the name may differ.

2. Copy the tarball and the fictional [sample knowledge-base.json](../examples/demo/knowledge-base.json) into your site's root folder. Run the remaining commands there:

   ```sh
   npm install ./alecbytes-portfolio-assistant-0.0.0.tgz onnxruntime-web@1.31.1
   ```

   Keep the tarball with your site: `package.json` refers to it.

3. Prepare the model files and compile the knowledge base:

   ```sh
   npx portfolio-assistant prepare-model --out public/assistant/model
   npx portfolio-assistant compile knowledge-base.json --semantic public/assistant/model --out public/assistant
   ```

   `prepare-model` downloads the 23 MB model once and writes every model file the browser needs (about 39 MB). Your site serves these files itself.

4. Add the chat to the body of your `index.html`:

   ```html
   <portfolio-assistant mode="inline" theme="system" style="--pa-color-accent: #126351"></portfolio-assistant>
   <script type="module">
     import '@alecbytes/portfolio-assistant/ui/define';
     import { createSemanticRetriever } from '@alecbytes/portfolio-assistant/semantic';

     const chat = document.querySelector('portfolio-assistant');
     const knowledgeUrl = import.meta.env.BASE_URL + 'assistant/';
     chat.semantic = createSemanticRetriever({ knowledgeUrl, modelUrl: knowledgeUrl + 'model/' });
     chat.knowledge = await (await fetch(knowledgeUrl + 'knowledge.json')).json();
   </script>
   ```

5. Start the site with `npx vite`, open it and ask “What is Trail Log?”

Then make it yours:

- **Content.** Replace the sample with your own [knowledge base](knowledge-base.md), and run the `compile` command again after every change. Everything in it becomes public.
- **Layout.** `mode="inline"` fills its container. `mode="floating"` shows a button that opens the chat.
- **Theme.** `theme` is `system`, `light` or `dark`. `--pa-color-accent` sets the main color. See [all options](chat-interface.md#customization).
- **Deployment.** Build as usual. The deployed site must include the files in `public/assistant`.

For keyword search only, leave out `onnxruntime-web`, the `prepare-model` command, `--semantic public/assistant/model`, the `createSemanticRetriever` import and the `chat.semantic` line.

## Entry points
| Import | Contents |
|---|---|
| `@alecbytes/portfolio-assistant` | Headless core: [question answering](retrieval.md#engine) and knowledge base validation. No DOM, network or model access |
| `@alecbytes/portfolio-assistant/semantic` | Optional [semantic search](semantic-search.md#browser-pipeline) in a Web Worker, using model files served from your site |
| `@alecbytes/portfolio-assistant/ui` | [Component](chat-interface.md) class and `definePortfolioAssistant()`. Registers nothing on import |
| `@alecbytes/portfolio-assistant/ui/define` | Registers `<portfolio-assistant>` on import |
| `@alecbytes/portfolio-assistant/build` | [Knowledge base compiler](knowledge-base.md#build-cli), Node only. Also available as the `portfolio-assistant` command |

## Other setups
### Plain HTML
```html
<portfolio-assistant mode="floating" launcher-label="Questions?"></portfolio-assistant>
<script type="module">
  import '@alecbytes/portfolio-assistant/ui/define';
  const assistant = document.querySelector('portfolio-assistant');
  assistant.knowledge = await (await fetch('/assistant/knowledge.json')).json();
</script>
```
Bare imports need a bundler or an import map; the package bundles nothing from a CDN.

### React and Next.js
React 19 sets properties on custom elements, so objects and arrays can be passed directly. Register the element in client code only, for example in an effect or a client component that is not rendered on the server:

```tsx
'use client';
import { useEffect, useState } from 'react';

export function Assistant({ knowledge }: { knowledge: unknown }) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    void import('@alecbytes/portfolio-assistant/ui').then(({ definePortfolioAssistant }) => {
      definePortfolioAssistant();
      setReady(true);
    });
  }, []);
  return ready ? <portfolio-assistant knowledge={knowledge} theme="system" /> : null;
}
```
TypeScript needs a JSX declaration for the tag. Passing a new but equal `engineOptions` object on each render does not reset the conversation; changing `knowledge`, `engine` or `semantic` does. The React test page in `tests/e2e/site` covers this pattern without Next.js; a Next.js integration is tested in the consuming site.

## First production consumer: AlecBytes portfolio
Tracked in [AlecBytes/portfolio#24](https://github.com/AlecBytes/portfolio/issues/24). The website is a Next.js/React app; preserve its visual identity and dedicated /chatbot route rather than redesigning navigation or introducing a global popup. The real profile belongs in that repository. Derive approved content from current public résumé, project pages and verified source links; owner reviews before deployment. Distinguish experience types and planned versus shipped features. Do not copy confidential employer information or personal/private facts.

Use the package's client-only integration and content-hash build pipeline. Ensure direct visits/hydration work, no former chatbot endpoint requests, no runtime external model hosts, and no chat data captured by site analytics. Test unrelated routes and preserve demo rewrites. Remove the maintenance notice and legacy chatbot rewrite/env dependency only after replacement verification; retain rollback plan. No new OpenAI or Supabase credentials. Outstanding legacy exposure remediation is separate; do not delete old services/repos or rotate credentials without owner approval. Close old issues only after their respective requirements are verified.

## Failure and rollback
Lexical path remains useful when semantic assets are unavailable. Keep previous known-good version/config/assets available for rollback; if migration fails, preserve a maintenance/fallback page rather than routing to a broken or insecure service. Report content freshness and browser limitations honestly.
