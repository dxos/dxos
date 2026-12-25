//
// Copyright 2026 DXOS.org
//

import { useAtomValue } from '@effect/atom-react/Hooks';
import * as Atom from 'effect/reactivity/Atom';
import { useMemo } from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import { type Progress } from '@dxos/progress';

import { AppCapabilities } from '../../app-framework/index.ts';

// Stable fallbacks so the hooks degrade to "no progress" when the ProgressRegistry host is absent
// (e.g., a storybook, a test, or a minimal app config) rather than throwing.
const emptySnapshotAtom = Atom.make<Progress.Snapshot>({ updatedAt: '', tasks: [] });
const alwaysOnlineAtom = Atom.make(true);
const noMonitorAtom = Atom.make<Progress.TaskProgress | undefined>(undefined);
const noMonitorsAtom = Atom.make<readonly Progress.TaskProgress[]>([]);

/** All active progress providers (aggregate). */
export const useProgressMonitors = (): readonly Progress.TaskProgress[] => {
  const registry = Hooks.useOptionalCapability(AppCapabilities.ProgressRegistry);
  return useAtomValue(registry?.snapshotAtom ?? emptySnapshotAtom).tasks;
};

/** Whether the app has a connection for remote work to progress over. */
export const useProgressOnline = (): boolean => {
  const registry = Hooks.useOptionalCapability(AppCapabilities.ProgressRegistry);
  return useAtomValue(registry?.onlineAtom ?? alwaysOnlineAtom);
};

/** One provider's live state, by name. */
export const useProgressMonitor = (name: string): Progress.TaskProgress | undefined => {
  const registry = Hooks.useOptionalCapability(AppCapabilities.ProgressRegistry);
  const atom = useMemo(() => registry?.monitorAtom(name) ?? noMonitorAtom, [registry, name]);
  return useAtomValue(atom);
};

/**
 * The monitors keyed `<uri>#<suffix>` for the object at `uri`; pass its absolute URI, the form producers key by.
 */
export const useObjectProgressMonitors = (uri: string | undefined): readonly Progress.TaskProgress[] => {
  const registry = Hooks.useOptionalCapability(AppCapabilities.ProgressRegistry);
  const atom = useMemo(() => (registry && uri ? registry.objectMonitorsAtom(uri) : noMonitorsAtom), [registry, uri]);
  return useAtomValue(atom);
};
