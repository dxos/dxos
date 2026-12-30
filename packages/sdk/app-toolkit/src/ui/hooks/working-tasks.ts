//
// Copyright 2026 DXOS.org
//

import * as Equal from 'effect/Equal';
import * as Option from 'effect/Option';
import * as Atom from 'effect/reactivity/Atom';

import * as Agent from '@dxos/compute/Agent';
import * as Process from '@dxos/compute/Process';
import { Annotation, Obj, type Ref } from '@dxos/echo';
import { EID, type URI } from '@dxos/keys';
import { RemoteSession, Task } from '@dxos/types';

/** What {@link makeWorkingTasksAtom} reads. */
export type WorkingTasksOptions = {
  /** The tasks to tell apart; the answer holds only ids of these. */
  tasks: readonly Task.Task[];
  /** The app's processes, as `ProcessManager.processTreeAtom` lists them. */
  processesAtom: Atom.Atom<readonly Process.Process[]>;
  /** A session its host knows to be at work, whether or not its process is listed. */
  session?: Agent.Session;
};

/**
 * Ids of the started tasks an agent is at work on: the task's worker is a session (or the agent of one) whose process
 * runs, a sub-agent of such a session, or a remote session that still checks in.
 */
export const makeWorkingTasksAtom = ({
  tasks,
  processesAtom,
  session,
}: WorkingTasksOptions): Atom.Atom<ReadonlySet<string>> => {
  // An atom of its own, so a process tree in which no session starts or stops does not read the tasks again.
  const runningAtom = Atom.make((get) => runningSessions(get(processesAtom))).pipe(Atom.withEquality(Equal.equals));

  return Atom.make((get): ReadonlySet<string> => {
    const running = get(runningAtom);
    const workers = new Set([...running.sessions, ...running.agents].map(EID.getEntityId));
    if (session) {
      workers.add(session.id);
    }

    const isWorking = (task: Task.Task): boolean => {
      const current = get(Obj.atom(task));
      if (!Task.isAgentWorking(current)) {
        return false;
      }
      const worker = Task.worker(current);
      if (Task.isSubAgentRequest(worker)) {
        // Named by its role alone, so the task is looked for on the checklists of the sessions that run.
        return [...(session ? [session] : []), ...loadSessions(get, task, running.sessions)].some((session) =>
          get(Obj.atomProperty(session, 'tasks')).some((ref) => Task.refEntityId(ref) === task.id),
        );
      }
      const id = Task.refEntityId(worker?.subject);
      return id !== undefined && (workers.has(id) || (!!worker?.subject && isCheckingIn(get, worker.subject)));
    };

    return new Set(tasks.filter(isWorking).map(({ id }) => id));
  }).pipe(Atom.withEquality(Equal.equals));
};

/** Whether `session`'s process runs. */
export const makeSessionRunningAtom = (
  processesAtom: Atom.Atom<readonly Process.Process[]>,
  session: Agent.Session | undefined,
): Atom.Atom<boolean> =>
  Atom.make(
    (get) =>
      session !== undefined &&
      runningSessions(get(processesAtom)).sessions.some((uri) => EID.getEntityId(uri) === session.id),
  );

/** The sessions whose process runs, as `Agent.running` counts it, and the agents those work for. */
const runningSessions = (processes: readonly Process.Process[]): { sessions: EID.EID[]; agents: EID.EID[] } => {
  const hosts = processes.filter(
    (process) =>
      Process.isHarnessHost(process) &&
      (process.state === Process.State.RUNNING || process.state === Process.State.HYBERNATING),
  );
  const named = (annotation: Annotation.Annotation<URI.URI>): EID.EID[] =>
    hosts.flatMap((process) => {
      const uri = Option.getOrUndefined(Annotation.getDictionary(process.params.annotations, annotation));
      return (uri && EID.tryParse(uri)) ?? [];
    });
  return { sessions: named(Process.SessionAnnotation), agents: named(Process.AgentAnnotation) };
};

/** The `sessions` of the task's space that are loaded, following each as it loads. */
const loadSessions = (get: Atom.AtomContext, task: Task.Task, sessions: readonly EID.EID[]): Agent.Session[] => {
  const db = Obj.getDatabase(task);
  return sessions.flatMap((uri) => {
    const spaceId = EID.getSpaceId(uri);
    const session =
      db && (spaceId === undefined || spaceId === db.spaceId) ? get(db.makeRef<Obj.Unknown>(uri).atom) : undefined;
    return Obj.instanceOf(Agent.Session, session) ? [session] : [];
  });
};

/** Whether `ref` is a remote session that says it runs, and said so recently enough; read again once it is stale. */
const isCheckingIn = (get: Atom.AtomContext, ref: Ref.Ref<Obj.Unknown>): boolean => {
  const session = get(ref.atom);
  if (!Obj.instanceOf(RemoteSession.RemoteSession, session)) {
    return false;
  }
  const { state, lastCheckedIn } = get(Obj.atom(session));
  if (state !== 'running' || lastCheckedIn === undefined || RemoteSession.isStale(session)) {
    return false;
  }
  const staleAt = Date.parse(lastCheckedIn) + RemoteSession.STALE_AFTER_MS;
  const timer = setTimeout(() => get.refreshSelf(), staleAt - Date.now() + 1);
  get.addFinalizer(() => clearTimeout(timer));
  return true;
};
