//
// Copyright 2026 DXOS.org
//

import { SubductionBackend } from '@automerge/automerge-repo-subduction';
import { type RecordBatch, type SedimentreeId, type SedimentreeRecord } from '@automerge/automerge-repo/sedimentree';

type PendingStore = PromiseWithResolvers<void> & { records: SedimentreeRecord[] };

/**
 * A {@link SubductionBackend} that stores every batch a document submits within one microtask as one write.
 *
 * Repo stores each local edit as its own write, and Subduction 0.29 minimizes the whole tree on every local
 * write, so a burst of N edits costs O(N²); coalescing makes it one minimize per burst.
 */
export class BatchingSubductionBackend extends SubductionBackend {
  readonly #pending = new Map<SedimentreeId, PendingStore>();
  #scheduled = false;

  override store(input: SedimentreeId, batch: RecordBatch): Promise<void> {
    let pending = this.#pending.get(input);
    if (!pending) {
      pending = { ...Promise.withResolvers<void>(), records: [] };
      this.#pending.set(input, pending);
    }
    pending.records.push(...batch);
    if (!this.#scheduled) {
      this.#scheduled = true;
      queueMicrotask(() => this.#submit());
    }
    return pending.promise;
  }

  /** Submits pending batches first: a barrier taken right after a store must include it, as the base admits synchronously. */
  override flush(ids?: readonly SedimentreeId[]): Promise<void> {
    this.#submit(ids);
    return super.flush(ids);
  }

  /** Submits the tree's pending batch first, so it lands before the removal as it would unbatched. */
  override deleteLocal(input: SedimentreeId): Promise<void> {
    this.#submit([input]);
    return super.deleteLocal(input);
  }

  override close(): Promise<void> {
    this.#submit();
    return super.close();
  }

  #submit(ids?: readonly SedimentreeId[]): void {
    for (const id of ids ?? [...this.#pending.keys()]) {
      const pending = this.#pending.get(id);
      if (!pending) {
        continue;
      }
      this.#pending.delete(id);
      super.store(id, pending.records).then(pending.resolve, pending.reject);
    }
    if (this.#pending.size === 0) {
      this.#scheduled = false;
    }
  }
}
