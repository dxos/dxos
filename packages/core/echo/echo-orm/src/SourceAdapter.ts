//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Data from 'effect/Data';
import type * as Effect from 'effect/Effect';

import type { QueryAST } from '@dxos/echo-protocol';
import type { SpaceId } from '@dxos/keys';

import type * as Mount from './Mount.ts';
import type * as Row from './Row.ts';
import type * as RowId from './RowId.ts';

export type SourceState = {
  mount: string;
  /** `limited` when the service refused for rate or budget. */
  state: 'ok' | 'failed' | 'timeout' | 'unreachable' | 'limited';
  truncated: boolean;
  scan: boolean;
  /** The source ordered the rows its own way, which a merge cannot reproduce. */
  sourceOrder: boolean;
  sqlMs: number;
};

/** One query to one source, over one mapped type. */
export type SourceQuery = {
  mount: Mount.Mount;
  /** The mounts of the space, where the mapping a ref targets is found; `mount` alone when absent. */
  mounts?: readonly Mount.Mount[];
  /** The space the mount is in; with it refs are `echo-fk` addresses. */
  spaceId?: SpaceId;
  query: QueryAST.Query;
  limit: number;
  /** The position, from `SourceAnswer`, that the rows come after; the query's own `skip` lies before it. */
  after?: readonly unknown[];
  /** Keeps the rows with these keys, or whose ref `field` holds one of them. */
  constrain?: { field?: string; keys: readonly RowId.RowKey[] };
  /** Reads the fields a mapping marks `detail` too. */
  detail?: boolean;
  /** Finds the row an id names, for filters by id and by ref. */
  resolveId: (id: string) => RowId.Decoded | undefined;
};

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
  /** The rows that match, before the query's own `skip` and `limit`; absent when the source does not count them exactly. */
  total?: number;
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
  limits(): {
    maxParams: number;
    maxStatementBytes: number;
    maxRowBytes: number;
    /** The most keys one query may name; more are refused. Absent when there is no such cap. */
    maxKeys?: number;
  };
  /** The source follows no ref inside one query, so the federator joins its types as it joins two sources. */
  readonly joinless?: boolean;
}
