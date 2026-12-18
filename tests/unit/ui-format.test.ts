import { describe, expect, test } from 'vitest';
import type { QueryResult } from '../../src/core/index.js';
import {
  announceSemantic,
  avatarUrl,
  describeSemantic,
  errorReply,
  replyFor,
  sourceLink,
} from '../../src/ui/format.js';

const page = 'https://portfolio.example/about/';

describe('sourceLink', () => {
  test.each([
    ['https://example.com/projects', 'https://example.com/projects'],
    ['/projects/trail-log', 'https://portfolio.example/projects/trail-log'],
  ])('links %s', (url, href) => {
    expect(sourceLink('Details', url, page)).toEqual({ label: 'Details', href });
  });

  test('allows HTTP only on the page’s own origin', () => {
    expect(sourceLink('a', '/x', 'http://localhost:5173/')).toEqual({
      label: 'a',
      href: 'http://localhost:5173/x',
    });
    expect(sourceLink('a', 'http://example.com/x', page)).toEqual({ label: 'a' });
  });

  test.each([
    'javascript:alert(1)',
    'JaVaScRiPt:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'vbscript:x',
    'https://user:secret@example.com/',
    'http://[bad',
  ])('shows %s as text, not a link', (url) => {
    expect(sourceLink('Unsafe', url, page)).toEqual({ label: 'Unsafe' });
  });
});

describe('avatarUrl', () => {
  test('accepts same-site images and image data URLs', () => {
    expect(avatarUrl('/img/me.png', page)).toBe('https://portfolio.example/img/me.png');
    expect(avatarUrl('me.png', page)).toBe('https://portfolio.example/about/me.png');
    expect(avatarUrl('data:image/png;base64,AAAA', page)).toBe('data:image/png;base64,AAAA');
  });

  test.each([
    '',
    '   ',
    'https://tracker.example/pixel.png',
    '//cdn.example/me.png',
    'javascript:alert(1)',
    'data:text/html,hi',
  ])('refuses %j', (url) => {
    expect(avatarUrl(url, page)).toBeUndefined();
  });
});

describe('replyFor', () => {
  test('keeps approved blocks, safe sources and unanswered clauses', () => {
    const result: QueryResult = {
      status: 'answered',
      mode: 'lexical',
      blocks: [
        { entryId: 'a', title: 'A', text: 'Approved A.', sources: [] },
        { entryId: 'b', title: 'B', text: 'Approved B.', sources: [] },
      ],
      sources: [
        { label: 'A details', url: 'https://example.com/a' },
        { label: 'Bad', url: 'javascript:alert(1)' },
      ],
      candidates: [],
      parts: [
        { question: 'What is A?', status: 'answered', entryIds: ['a'] },
        { question: 'Does Morgan know Rust?', status: 'unknown', entryIds: [] },
      ],
      suggestions: ['What is B?'],
    };
    expect(replyFor(result, 7)).toEqual({
      id: 7,
      role: 'assistant',
      kind: 'answer',
      blocks: [
        { title: 'A', text: 'Approved A.' },
        { title: 'B', text: 'Approved B.' },
      ],
      sources: [{ label: 'A details', href: 'https://example.com/a' }, { label: 'Bad' }],
      unanswered: ['Does Morgan know Rust?'],
      suggestions: ['What is B?'],
    });
  });

  test('offers candidate titles as choices when clarifying', () => {
    const reply = replyFor(
      {
        status: 'clarify',
        mode: 'hybrid',
        reason: 'reference',
        candidates: [
          { entryId: 'a', title: 'Task Organizer', score: 2 },
          { entryId: 'b', title: 'Trail Log', score: 2 },
        ],
        suggestions: [],
      },
      1,
    );
    expect(reply).toMatchObject({
      kind: 'clarify',
      text: 'Which one do you mean?',
      choices: ['Task Organizer', 'Trail Log'],
    });
  });

  test.each(['empty', 'too-long', 'no-match', 'unsupported'] as const)(
    'explains an unknown result (%s) without a yes or no',
    (reason) => {
      const reply = replyFor({ status: 'unknown', mode: 'lexical', reason, suggestions: [] }, 1);
      expect(reply).toMatchObject({ kind: 'notice', tone: 'info' });
      expect(reply.kind === 'notice' && reply.text).toMatch(/\w/);
    },
  );

  test('says no match is not a no', () => {
    const reply = replyFor(
      { status: 'unknown', mode: 'hybrid', reason: 'no-match', suggestions: ['x'] },
      1,
    );
    expect(reply).toMatchObject({ suggestions: ['x'] });
    expect(reply.kind === 'notice' && reply.text).toContain("can't say either way");
  });

  test('shows fixed messages as they are', () => {
    expect(
      replyFor({ status: 'message', kind: 'greeting', text: 'Hello!', suggestions: [] }, 3),
    ).toMatchObject({ kind: 'notice', text: 'Hello!' });
  });

  test('errors say nothing about the question', () => {
    expect(errorReply(2)).toMatchObject({ kind: 'notice', tone: 'error', suggestions: [] });
  });
});

describe('semantic status', () => {
  test('describes loading progress and fallback', () => {
    expect(describeSemantic(undefined)).toBe('');
    expect(describeSemantic({ state: 'idle' })).toBe('');
    expect(describeSemantic({ state: 'ready' })).toBe('');
    expect(describeSemantic({ state: 'loading', loadedBytes: 0, totalBytes: undefined })).toBe(
      'Loading smarter matching… Answers work meanwhile.',
    );
    expect(describeSemantic({ state: 'loading', loadedBytes: 5, totalBytes: 10 })).toContain(
      ' 50%',
    );
    expect(describeSemantic({ state: 'loading', loadedBytes: 10, totalBytes: 10 })).toContain(
      ' 99%',
    );
    expect(describeSemantic({ state: 'unavailable' })).toBe('Using keyword matching only.');
    expect(describeSemantic({ state: 'disposed' })).toBe('Using keyword matching only.');
  });

  test('announces only ready and unavailable', () => {
    expect(announceSemantic('loading')).toBe('');
    expect(announceSemantic('ready')).toMatch(/ready/);
    expect(announceSemantic('unavailable')).toMatch(/Keyword matching still works/);
  });
});
