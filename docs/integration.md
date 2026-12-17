# Consumer integration

## Generic integration
1. Install a version-pinned package (a local tarball or tagged release during beta; npm after approval).
2. Write and review public JSON entries per [knowledge base](knowledge-base.md).
3. Run the build CLI to validate and compile the knowledge, and optionally prepare the model and embed the entries; serve the output, the model files and the worker from your own origin.
4. Load the knowledge on the client and give it to the engine or the [chat component](chat-interface.md). Register the component in browser code only.
5. Customize text, suggestions and theme; check keyboard use, mobile widths and the keyword-only fallback.
6. Run production network and privacy checks. Rebuild whenever the knowledge or model configuration changes.

A consumer never needs inference keys or service accounts.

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
