# ContextOS

A context compiler that reduces LLM inference cost by sending only what a good answer needs, while pinning constraints (must / never / limits) and keeping evidence pointers to the source.

## What's here

- `index.html` - self-contained browser demo. No install, works offline. Paste a long context and a question, set a token budget, and compare what each strategy keeps.
- `core.js` - the same compilation logic as a standalone, node-testable module.

## What the demo compares

Five strategies on the same input: full context, truncation, retrieval (top relevance), compression (filler stripping), and ContextOS (pin constraint sentences, drop near-duplicates, fill the rest by relevance, tag kept lines with source ids like [S4]).

It reports tokens used, % saved, cost per 1k calls at a configurable $/1M-token price, and "must-keep hits": phrases you list that the output must still contain.

## Honest results so far

On a synthetic 43-sentence credit-card servicing guide at a 30% token budget (about 70% of tokens saved):

- Beats truncation and compression on every sample question (they lose constraints that sit far from the top of the document).
- Does NOT beat plain relevance retrieval yet. Relevance scoring is word overlap with light stemming, no embeddings, so synonyms are missed ("abroad" vs "international").
- Token counts are an estimate, not a real tokenizer.

## Next steps

- Embedding-based or hybrid relevance to close the gap with plain retrieval
- A real tokenizer for exact counts
- Persistent runtime, then an SDK/API
