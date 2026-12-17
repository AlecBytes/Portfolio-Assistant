import type { KnowledgeBaseIssue } from './validate.js';

/** Thrown when a knowledge base is invalid. */
export class KnowledgeBaseError extends Error {
  override readonly name = 'KnowledgeBaseError';

  constructor(readonly issues: readonly KnowledgeBaseIssue[]) {
    super(`Invalid knowledge base. Problems found: ${String(issues.length)}`);
  }
}
