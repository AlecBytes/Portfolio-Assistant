/** Size limits for a knowledge base. Text lengths are in Unicode code points. */
export const KNOWLEDGE_BASE_LIMITS = {
  /** All text in the knowledge base together. */
  totalCharacters: 500_000,
  entries: 500,
  suggestedQuestions: 10,
  aliasesPerEntry: 50,
  keywordsPerEntry: 50,
  entityIdsPerEntry: 20,
  relatedIdsPerEntry: 20,
  sourcesPerEntry: 10,
  idLength: 64,
  displayNameLength: 100,
  titleLength: 200,
  answerLength: 2_000,
  questionLength: 200,
  keywordLength: 60,
  sourceLabelLength: 100,
  urlLength: 2_048,
} as const;
