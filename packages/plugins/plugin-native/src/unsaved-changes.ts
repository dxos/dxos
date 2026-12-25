//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import type * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import * as LayoutOperation from '@dxos/app-toolkit/LayoutOperation';
import { log } from '@dxos/log';

import { NativeNamespace } from './namespace.ts';

/** How long {@link leaveAnyway} waits for a save, in milliseconds: enough for one that works, short for one that cannot. */
const LEAVE_ANYWAY_LIMIT = 5_000;

/** Saves every change that exists only in this page, resolving whether the app can go away without losing one. */
export const saveBeforeLeaving = async (guards: readonly AppCapabilities.UnsavedChanges[]): Promise<boolean> => {
  if (!guards.some((guard) => guard.has())) {
    return true;
  }
  const saved = await Promise.all(guards.map((guard) => guard.save()));
  return saved.every(Boolean);
};

/**
 * Leaves as the user chose to when changes could not be saved. The prompt may be old, so changes made since get
 * one short chance to be saved; whatever comes of it, the app leaves.
 */
export const leaveAnyway = async (
  guards: readonly AppCapabilities.UnsavedChanges[],
  leave: () => Promise<void>,
  limit = LEAVE_ANYWAY_LIMIT,
): Promise<void> => {
  await Effect.tryPromise(() => saveBeforeLeaving(guards)).pipe(
    Effect.timeoutOption(limit),
    Effect.catch((err) => Effect.sync(() => log.catch(err))),
    Effect.runPromise,
  );
  await leave();
};

/** The toast raised when quitting or restarting would lose changes: the user can stay, or `leave` anyway. */
export const unsavedChangesToast = (leaving: 'quit' | 'restart', leave: () => void): LayoutOperation.Toast => ({
  id: `${NativeNamespace.key}.unsaved-changes`,
  icon: 'ph--warning--regular',
  title: ['unsaved-changes.label', { ns: NativeNamespace.key }],
  description: ['unsaved-changes.description', { ns: NativeNamespace.key }],
  duration: Infinity,
  actionLabel: [`${leaving}-anyway.label`, { ns: NativeNamespace.key }],
  actionAlt: [`${leaving}-anyway.alt`, { ns: NativeNamespace.key }],
  onAction: leave,
});
