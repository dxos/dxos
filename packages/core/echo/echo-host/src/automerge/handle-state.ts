//
// Copyright 2026 DXOS.org
//

import { type DocHandle, type QueryState } from '@automerge/automerge-repo';

/**
 * Variants reported by {@link QueryState}: `'loading' | 'ready' | 'unavailable' | 'deleted' | 'failed'`. A document
 * is `ready` once its stored history is applied in full; `unavailable` is not terminal, since a peer can still
 * deliver it.
 */
export type HandleQueryState = QueryState<unknown>['status'];

/** The handle of a ready query; the repo hands out none before. */
export const readyHandle = <T>(state: QueryState<T>): DocHandle<T> | undefined =>
  state.status === 'ready' ? state.handle : undefined;
