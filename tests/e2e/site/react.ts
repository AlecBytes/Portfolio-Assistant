import { createElement, StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import knowledge from '../../../examples/demo/knowledge-base.json' with { type: 'json' };
import { definePortfolioAssistant } from '../../../src/ui/index.js';

// Registered explicitly on the client, as a server-rendered React app would.
definePortfolioAssistant();

function App() {
  const [theme, setTheme] = useState<'light' | 'dark'>('dark');
  return createElement(
    'main',
    null,
    createElement('h1', null, 'React page'),
    createElement(
      'button',
      {
        type: 'button',
        onClick: () => {
          setTheme(theme === 'dark' ? 'light' : 'dark');
        },
      },
      'Toggle theme',
    ),
    // React 19 sets properties on custom elements, so objects and arrays pass through.
    createElement('portfolio-assistant', {
      heading: 'React assistant',
      theme,
      knowledge,
      suggestions: ['Where does Morgan work?'],
      engineOptions: { semanticWaitMs: 500 },
    }),
  );
}

const root = document.querySelector('#root');
if (root) createRoot(root).render(createElement(StrictMode, null, createElement(App)));
