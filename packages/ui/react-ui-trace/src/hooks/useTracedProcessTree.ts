//
// Copyright 2026 DXOS.org
//

import { useAtomValue } from '@effect/atom-react/Hooks';
import * as Duration from 'effect/Duration';
import * as Atom from 'effect/reactivity/Atom';
import { useEffect, useMemo, useState } from 'react';

import type * as Process from '@dxos/compute/Process';
import { type Space } from '@dxos/react-client/echo';

import {
  type ProcessRun,
  mergeTracedProcesses,
  processesFromTrace,
  runsFromTrace,
  triggersFromTrace,
} from '../components/ProcessTree/traced-processes.ts';
import { TRACE_MESSAGE_WINDOW } from './useExecutionGraph.ts';
import { getTraceMessagesAtom } from './useTraceMessages.ts';

// Stable ref.
const atomEmpty = Atom.make(() => [] as const);

// The feed emits per message while anything runs; rebuilding the traced tree that often buys nothing.
const REBUILD_DEBOUNCE = Duration.millis(500);

// How often a silent traced process is re-checked against the stale tolerance, which is minutes long.
const STALE_CHECK_INTERVAL_MS = 60_000;

/**
 * The host's live process tree joined with the processes the space's trace feed reports. Work that ran on
 * EDGE (a remote trigger's invocation) is never spawned through this client's process manager, so the
 * trace is the only record of it this client has.
 */
export const useTracedProcessTree = (
  space: Space,
  processesAtom: Atom.Atom<readonly Process.Process[]> | undefined,
): readonly Process.Process[] => {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), STALE_CHECK_INTERVAL_MS);
    return () => clearInterval(timer);
  }, []);

  const atom = useMemo(() => {
    const traced = getTraceMessagesAtom(space, { limit: TRACE_MESSAGE_WINDOW }).pipe(
      Atom.debounce(REBUILD_DEBOUNCE),
      Atom.map((messages) => processesFromTrace(messages, { space: space.id, now })),
    );
    const live = processesAtom ?? atomEmpty;
    return Atom.make((get) => mergeTracedProcesses(get(live), get(traced)));
  }, [space, processesAtom, now]);

  return useAtomValue(atom);
};

/** The invocations of the runs in the space's trace that span several, by pid, for `ProcessTree`'s `runs`. */
export const useProcessRuns = (space: Space): ReadonlyMap<string, ProcessRun> => {
  const atom = useMemo(
    () =>
      getTraceMessagesAtom(space, { limit: TRACE_MESSAGE_WINDOW }).pipe(
        Atom.debounce(REBUILD_DEBOUNCE),
        Atom.map((messages) => runsFromTrace(messages)),
      ),
    [space],
  );
  return useAtomValue(atom);
};

/** URI of the trigger that fired each process in the space's trace, by pid. */
export const useProcessTriggers = (space: Space): ReadonlyMap<string, string> => {
  const atom = useMemo(
    () =>
      getTraceMessagesAtom(space, { limit: TRACE_MESSAGE_WINDOW }).pipe(
        Atom.debounce(REBUILD_DEBOUNCE),
        Atom.map((messages) => triggersFromTrace(messages)),
      ),
    [space],
  );
  return useAtomValue(atom);
};
