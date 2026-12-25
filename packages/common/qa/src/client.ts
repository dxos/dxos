//
// Copyright 2026 DXOS.org
//

import * as Data from 'effect/Data';
import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';

import { History, Matrix, RunDetail, RunList } from './matrix.ts';
import { type TestKind, type Trigger } from './report.ts';

/** A request to the QA service failed: transport, an HTTP status, or a body that is not what was asked for. */
export class QaClientError extends Data.TaggedError('QaClientError')<{
  message: string;
  status?: number;
  cause?: unknown;
}> {}

export type RunsQuery = { branch?: string; name?: string; trigger?: Trigger; limit?: number };

export type MatrixQuery = {
  kind?: TestKind;
  /** Only tests under this path. */
  prefix?: readonly string[];
  branch?: string;
  name?: string;
  runs?: number;
};

export type HistoryQuery = { branch?: string; limit?: number };

export type QaClient = {
  listRuns: (query?: RunsQuery) => Effect.Effect<RunList, QaClientError>;
  getRun: (runId: string) => Effect.Effect<RunDetail, QaClientError>;
  getMatrix: (query?: MatrixQuery) => Effect.Effect<Matrix, QaClientError>;
  getHistory: (testId: string, query?: HistoryQuery) => Effect.Effect<History, QaClientError>;
};

export type QaClientOptions = { url: string; token: string };

type Params = Record<string, string | number | undefined>;

export const makeClient = ({ url, token }: QaClientOptions): QaClient => {
  const base = url.replace(/\/+$/, '');

  const get = <S extends Schema.ConstraintDecoder<unknown>>(path: string, schema: S, params: Params = {}) =>
    Effect.gen(function* () {
      const search = new URLSearchParams(
        Object.entries(params).flatMap(([key, value]) => (value === undefined ? [] : [[key, String(value)]])),
      );
      const query = search.size > 0 ? `?${search}` : '';
      const response = yield* Effect.tryPromise({
        try: (signal) => fetch(`${base}${path}${query}`, { signal, headers: { authorization: `Bearer ${token}` } }),
        catch: (cause) => new QaClientError({ message: `Could not reach the QA service at ${base}.`, cause }),
      });
      if (!response.ok) {
        const message =
          response.status === 401 ? 'The QA service refused the token.' : `The QA service answered ${response.status}.`;
        return yield* new QaClientError({ message, status: response.status });
      }
      const body = yield* Effect.tryPromise({
        try: (): Promise<unknown> => response.json(),
        catch: (cause) => new QaClientError({ message: 'The QA service did not answer with JSON.', cause }),
      });
      return yield* Schema.decodeUnknownEffect(schema)(body).pipe(
        Effect.mapError((cause) => new QaClientError({ message: 'The QA service answer has another shape.', cause })),
      );
    });

  return {
    listRuns: (query) => get('/runs', RunList, query),
    getRun: (runId) => get(`/runs/${encodeURIComponent(runId)}`, RunDetail),
    getMatrix: ({ prefix, ...query } = {}) =>
      get('/matrix', Matrix, { ...query, prefix: prefix ? JSON.stringify(prefix) : undefined }),
    getHistory: (testId, query) => get(`/tests/${encodeURIComponent(testId)}/history`, History, query),
  };
};
