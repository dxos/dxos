//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import { log } from '@dxos/log';

import { type SpellQuery, type SpellRequest, type SpellResponse, type SpellResult } from './spell-protocol.ts';
import { MAX_SUGGESTIONS, type SpellChecker } from './spelling.ts';

type Pending = (result: SpellResult) => void;

const MAX_CACHED_SUGGESTIONS = 500;

/** A {@link SpellChecker} backed by the spelling worker, started on first use and shared by every document. */
class WorkerSpellChecker implements SpellChecker {
  readonly #pending = new Map<number, Pending>();
  readonly #suggestions = new Map<string, string[]>();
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
      const worker = new Worker(new URL('./spell-worker.ts', import.meta.url), { type: 'module' });
      worker.addEventListener('message', (event: MessageEvent<SpellResponse>) => {
        const { id, result } = event.data;
        const pending = this.#pending.get(id);
        this.#pending.delete(id);
        pending?.(result);
      });
      // A worker that fails to load never answers: settle what waits on it, and start a new one on the next request.
      const fail = (message: string) => {
        log.warn('spelling worker failed', { message });
        worker.terminate();
        if (this.#worker === worker) {
          this.#worker = undefined;
        }
        const pending = [...this.#pending.values()];
        this.#pending.clear();
        pending.forEach((settle) => settle({ type: 'error', message }));
      };
      worker.addEventListener('error', (event: ErrorEvent) => fail(event.message));
      worker.addEventListener('messageerror', () => fail('message could not be read'));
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

  suggest(word: string, limit = MAX_SUGGESTIONS): Effect.Effect<string[]> {
    // Suggesting takes up to half a second, and the same word is often opened again.
    const key = `${limit}:${word}`;
    const cached = this.#suggestions.get(key);
    if (cached) {
      return Effect.succeed(cached);
    }

    return this.#request({ type: 'suggest', word, limit }).pipe(
      Effect.map((result) => (result.type === 'suggest' ? result.suggestions : [])),
      Effect.tap((suggestions) =>
        Effect.sync(() => {
          if (this.#suggestions.size >= MAX_CACHED_SUGGESTIONS) {
            this.#suggestions.clear();
          }
          this.#suggestions.set(key, suggestions);
        }),
      ),
    );
  }
}

let shared: WorkerSpellChecker | undefined;

/** The page's spelling worker. */
export const getSpellChecker = (): SpellChecker => (shared ??= new WorkerSpellChecker());
