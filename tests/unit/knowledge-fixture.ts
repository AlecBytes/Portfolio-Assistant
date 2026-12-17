import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const samplePath = fileURLToPath(
  new URL('../../examples/demo/knowledge-base.json', import.meta.url),
);

export function readSample(): unknown {
  return JSON.parse(readFileSync(samplePath, 'utf8'));
}

export function createEntry(id: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    title: 'Example project',
    answer: 'Morgan built a fictional task organizer.',
    category: 'projects',
    ...overrides,
  };
}

/** A valid knowledge base with the entries "first" and "second". */
export function createSource() {
  return {
    schemaVersion: 1,
    profile: { displayName: 'Morgan Example', locale: 'en' },
    entries: [createEntry('first'), createEntry('second')],
  };
}

/** The same knowledge base with fields of the first entry replaced. */
export function withEntry(overrides: Record<string, unknown>) {
  return { ...createSource(), entries: [createEntry('first', overrides), createEntry('second')] };
}
