//
// Copyright 2026 DXOS.org
//

import { describe, expect, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';
import * as Atom from 'effect/reactivity/Atom';
import * as AtomRegistry from 'effect/reactivity/AtomRegistry';

import { makeTestProcess } from '@dxos/compute-runtime/testing';
import * as Agent from '@dxos/compute/Agent';
import * as Process from '@dxos/compute/Process';
import { Annotation, Database, Feed, Obj, Ref } from '@dxos/echo';
import { TestDatabaseLayer } from '@dxos/echo-client/testing';
import { RemoteSession, Task } from '@dxos/types';

import { type WorkingTasksOptions, makeSessionRunningAtom, makeWorkingTasksAtom } from './working-tasks.ts';

const { State } = Process;

describe('makeWorkingTasksAtom', () => {
  it.effect('a delegated task is worked on while the process of its session runs', () =>
    Effect.gen(function* () {
      const session = yield* addSession();
      const task = yield* Database.add(
        Task.make({ title: 'Draft', status: 'started', delegate: { role: 'assistant', subject: Ref.make(session) } }),
      );
      const { working, setProcesses } = watch({ tasks: [task] });
      expect(working()).toEqual([]);

      for (const state of [State.RUNNING, State.HYBERNATING]) {
        setProcesses([processOf(session, state)]);
        expect(working()).toEqual([task.id]);
      }
      for (const state of [State.IDLE, State.SUCCEEDED, State.FAILED, State.TERMINATED]) {
        setProcesses([processOf(session, state)]);
        expect(working()).toEqual([]);
      }

      setProcesses([processOf(session, State.RUNNING)]);
      Task.setStatus(task, 'blocked');
      expect(working()).toEqual([]);
    }).pipe(Effect.provide(testLayer())),
  );

  it.effect('a session runs only by its own process', () =>
    Effect.gen(function* () {
      const session = yield* addSession();
      const other = yield* addSession();
      const registry = AtomRegistry.make();
      const processesAtom = Atom.make<readonly Process.Process[]>([]);
      const atom = makeSessionRunningAtom(processesAtom, session);
      registry.set(processesAtom, [processOf(other, State.RUNNING), processOf(session, State.IDLE)]);
      expect(registry.get(atom)).toBe(false);
      registry.set(processesAtom, [processOf(session, State.RUNNING)]);
      expect(registry.get(atom)).toBe(true);
    }).pipe(Effect.provide(testLayer())),
  );

  it.effect('a session at work says nothing of the tasks of a person or of another agent', () =>
    Effect.gen(function* () {
      const session = yield* addSession();
      const other = yield* addSession();
      const own = Task.make({ title: 'Own', status: 'started', assignee: { name: 'Kai' } });
      const elsewhere = Task.make({
        title: 'Elsewhere',
        status: 'started',
        delegate: { role: 'assistant', subject: Ref.make(other) },
      });
      const unnamed = Task.make({ title: 'Named', status: 'started', delegate: { role: 'assistant', name: 'Scout' } });
      const { working, setProcesses } = watch({ tasks: [own, elsewhere, unnamed] });
      setProcesses([processOf(session, State.RUNNING)]);
      expect(working()).toEqual([]);
    }).pipe(Effect.provide(testLayer())),
  );

  it.effect('a sub-agent works on the tasks its running session holds', () =>
    Effect.gen(function* () {
      const task = yield* Database.add(
        Task.make({ title: 'Research', status: 'started', delegate: { role: 'assistant' } }),
      );
      const session = yield* addSession([task]);
      const other = yield* addSession();
      const { working, setProcesses } = watch({ tasks: [task] });
      setProcesses([processOf(other, State.RUNNING)]);
      expect(working()).toEqual([]);
      setProcesses([processOf(session, State.HYBERNATING)]);
      expect(working()).toEqual([task.id]);
    }).pipe(Effect.provide(testLayer())),
  );

  it.effect('a session its host says is at work needs no process', () =>
    Effect.gen(function* () {
      const session = yield* addSession();
      const task = Task.make({
        title: 'Draft',
        status: 'started',
        assignee: { role: 'assistant', subject: Ref.make(session) },
      });
      expect(watch({ tasks: [task], session }).working()).toEqual([task.id]);
    }).pipe(Effect.provide(testLayer())),
  );

  it.effect('a remote session works while it runs and checks in', () =>
    Effect.gen(function* () {
      const remote = yield* Database.add(
        RemoteSession.make({
          sessionId: 'session-1',
          state: 'running',
          started: new Date().toISOString(),
          lastCheckedIn: new Date().toISOString(),
        }),
      );
      const task = yield* Database.add(
        Task.make({ title: 'Fix', status: 'started', delegate: { role: 'assistant', subject: Ref.make(remote) } }),
      );
      const { working } = watch({ tasks: [task] });
      expect(working()).toEqual([task.id]);

      Obj.update(remote, (remote) => {
        remote.lastCheckedIn = new Date(Date.now() - 2 * RemoteSession.STALE_AFTER_MS).toISOString();
      });
      expect(working()).toEqual([]);

      Obj.update(remote, (remote) => {
        remote.lastCheckedIn = new Date().toISOString();
      });
      expect(working()).toEqual([task.id]);
      Obj.update(remote, (remote) => {
        remote.state = 'finished';
      });
      expect(working()).toEqual([]);
    }).pipe(Effect.provide(testLayer())),
  );

  it.effect('a change of the process tree that starts or stops no session changes nothing', () =>
    Effect.gen(function* () {
      const session = yield* addSession();
      const task = Task.make({
        title: 'Draft',
        status: 'started',
        delegate: { role: 'assistant', subject: Ref.make(session) },
      });
      const { setProcesses, changes } = watch({ tasks: [task] });
      setProcesses([processOf(session, State.RUNNING)]);
      const before = changes();
      setProcesses([processOf(session, State.RUNNING)]);
      setProcesses([processOf(session, State.HYBERNATING)]);
      expect(changes()).toBe(before);
    }).pipe(Effect.provide(testLayer())),
  );
});

const testLayer = () =>
  TestDatabaseLayer({ types: [Agent.Session, Feed.Feed, RemoteSession.RemoteSession, Task.Task] });

const addSession = Effect.fnUntraced(function* (tasks: readonly Task.Task[] = []) {
  const feed = yield* Database.add(Feed.make());
  return yield* Database.add(Agent.makeSession({ feed: Ref.make(feed), tasks: tasks.map((task) => Ref.make(task)) }));
});

const processOf = (session: Agent.Session, state: Process.State): Process.Process =>
  makeTestProcess({
    pid: Process.ID.make(`agent-${session.id}`),
    parentPid: null,
    key: 'test.process.agent',
    params: {
      name: 'Agent',
      annotations: Annotation.buildDictionary((dictionary) => {
        Annotation.setDictionary(dictionary, Process.HarnessHostAnnotation, true);
        Annotation.setDictionary(dictionary, Process.SessionAnnotation, Obj.getURI(session));
      }),
    },
    environment: {},
    state,
    error: null,
    startedAt: Date.now(),
    completedAt: Option.none(),
    metrics: { wallTime: 0, inputCount: 0, outputCount: 0 },
  });

/** Subscribes to the atom, as a component does, over a process tree the test sets. */
const watch = (options: Omit<WorkingTasksOptions, 'processesAtom'>) => {
  const registry = AtomRegistry.make();
  const processesAtom = Atom.make<readonly Process.Process[]>([]);
  const atom = makeWorkingTasksAtom({ ...options, processesAtom });
  let changes = 0;
  registry.subscribe(atom, () => {
    changes++;
  });
  return {
    working: () => [...registry.get(atom)],
    setProcesses: (processes: readonly Process.Process[]) => registry.set(processesAtom, processes),
    changes: () => changes,
  };
};
