//
// Copyright 2026 DXOS.org
//

import { useAtomValue } from '@effect/atom-react';
import * as Option from 'effect/Option';
import * as AsyncResult from 'effect/reactivity/AsyncResult';
import * as Atom from 'effect/reactivity/Atom';
import React, { type PropsWithChildren, createContext, useContext, useMemo } from 'react';

import { type QaService, type RunSummary } from '@dxos/qa';

import { headsOf } from '#model';

import { type HistoryRead, readHistory } from './queries.ts';

/** The history is empty while it is read, and when the service has none; every view then does without. */
export type CommitsValue = HistoryRead & {
  /** Being read for the first time, so that a view can keep the room its commits will take. */
  loading: boolean;
};

const Context = createContext<CommitsValue>({ history: new Map(), loading: false });

/** The commits behind the runs shown. A context, because a tooltip deep in a chart names them as a dashboard does. */
export const useCommits = (): CommitsValue => useContext(Context);

const useHistory = (client: QaService.Reader, runs: readonly RunSummary[]): CommitsValue => {
  // By value, so that choosing another test of the same runs reads nothing.
  const heads = JSON.stringify(headsOf(runs));
  const atom = useMemo(() => Atom.make(readHistory(client, headsOf(runs))), [client, heads]);
  const result = useAtomValue(atom);
  return useMemo(() => {
    const read = Option.getOrUndefined(AsyncResult.value(result));
    return { history: new Map(), ...read, loading: AsyncResult.isInitial(result) };
  }, [result]);
};

export type CommitsProviderProps = PropsWithChildren<{ client: QaService.Reader; runs: readonly RunSummary[] }>;

/** Reads the history of the runs' branches for the views inside. */
export const CommitsProvider = ({ client, runs, children }: CommitsProviderProps) => (
  <Context.Provider value={useHistory(client, runs)}>{children}</Context.Provider>
);

CommitsProvider.displayName = 'CommitsProvider';
