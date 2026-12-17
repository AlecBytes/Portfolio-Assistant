/** A possible match. Higher scores rank first; scores are not probabilities. */
export interface RetrievalCandidate {
  entryId: string;
  /** Comparable only with other candidates for the same query from the same retriever. */
  score: number;
}

/**
 * A way of finding entries for a question. The built-in lexical retriever implements this, and
 * semantic search will as well.
 */
export interface Retriever<Candidate extends RetrievalCandidate = RetrievalCandidate> {
  /** Returns candidates in rank order. Rejects if the retriever is unavailable. */
  retrieve: (query: string) => Promise<Candidate[]>;
}
