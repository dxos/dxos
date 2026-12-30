//
// Copyright 2026 DXOS.org
//

import { useAtomValue } from '@effect/atom-react/Hooks';
import * as Atom from 'effect/reactivity/Atom';
import { useMemo } from 'react';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Hooks from '@dxos/app-framework/Hooks';
import type * as Agent from '@dxos/compute/Agent';
import type * as Process from '@dxos/compute/Process';
import { type Task } from '@dxos/types';

import { makeSessionRunningAtom, makeWorkingTasksAtom } from './working-tasks.ts';

const noProcessesAtom = Atom.make<readonly Process.Process[]>([]);

const useProcessesAtom = (): Atom.Atom<readonly Process.Process[]> =>
  Hooks.useOptionalCapability(Capabilities.ProcessManager)?.processTreeAtom ?? noProcessesAtom;

/** Whether the process of `session` runs, by the app's processes; false where the host lists none. */
export const useSessionRunning = (session: Agent.Session | undefined): boolean => {
  const processesAtom = useProcessesAtom();
  return useAtomValue(useMemo(() => makeSessionRunningAtom(processesAtom, session), [processesAtom, session]));
};

/**
 * Ids of the started `tasks` an agent is at work on now, by the app's processes and what remote sessions report. Pass
 * the `session` a chat shows while its turn runs, which the chat can know before its process is listed.
 */
export const useWorkingTasks = (tasks: readonly Task.Task[], session?: Agent.Session): ReadonlySet<string> => {
  const processesAtom = useProcessesAtom();
  return useAtomValue(
    useMemo(() => makeWorkingTasksAtom({ tasks, processesAtom, session }), [tasks, processesAtom, session]),
  );
};
