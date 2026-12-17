// An engine and semantic source that the tests control, to reach states the real ones rarely show.
import type { AssistantEngine, QueryResult } from '../../../src/core/index.js';
import '../../../src/ui/define.js';
import type { SemanticState } from '../../../src/ui/index.js';

interface Pending {
  question: string;
  resolve: (result: QueryResult) => void;
  reject: (error: Error) => void;
}

const pending: Pending[] = [];
let resets = 0;
let status: SemanticState = { state: 'idle' };
const listeners = new Set<(status: SemanticState) => void>();
let loads = 0;

const engine: AssistantEngine = {
  query: (question) =>
    new Promise((resolve, reject) => {
      pending.push({ question, resolve, reject });
    }),
  get conversation() {
    return { entityIds: [], entryIds: [], recentTurns: [] };
  },
  reset: () => {
    resets++;
  },
  dispose: () => undefined,
};

const semantic = {
  get status() {
    return status;
  },
  retrieve: () => Promise.resolve([]),
  load: () => {
    loads++;
    return new Promise<void>(() => undefined);
  },
  subscribe: (listener: (next: SemanticState) => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};

const fixture = {
  questions: () => pending.map((item) => item.question),
  resolve: (result: QueryResult) => pending.shift()?.resolve(result),
  reject: () => pending.shift()?.reject(new Error('Engine failed')),
  resets: () => resets,
  loads: () => loads,
  setStatus: (next: SemanticState) => {
    status = next;
    for (const listener of listeners) listener(next);
  },
  errors: [] as string[],
};

declare global {
  interface Window {
    fixture: typeof fixture;
  }
}
window.fixture = fixture;

const assistant = document.querySelector('portfolio-assistant');
if (assistant) {
  assistant.addEventListener('assistant-error', () => fixture.errors.push('assistant-error'));
  if (new URLSearchParams(location.search).has('invalid')) {
    assistant.knowledge = { schemaVersion: 1, entries: 'not a list' };
  } else {
    assistant.semantic = semantic;
    assistant.engine = engine;
    assistant.suggestions = ['What is Trail Log?'];
  }
}
