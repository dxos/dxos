//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Schema from 'effect/Schema';

import * as Service from '@dxos/compute/Service';
import * as ServiceStub from '@dxos/compute/ServiceStub';

import { CurrentCounts } from './current.ts';
import { DemoList } from './demos.ts';
import { SERVICE_KEY } from './key.ts';
import { CommitList, History, Matrix, RunDetail, RunList } from './matrix.ts';
import { RunReport, TestKind, Timestamp, Trigger } from './report.ts';
import { TestTotalsList } from './totals.ts';

const limit = (max: number) => Schema.optional(Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: max })));

export const RunsQuery = Schema.Struct({
  branch: Schema.optional(Schema.String),
  name: Schema.optional(Schema.String),
  trigger: Schema.optional(Trigger),
  /** 50 when absent. */
  limit: limit(200),
});
export interface RunsQuery extends Schema.Schema.Type<typeof RunsQuery> {}

export const RunQuery = Schema.Struct({ runId: Schema.String });
export interface RunQuery extends Schema.Schema.Type<typeof RunQuery> {}

export const MatrixQuery = Schema.Struct({
  kind: Schema.optional(TestKind),
  /** Only tests under this path. */
  prefix: Schema.optional(Schema.Array(Schema.String)),
  branch: Schema.optional(Schema.String),
  name: Schema.optional(Schema.String),
  /** 30 when absent. */
  runs: limit(100),
});
export interface MatrixQuery extends Schema.Schema.Type<typeof MatrixQuery> {}

export const HistoryQuery = Schema.Struct({
  testId: Schema.String,
  branch: Schema.optional(Schema.String),
  /** 50 when absent. */
  limit: limit(500),
});
export interface HistoryQuery extends Schema.Schema.Type<typeof HistoryQuery> {}

export const TestTotalsQuery = Schema.Struct({
  /** Only runs that started at this time or later. */
  since: Timestamp,
  branch: Schema.optional(Schema.String),
});
export interface TestTotalsQuery extends Schema.Schema.Type<typeof TestTotalsQuery> {}

export const CurrentCountsQuery = Schema.Struct({
  branch: Schema.optional(Schema.String),
  /** `CURRENT_DAYS` when absent. */
  days: limit(90),
});
export interface CurrentCountsQuery extends Schema.Schema.Type<typeof CurrentCountsQuery> {}

export const DemosQuery = Schema.Struct({
  /** 50 when absent. */
  limit: limit(200),
  /** Only demos of runs that started before this time, which for the next page is that of the last demo. */
  before: Schema.optional(Timestamp),
});
export interface DemosQuery extends Schema.Schema.Type<typeof DemosQuery> {}

export const CommitsQuery = Schema.Struct({
  repository: Schema.String,
  /** The full hash of the newest commit to list. */
  head: Schema.String,
  /** 100 when absent. */
  limit: limit(500),
});
export interface CommitsQuery extends Schema.Schema.Type<typeof CommitsQuery> {}

export const PushReceipt = Schema.Struct({
  id: Schema.String,
  tests: Schema.Finite,
  /** The report was stored before, and nothing new was. */
  duplicate: Schema.Boolean,
});
export interface PushReceipt extends Schema.Schema.Type<typeof PushReceipt> {}

/** The QA service. A run or a test that is not there is `null`, since a method fails only when the call did not work. */
export const Contract = Service.make(SERVICE_KEY, {
  version: '0.1.0',
  methods: {
    pushReport: { payload: RunReport, success: PushReceipt },
    listRuns: { payload: RunsQuery, success: RunList },
    getRun: { payload: RunQuery, success: Schema.NullOr(RunDetail) },
    getMatrix: { payload: MatrixQuery, success: Matrix },
    getHistory: { payload: HistoryQuery, success: Schema.NullOr(History) },
    getTestTotals: { payload: TestTotalsQuery, success: TestTotalsList },
    getCurrentCounts: { payload: CurrentCountsQuery, success: CurrentCounts },
    listDemos: { payload: DemosQuery, success: DemoList },
    listCommits: { payload: CommitsQuery, success: CommitList },
  },
  properties: {},
  events: {},
});

export type Client = Service.Client<(typeof Contract)['shape']>;

/** What reading takes; a dashboard needs no more. */
export type Reader = Omit<Client, 'pushReport'>;

export type ClientOptions = { readonly url: string; readonly token: string };

export const makeClient = ({ url, token }: ClientOptions): Client =>
  ServiceStub.make(Contract, { url, headers: { Authorization: `Bearer ${token}` } });

/** What went wrong with a call, in words for a person. */
export const describeFailure = (failure: Service.Failure): string => {
  const { cause } = failure;
  if (!(cause instanceof ServiceStub.ResponseError)) {
    return 'The QA service could not be reached, or its answer has another shape.';
  }
  switch (cause.context.code) {
    case 'unauthorized':
      return 'The QA service refused the token.';
    case 'forbidden':
      return 'The token may not do this.';
    case 'version-mismatch':
    case 'member-not-found':
      return 'The QA service is at another version.';
    default:
      return `The QA service answered ${cause.context.status}.`;
  }
};
