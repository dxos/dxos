//
// Copyright 2026 DXOS.org
//

import * as Atom from 'effect/reactivity/Atom';

import { type QaService } from '@dxos/qa';

import { type Design, type Head } from '#model';

import { readHistory } from './Commits/queries.ts';

/** CI pushes a run every few minutes, and a read of the matrix is megabytes. */
const STALE = '2 minutes';

/** How long an answer outlives the last view of it, so that going away and back reads nothing. */
const KEPT = '30 minutes';

/** The links in a run are signed for an hour, so it must be read again within that. */
const RUN_KEPT = '15 minutes';

const fresh = Atom.swr({ staleTime: STALE });

const makeQueries = (client: QaService.Reader) => ({
  matrix: Atom.make(client.getMatrix({})).pipe(Atom.setIdleTTL(KEPT), fresh),
  history: Atom.family((testId: string) => Atom.make(client.getHistory({ testId })).pipe(Atom.setIdleTTL(KEPT), fresh)),
  run: Atom.family((runId: string) => Atom.make(client.getRun({ runId })).pipe(Atom.setIdleTTL(RUN_KEPT), fresh)),
  /** By the heads as JSON, so that two views of the same runs share one read. */
  commits: Atom.family((heads: string) => {
    const parsed: readonly Head[] = JSON.parse(heads);
    return Atom.make(readHistory(client, parsed)).pipe(Atom.setIdleTTL(KEPT), fresh);
  }),
  /** The node chosen in a dashboard's sidebar, kept so that another dashboard can open it at one. */
  chosen: Atom.family((_design: Design) => Atom.make<string | undefined>(undefined).pipe(Atom.keepAlive)),
});

export type Queries = ReturnType<typeof makeQueries>;

const byClient = new WeakMap<QaService.Reader, Queries>();

/**
 * Every read the dashboards make of the service, as atoms that keep their answer after the view is gone: it is shown
 * at once when a view comes back, and read again behind it once stale.
 */
export const queriesOf = (client: QaService.Reader): Queries => {
  const queries = byClient.get(client) ?? makeQueries(client);
  byClient.set(client, queries);
  return queries;
};
