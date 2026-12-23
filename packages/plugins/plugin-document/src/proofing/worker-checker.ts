//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import { type SpellQuery, type SpellRequest, type SpellResponse, type SpellResult } from './spell-protocol.ts';
import { type SpellChecker } from './spelling.ts';

type Pending = (result: SpellResult) => void;

/** A {@link SpellChecker} backed by the spelling worker, started on first use and shared by every document. */
class WorkerSpellChecker implements SpellChecker {
  readonly #pending = new Map<number, Pending>();
  #worker: Worker | undefined;
  #next = 0;

  #request(query: SpellQuery): Effect.Effect<SpellResult> {
    return Effect.callback<SpellResult>((resume) => {
      const id = ++this.#next;
      this.#pending.set(id, (result) => resume(Effect.succeed(result)));
      const request: SpellRequest = { id, query };
      this.#getWorker().postMessage(request);
      return Effect.sync(() => {
        this.#pending.delete(id);
      });
    });
  }

  #getWorker(): Worker {
    if (!this.#worker) {
      const worker = new Worker(new URL('@dxos/plugin-document/spell-worker', import.meta.url), { type: 'module' });
      worker.addEventListener('message', (event: MessageEvent<SpellResponse>) => {
        const { id, result } = event.data;
        const pending = this.#pending.get(id);
        this.#pending.delete(id);
        pending?.(result);
      });
      this.#worker = worker;
    }

    return this.#worker;
  }

  check(words: readonly string[]): Effect.Effect<boolean[]> {
    if (words.length === 0) {
      return Effect.succeed([]);
    }

    // A word the worker could not judge is treated as known, so a failure never underlines the document.
    return this.#request({ type: 'check', words }).pipe(
      Effect.map((result) => (result.type === 'check' ? result.known : words.map(() => true))),
    );
  }

  suggest(word: string, limit = 5): Effect.Effect<string[]> {
    return this.#request({ type: 'suggest', word, limit }).pipe(
      Effect.map((result) => (result.type === 'suggest' ? result.suggestions : [])),
    );
  }
}

let shared: WorkerSpellChecker | undefined;

/** The page's spelling worker. */
export const getSpellChecker = (): SpellChecker => (shared ??= new WorkerSpellChecker());
