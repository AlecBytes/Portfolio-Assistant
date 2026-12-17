# Worker

Reserved for the semantic search Web Worker (issue #5). It will be its own entry point, so that importing the core or UI never loads a model. Model, tokenizer and WASM files are separate same-origin assets and are never bundled into JavaScript.
