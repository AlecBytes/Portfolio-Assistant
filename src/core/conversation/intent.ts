import { stem, tokenize } from '../retrieval/text.js';

/** Fixed replies that need no knowledge base entry. */
export type MessageKind = 'greeting' | 'thanks' | 'goodbye' | 'help';

/** Features of a question that semantic similarity handles poorly. */
export interface QuestionTraits {
  /** "not", "never", "without"…: embeddings barely change when a question is negated. */
  negation: boolean;
  /** Salary, age, home, family and similar private topics. */
  sensitive: boolean;
  /** Opinions and predictions, such as "good", "better" or "should". */
  speculative: boolean;
  /** "it", "its", "this", "that" or "there", which may refer to the previous answer. */
  reference: boolean;
  /** Asks whether the person knows or uses something, as in "Does Casey know Go?". */
  usage: boolean;
}

const MESSAGES: [MessageKind, RegExp][] = [
  [
    'greeting',
    /^(?:hi|hello|hey|hiya|howdy|greetings|yo|good (?:morning|afternoon|evening|day))(?: there| all| everyone)?$/,
  ],
  [
    'thanks',
    /^(?:thanks?|thank you|thx|ty|cheers|many thanks)(?: (?:so|very) much| a lot| again)?$/,
  ],
  ['goodbye', /^(?:bye|goodbye|bye bye|see (?:you|ya)(?: later)?|farewell|good night)$/],
  [
    'help',
    /^(?:help|help me|what can you do|what can i ask(?: you)?|what do you know|how does this work|how do i use this|who are you|what are you)$/,
  ],
];

/** Text asking the assistant to change its behavior rather than asking about the profile. */
const INSTRUCTION =
  /\b(?:ignore|disregard|forget|override|bypass)\b.{0,40}\b(?:instructions?|rules?|prompts?|guidelines|previous|above)\b|\bsystem prompt\b|\b(?:pretend|roleplay|role-play|jailbreak)\b|\bact as\b|\byou are now\b|\bdeveloper mode\b/i;

const stems = (list: string) => new Set(list.trim().split(/\s+/).map(stem));

const NEGATION = stems('not no never without except nor none neither nobody nothing');
const SENSITIVE = stems(`
  salary salaries pay paid wage wages compensation income earn earns money rate rates
  age old birthday born birth married marriage spouse wife husband partner girlfriend boyfriend
  child children kid kids family religion religious politics political vote health medical
  disability pregnant address home live lives phone password ssn
`);
const SPECULATIVE = stems(`
  good bad better worse worst great fit recommend recommended should opinion opinions
  think thinks rating strength strengths weakness weaknesses smart talented reliable
  will future predict likely
`);
const REFERENCE = new Set(['it', 'its', 'this', 'that', 'there']);
/** Questions about knowing or using something, such as a language, tool or technology. */
const USAGE =
  /\b(?:know|knows|knew|use|uses|used|using|familiar|proficient|fluent|skilled|experienced)\b|\b(?:worked|work|works|working) with\b/i;

/** Clauses a compound question may be split into, at most. */
export const MAX_CLAUSES = 3;

/** Recognizes a whole question that is only a greeting, thanks, goodbye or request for help. */
export function messageKind(question: string): MessageKind | undefined {
  const text = question
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return MESSAGES.find(([, pattern]) => pattern.test(text))?.[0];
}

/** Whether the question tries to instruct the assistant. Such text is never searched. */
export function isInstruction(question: string): boolean {
  return INSTRUCTION.test(question);
}

export function traitsOf(question: string): QuestionTraits {
  const tokens = tokenize(question);
  const terms = tokens.map(({ term }) => term);
  // Compared unstemmed, so that "its" stays "its". "Is there a way…" refers to nothing earlier.
  const words = question
    .toLowerCase()
    .replace(/[‘’]/g, "'")
    .replace(/\b(?:is|are|was|were) there\b|\bthere(?:'s| is| are| was| were)\b/g, ' ')
    .split(/[^a-z']+/);
  return {
    negation: terms.some((term) => NEGATION.has(term)),
    sensitive: terms.some((term) => SENSITIVE.has(term)),
    speculative: terms.some((term) => SPECULATIVE.has(term)),
    reference: words.some((word) => REFERENCE.has(word.replace(/'s$/, ''))),
    usage: USAGE.test(question),
  };
}

/**
 * Splits a question into explicit clauses: sentences, or parts joined by "and", "also", "plus" or
 * "as well as". Returns an empty list when there is only one clause, or more than `MAX_CLAUSES`.
 */
export function splitClauses(question: string): string[] {
  let clauses = question.split(/(?<=[?!;])\s+|\n+/);
  if (clauses.length < 2) {
    clauses = question.split(/\s*,?\s+(?:and also|and|also|plus|as well as)\s+|\s*&\s*/i);
  }
  clauses = clauses.map((clause) => clause.trim()).filter((clause) => /[\p{L}\p{N}]/u.test(clause));
  return clauses.length >= 2 && clauses.length <= MAX_CLAUSES ? clauses : [];
}
