//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Data from 'effect/Data';
import type * as Effect from 'effect/Effect';

import type * as Mount from './Mount.ts';
import type * as Row from './Row.ts';
import type { CompileRequest } from './sqlite/compile.ts';

export type SourceState = {
  mount: string;
  state: 'ok' | 'failed' | 'timeout' | 'unreachable';
  truncated: boolean;
  scan: boolean;
  sqlMs: number;
};

export type SourceQuery = CompileRequest;

export type SourceAnswer = {
  mapping: Mount.TypeMapping;
  rows: readonly Row.SqlRow[];
  /** `objects[i]` is the ECHO JSON of `rows[i]`. */
  objects: readonly Row.EchoJson[];
  /** `positions[i]` is the keyset position of `rows[i]`. */
  positions: readonly unknown[][];
  /** How the values of a position compare, so that answers of several sources can be merged. */
  order: readonly {
    direction: 'asc' | 'desc';
    /** The value is the decimal text of an integer, and sorts as that integer. */
    integer: boolean;
  }[];
  state: SourceState;
};

/** One change to one mapped row, in ECHO fields. */
export type Mutation = {
  kind: 'create' | 'update' | 'delete';
  id?: string;
  version?: Row.RowVersion;
  mount?: string;
  typename?: string;
  set?: Record<string, unknown>;
};

/** The outcome of one mutation. */
export type MutationResult = {
  state: 'ok' | 'conflict' | 'read-only' | 'constraint' | 'gone';
  row?: Row.EchoJson;
  version?: Row.RowVersion;
  message?: string;
};

/** A source that could not answer; `mount` is empty for `introspect`, which names none. */
export class SourceError extends Data.TaggedError('SourceError')<{
  mount: string;
  message: string;
  cause?: unknown;
}> {}

/** Raised for a query shape an adapter does not translate. */
export class UnsupportedQueryError extends Data.TaggedError('UnsupportedQueryError')<{ message: string }> {}

/** Raised for an operation this adapter does not implement. */
export class NotSupportedError extends Data.TaggedError('NotSupportedError')<{ message: string }> {}

/** One SQL backend as the federator sees it; SQL text never crosses this interface. */
export interface SourceAdapter {
  introspect(): Effect.Effect<Mount.Catalog, SourceError>;
  query(request: SourceQuery): Effect.Effect<SourceAnswer, SourceError | UnsupportedQueryError>;
  /** Atomic within the source. */
  mutate(
    mount: Mount.Mount,
    mutations: readonly Mutation[],
  ): Effect.Effect<readonly MutationResult[], SourceError | NotSupportedError>;
  limits(): { maxParams: number; maxStatementBytes: number; maxRowBytes: number };
}
