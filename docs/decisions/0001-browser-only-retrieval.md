# ADR 0001: Browser-only hybrid retrieval

Status: Accepted as MVP planning direction; model and tuning pending validation.

## Context
A portfolio assistant has a bounded public knowledge domain. A hosted RAG approach requires paid inference, credentials, backend security and maintenance. Browser generative models could avoid remote inference but impose substantial initial downloads, hardware variability and hallucination risk.

## Decision
Use immediate lexical retrieval with optional lazy local semantic embeddings; assemble only approved text blocks and deterministic helper responses. Compile vectors at build time and run query embedding in a browser worker. Host all required runtime assets locally on the consumer origin. Keep lexical operation independent.

## Consequences
No inference bills or runtime chatbot backend; simpler grounding and privacy guarantees. Semantic mode has download and device costs; conversation is bounded and not equivalent to a general-purpose LLM. Content authoring and evaluation matter. No fully offline guarantee. Revisit generative mode only through a separate proposal after beta evidence.

## Alternatives
Keyword-only (smaller but weaker paraphrase handling); browser generative LLM (heavier and less predictable); self-hosted or hosted LLM (operational dependencies). See [product](../product.md), [semantic search](../semantic-search.md).
