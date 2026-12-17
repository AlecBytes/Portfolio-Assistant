import { describe, expect, test } from 'vitest';
import { KNOWLEDGE_BASE_LIMITS as LIMITS, validateKnowledgeBase } from '../../src/core/index.js';
import { createEntry, createSource, readSample, withEntry } from './knowledge-fixture.js';

function issuesOf(input: unknown) {
  const result = validateKnowledgeBase(input);
  return result.ok ? [] : result.issues;
}

function pathsOf(input: unknown) {
  return issuesOf(input).map(({ path }) => path);
}

function validated(input: unknown) {
  const result = validateKnowledgeBase(input);
  if (!result.ok) throw new Error(JSON.stringify(result.issues));
  return result.knowledgeBase;
}

describe('valid data', () => {
  test('accepts the fictional sample, which covers the main categories', () => {
    const categories = validated(readSample()).entries.map(({ category }) => category);
    expect(new Set(categories)).toEqual(
      new Set(['experience', 'education', 'skills', 'projects', 'contact']),
    );
  });

  test('normalizes a copy and leaves the input unchanged', () => {
    const source = withEntry({ title: '  Title ', answer: 'One\r\nTwo' });
    const before = structuredClone(source);
    const knowledgeBase = validated(source);
    expect(source).toEqual(before);
    expect(knowledgeBase.suggestedQuestions).toEqual([]);
    expect(knowledgeBase.entries[0]).toEqual({
      ...createEntry('first'),
      title: 'Title',
      answer: 'One\nTwo',
      entityIds: [],
      aliases: [],
      keywords: [],
      sources: [],
      relatedIds: [],
    });
    expect(validated(knowledgeBase)).toEqual(knowledgeBase);
  });
});

describe('malformed data', () => {
  test.each([undefined, null, [[]], 'text', 1])('rejects %j as a document', (input) => {
    expect(pathsOf(input)).toEqual(['']);
  });

  test.each([undefined, 0, 2, '1'])('rejects schema version %j without more checks', (version) => {
    const issues = issuesOf({ schemaVersion: version, somethingNew: true });
    expect(issues).toHaveLength(1);
    expect(issues[0]?.path).toBe('schemaVersion');
    expect(issues[0]?.message).toContain('supports version 1');
  });

  test('rejects a missing profile and an invalid locale', () => {
    expect(pathsOf({ ...createSource(), profile: undefined })).toEqual(['profile']);
    const profile = { displayName: 'Morgan Example', locale: 'not a locale' };
    expect(pathsOf({ ...createSource(), profile })).toEqual(['profile.locale']);
  });

  test('rejects missing, empty and non-list entries', () => {
    for (const entries of [undefined, [], {}, null]) {
      expect(pathsOf({ ...createSource(), entries })).toEqual(['entries']);
    }
  });

  test.each(['id', 'title', 'answer', 'category'])('requires a nonblank %s', (field) => {
    for (const value of [undefined, '', ' \n ', 7, null]) {
      expect(pathsOf(withEntry({ [field]: value }))).toEqual([`entries[0].${field}`]);
    }
  });

  test.each(['Upper', 'a b', '-a', 'a--b', 'a_b', '../a'])('rejects the ID %j', (id) => {
    expect(pathsOf(withEntry({ id }))).toEqual(['entries[0].id']);
  });

  test('rejects wrong types inside lists', () => {
    expect(pathsOf({ ...createSource(), entries: [null] })).toEqual(['entries[0]']);
    expect(pathsOf(withEntry({ aliases: 'one', keywords: [1] }))).toEqual([
      'entries[0].aliases',
      'entries[0].keywords[0]',
    ]);
  });

  test('names unknown fields', () => {
    const [issue] = issuesOf(withEntry({ alias: ['typo'] }));
    expect(issue?.path).toBe('entries[0]');
    expect(issue?.message).toContain('(alias)');
  });

  test('rejects repeated list items', () => {
    expect(pathsOf(withEntry({ keywords: ['SQL', 'SQL '] }))).toEqual(['entries[0].keywords[1]']);
  });

  test('reports every problem with its entry, without quoting values', () => {
    const issues = issuesOf(
      withEntry({ title: 'SECRET\u0000', sources: [{ label: 'x', url: 'ftp://SECRET' }] }),
    );
    expect(issues).toMatchObject([
      { path: 'entries[0].title', entryId: 'first' },
      { path: 'entries[0].sources[0].url', entryId: 'first' },
    ]);
    expect(JSON.stringify(issues)).not.toContain('SECRET');
  });
});

describe('IDs', () => {
  test('rejects duplicate entry IDs', () => {
    const entries = [createEntry('same'), createEntry('other'), createEntry('same')];
    const issues = issuesOf({ ...createSource(), entries });
    expect(issues).toMatchObject([{ path: 'entries[2].id', entryId: 'same' }]);
    expect(issues[0]?.message).toContain('entries[0]');
  });

  test('accepts a related ID that belongs to a later entry', () => {
    expect(issuesOf(withEntry({ relatedIds: ['second'] }))).toEqual([]);
  });

  test.each(['missing', 'first'])('rejects the related ID %j', (relatedId) => {
    expect(issuesOf(withEntry({ relatedIds: ['second', relatedId] }))).toMatchObject([
      { path: 'entries[0].relatedIds[1]', entryId: 'first' },
    ]);
  });
});

describe('source URLs', () => {
  const withUrl = (url: string) => withEntry({ sources: [{ label: 'Link', url }] });

  test.each([
    'https://example.com',
    'HTTPS://sub.example.com:8443/a/b?c=d&e=f#g',
    'https://example.com/@user',
    'https://xn--bcher-kva.example/',
    '/',
    '/projects/task-organizer?tab=1#top',
  ])('accepts %s', (url) => {
    expect(issuesOf(withUrl(url))).toEqual([]);
  });

  test.each([
    'javascript:alert(1)',
    ' JaVaScRiPt:alert(1)',
    'java\nscript:alert(1)',
    'data:text/html,hi',
    'vbscript:x',
    'blob:https://example.com/x',
    'file:///etc/passwd',
    'http://example.com',
    'mailto:morgan@example.com',
    '//evil.example',
    '/\\evil.example',
    '/\t/evil.example',
    '\\\\evil.example',
    'https:evil.example',
    'https:///evil.example',
    'https://user:pass@example.com',
    'https://example.com@evil.example',
    'https://example.com:80@evil.example',
    'https://example.com\\@evil.example',
    'https://localhost',
    'https://',
    'projects/relative',
    '../up',
    '#top',
    '/zero\u200bwidth',
  ])('rejects %j', (url) => {
    expect(pathsOf(withUrl(url))).toEqual(['entries[0].sources[0].url']);
  });
});

describe('plain text', () => {
  test.each([
    '<script>alert(1)</script>',
    '<img src=x onerror=alert(1)>',
    '<a href="https://example.com">x</a>',
    'line<br>break',
    '<!-- note -->',
    'bell\u0007',
    'lone surrogate \ud800',
  ])('rejects %j', (answer) => {
    expect(pathsOf(withEntry({ answer }))).toEqual(['entries[0].answer']);
  });

  test.each(['Uses List<String> and Map<K, V>', 'a < b && c > d', 'First\n\tSecond', 'I <3 C++'])(
    'accepts %j',
    (answer) => {
      expect(issuesOf(withEntry({ answer }))).toEqual([]);
    },
  );

  test('rejects line breaks outside answers', () => {
    expect(pathsOf(withEntry({ title: 'a\nb' }))).toEqual(['entries[0].title']);
  });
});

describe('size limits', () => {
  test('counts text length in code points', () => {
    expect(issuesOf(withEntry({ answer: '🙂'.repeat(LIMITS.answerLength) }))).toEqual([]);
    expect(pathsOf(withEntry({ answer: 'a'.repeat(LIMITS.answerLength + 1) }))).toEqual([
      'entries[0].answer',
    ]);
  });

  test('limits list lengths', () => {
    const aliases = Array.from({ length: LIMITS.aliasesPerEntry + 1 }, (_, i) => `q${String(i)}`);
    expect(pathsOf(withEntry({ aliases }))).toEqual(['entries[0].aliases']);
    const entries = Array.from({ length: LIMITS.entries + 1 }, (_, i) =>
      createEntry(`e${String(i)}`),
    );
    expect(pathsOf({ ...createSource(), entries })).toEqual(['entries']);
  });

  test('limits the total amount of text', () => {
    const answer = 'a'.repeat(LIMITS.answerLength);
    const entries = Array.from({ length: 300 }, (_, i) => createEntry(`e${String(i)}`, { answer }));
    expect(pathsOf({ ...createSource(), entries })).toEqual(['']);
  });
});
