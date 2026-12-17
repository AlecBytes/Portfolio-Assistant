export interface Token {
  /** Normalized form used for matching. */
  term: string;
  /** Carries no topic of its own, such as "what" or "the". */
  filler: boolean;
}

const words = (list: string) => list.trim().split(/\s+/);

/**
 * Words that say nothing about the topic. Words that change what is being asked, such as "not",
 * "many", "long" or "other", are deliberately absent: an entry that does not cover them does not
 * answer the question.
 */
const FILLERS = new Set(
  words(`
    a about all also am an and any anything are as at be been being by ca can could currently day
    days describe described detail details did do does doing done explain find for from gave get
    give had has have having he hello her hers hey hi him his how i if in info information into is
    it its just know known knows learn let like list look me more my next now nowadays of on or our
    please s share she should show so some something talk tell than thank thanks that the their them
    then there these they thing things this those to today up us use used uses using want was we
    were what when where which who whom whose will with wo would you your
  `),
);

/** Single-word names for the same technology. Other variants belong in an entry's keywords. */
const SYNONYMS = new Map([
  ['js', 'javascript'],
  ['ts', 'typescript'],
  ['cpp', 'c++'],
  ['csharp', 'c#'],
  ['fsharp', 'f#'],
  ['dotnet', '.net'],
  ['golang', 'go'],
  ['postgres', 'postgresql'],
  ['mongo', 'mongodb'],
  ['k8s', 'kubernetes'],
]);

const TOKEN_PATTERN =
  /\.net(?![\p{L}\p{N}])|[\p{L}\p{N}]+(?:\.(?:js|net|io)(?![\p{L}\p{N}])|(?:\.\p{N}+)+)?(?:\+\+|#)?/gu;

/** Splits text into normalized tokens, keeping technical names such as C#, C++ and .NET whole. */
export function tokenize(text: string): Token[] {
  const normalized = text
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replaceAll('♯', '#')
    .replace(/[‘’]/g, "'")
    .replace(/n't\b/g, ' not')
    .replace(/'(?:s|re|ve|ll|d|m)\b/g, '')
    .replace(/\bc[ -]sharp\b/g, 'c#')
    .replace(/\bc[ -]plus[ -]plus\b/g, 'c++')
    .replace(/\bdot[ -]net\b/g, '.net')
    // Keeps "go to college" from looking like a question about Go.
    .replace(/\bgo(?:es)? to\b/g, ' ');

  return Array.from(normalized.matchAll(TOKEN_PATTERN), ([raw]) => ({
    term: canonicalize(raw),
    filler: FILLERS.has(raw),
  }));
}

/** Whether a word is a filler with its letters swapped, such as "waht". */
export function isMistypedFiller(term: string): boolean {
  return term.length >= 4 && FILLER_LETTERS.has(sortLetters(term));
}

/** Whether two words have the same letters in a different order, as when keys are swapped. */
export function hasSameLetters(a: string, b: string): boolean {
  return a.length === b.length && sortLetters(a) === sortLetters(b);
}

function canonicalize(raw: string): string {
  const synonym = SYNONYMS.get(raw);
  if (synonym) return synonym;
  const library = /^([a-z]{3,})\.?js$/.exec(raw);
  if (library) return `${library[1] ?? ''}.js`;
  return /^[a-z]+$/.test(raw) ? stem(raw) : raw;
}

/**
 * Removes common English endings so that, for example, "worked" matches "works". The result need
 * not be a word: it is only compared with other results.
 */
export function stem(word: string): string {
  let result = word;
  if (/.{2}ies$/.test(result)) result = `${result.slice(0, -3)}y`;
  else if (result.length > 3 && /[^sui]s$/.test(result)) result = result.slice(0, -1);

  if (/.{2}ied$/.test(result)) result = `${result.slice(0, -3)}y`;
  else {
    const base = /^(.*[aeiouy].*)(?:ed|ing)$/.exec(result)?.[1];
    if (base && base.length >= 4) result = base.replace(/([bdgmnprt])\1$/, '$1');
  }
  return result.length > 4 && result.endsWith('e') ? result.slice(0, -1) : result;
}

function sortLetters(word: string): string {
  return Array.from(word).sort().join('');
}

const FILLER_LETTERS = new Set([...FILLERS].filter((word) => word.length >= 4).map(sortLetters));
