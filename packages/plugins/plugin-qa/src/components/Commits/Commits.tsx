//
// Copyright 2026 DXOS.org
//

import { useAtomValue } from '@effect/atom-react';
import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';
import * as AsyncResult from 'effect/reactivity/AsyncResult';
import * as Atom from 'effect/reactivity/Atom';
import React, { type PropsWithChildren, createContext, useContext, useMemo } from 'react';

import { type Commit, QaService, type RunSummary } from '@dxos/qa';

import { type CommitHistory, headsOf, historyOf } from '#model';

/** As many as the service gives at once, which is months of a branch. */
const LIMIT = 500;

export type CommitsValue = {
  /** Empty while it is read, and when the service has none; every view then does without. */
  history: CommitHistory;
  /** Why a line of history could not be read. */
  problem?: string;
};

const Context = createContext<CommitsValue>({ history: new Map() });

/** The commits behind the runs shown. A context, because a tooltip deep in a chart names them as a dashboard does. */
export const useCommits = (): CommitsValue => useContext(Context);

type Line = { commits: readonly Commit[]; problem?: string };

/** Never fails: results without their history are what a dashboard showed before there was one. */
const readLines = (client: QaService.Reader, heads: ReturnType<typeof headsOf>): Effect.Effect<Line[]> =>
  Effect.forEach(
    heads,
    (query) =>
      client.listCommits({ ...query, limit: LIMIT }).pipe(
        Effect.map(({ commits }): Line => ({ commits })),
        Effect.catch((failure) => Effect.succeed<Line>({ commits: [], problem: QaService.describeFailure(failure) })),
      ),
    { concurrency: 4 },
  );

export type CommitsProviderProps = PropsWithChildren<{ client: QaService.Reader; runs: readonly RunSummary[] }>;

/** Reads the history of the runs' branches for the views inside. */
export const CommitsProvider = ({ client, runs, children }: CommitsProviderProps) => {
  // By value, so that choosing another test of the same runs reads nothing.
  const heads = JSON.stringify(headsOf(runs));
  const atom = useMemo(() => Atom.make(readLines(client, headsOf(runs))), [client, heads]);
  const lines = Option.getOrUndefined(AsyncResult.value(useAtomValue(atom)));
  const value = useMemo((): CommitsValue => {
    const problem = lines?.find(({ problem }) => problem !== undefined)?.problem;
    return {
      history: historyOf((lines ?? []).map(({ commits }) => commits)),
      ...(problem === undefined ? {} : { problem }),
    };
  }, [lines]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
};

CommitsProvider.displayName = 'CommitsProvider';
