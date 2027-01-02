//
// Copyright 2026 DXOS.org
//

import * as Atom from 'effect/reactivity/Atom';
import type * as Registry from 'effect/reactivity/AtomRegistry';

import { Progress } from '@dxos/progress';

import * as AppCapabilities from './AppCapabilities.ts';

const sameTask = (left: Progress.TaskProgress, right: Progress.TaskProgress): boolean => {
  const keys = Object.keys(left) as (keyof Progress.TaskProgress)[];
  return keys.length === Object.keys(right).length && keys.every((key) => left[key] === right[key]);
};

const sameTasks = (left: readonly Progress.TaskProgress[], right: readonly Progress.TaskProgress[]): boolean =>
  left.length === right.length && left.every((task, index) => sameTask(task, right[index]));

/**
 * Builds the {@link AppCapabilities.ProgressRegistry} capability value over an atom {@link Registry.AtomRegistry}. A
 * shared `@dxos/progress` core drives an in-memory snapshot; every mutation is mirrored into a
 * kept-alive writable atom (so a background producer can populate it before any surface subscribes),
 * and per-provider atoms are derived selectors memoized by name.
 */
export const makeRegistry = (registry: Registry.AtomRegistry): AppCapabilities.ProgressRegistry => {
  const core = Progress.make();
  const snapshotAtom = Atom.make<Progress.Snapshot>(core.snapshot()).pipe(Atom.keepAlive);
  core.subscribe((snapshot) => registry.set(snapshotAtom, snapshot));

  const onlineAtom = Atom.make(true).pipe(Atom.keepAlive);

  const monitorAtoms = new Map<string, Atom.Atom<Progress.TaskProgress | undefined>>();
  const monitorAtom = (name: string): Atom.Atom<Progress.TaskProgress | undefined> => {
    const existing = monitorAtoms.get(name);
    if (existing) {
      return existing;
    }
    const derived = Atom.map(snapshotAtom, (snapshot) => snapshot.tasks.find((task) => task.name === name));
    monitorAtoms.set(name, derived);
    return derived;
  };

  const objectMonitorsAtoms = new Map<string, Atom.Atom<readonly Progress.TaskProgress[]>>();
  const objectMonitorsAtom = (uri: string): Atom.Atom<readonly Progress.TaskProgress[]> => {
    const existing = objectMonitorsAtoms.get(uri);
    if (existing) {
      return existing;
    }
    // Every snapshot copies every task, so compare by value or each tick anywhere notifies every object.
    const prefix = `${uri}#`;
    const derived = Atom.map(snapshotAtom, (snapshot) =>
      snapshot.tasks.filter((task) => task.name.startsWith(prefix)),
    ).pipe(Atom.withEquality(sameTasks));
    objectMonitorsAtoms.set(uri, derived);
    return derived;
  };

  // App-registry monitors are transient per-run, not resumable like a pipeline's task list. Drop any
  // prior entry for this name first so a re-register (e.g. a retry after a failed sync) starts fresh —
  // otherwise the stale `current`/`startedAt`/`error` would carry into the new run.
  const handles = new Map<string, Progress.TaskHandle>();
  const register: AppCapabilities.ProgressRegistry['register'] = (name, options) => {
    handles.get(name)?.remove();
    const handle = core.task(name, options);
    handles.set(name, handle);
    return handle;
  };

  return {
    snapshotAtom,
    monitorAtom,
    objectMonitorsAtom,
    register,
    cancel: (name) => core.cancel(name),
    snapshot: () => registry.get(snapshotAtom),
    onlineAtom,
    setOnline: (online) => registry.set(onlineAtom, online),
  };
};
