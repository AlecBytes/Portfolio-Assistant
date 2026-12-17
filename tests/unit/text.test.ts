import { describe, expect, test } from 'vitest';
import { tokenize } from '../../src/core/retrieval/text.js';

function terms(text: string) {
  return tokenize(text)
    .filter(({ filler }) => !filler)
    .map(({ term }) => term);
}

describe('technical names', () => {
  test.each([
    ['C, C# and C++', ['c', 'c#', 'c++']],
    ['C#/.NET, ASP.NET.', ['c#', '.net', 'asp.net']],
    ['Node.js, NodeJS, React.js', ['node.js', 'node.js', 'react.js']],
    [
      'JS, TS, cpp, csharp, dotnet, golang',
      ['javascript', 'typescript', 'c++', 'c#', '.net', 'go'],
    ],
    ['c sharp, C plus plus, dot net', ['c#', 'c++', '.net']],
    ['Python 3.12', ['python', '3.12']],
  ])('%s', (text, expected) => {
    expect(terms(text)).toEqual(expected);
  });

  test('a sentence ending is not part of a name', () => {
    expect(terms('Uses SQL.Network tools.')).toEqual(terms('Uses SQL. Network tools.'));
  });
});

describe('normalization', () => {
  test.each([
    ['RÉSUMÉ', 'resume'],
    ['café', 'café'],
    ['Ｃ＃', 'C#'],
    ['Morgan’s  project!', "morgan's project"],
    ['Where has Morgan worked?', 'where has morgan work'],
    ['studies studied', 'study study'],
    ['programming programs', 'program program'],
    ['releases released', 'release release'],
  ])('%j matches %j', (a, b) => {
    expect(tokenize(a)).toEqual(tokenize(b));
  });

  test.each(['', '   ', '???', '​', '🙂'])('%j has no tokens', (text) => {
    expect(tokenize(text)).toEqual([]);
  });

  test('keeps negation and treats "go to" as a phrase', () => {
    expect(terms("doesn't know Go")).toEqual(['not', 'go']);
    expect(terms('Where did Morgan go to college?')).toEqual(terms('Morgan college'));
  });
});
