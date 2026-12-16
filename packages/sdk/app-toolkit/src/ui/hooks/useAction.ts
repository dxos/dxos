//
// Copyright 2026 DXOS.org
//

import * as Cause from 'effect/Cause';
import * as Effect from 'effect/Effect';
import { useCallback, useEffect, useRef, useState } from 'react';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Hooks from '@dxos/app-framework/Hooks';
import * as PluginManagerProvider from '@dxos/app-framework/PluginManagerProvider';
import type * as AppGraphNode from '@dxos/app-graph/AppGraphNode';
import { log } from '@dxos/log';

import * as AppAction from '../../app-graph/AppAction.ts';
import { NoOperationInvokerError } from '../../errors.ts';
import * as LayoutOperation from '../../operations/LayoutOperation.ts';

const DEFAULT_TOAST_ID = 'org.dxos.app-toolkit.action-failed';

export type UseActionOptions = {
  /**
   * Toast shown when the action fails, with the failure's message as its description; `false` shows none, for a
   * caller that reports failures itself.
   */
  errorToast?: (Omit<LayoutOperation.Toast, 'id' | 'description'> & { id?: string }) | false;
};

export type UseActionResult = {
  /** Starts the action; a call while it is already running is ignored. */
  run: (params?: AppGraphNode.InvokeProps) => void;
  /** Interrupts the running action, if any, without a toast. */
  cancel: () => void;
  pending: boolean;
};

/**
 * Runs an action from a UI event, e.g. a button click, as the app graph runs its actions: with
 * {@link AppAction.Services} provided. Tracks whether it is running, toasts a failure (a defect too, since a
 * missing service surfaces as one), and interrupts it on {@link UseActionResult.cancel} or unmount.
 */
export const useAction = (action: AppAction.Runnable, { errorToast = {} }: UseActionOptions = {}): UseActionResult => {
  // Looked up without throwing: a component that only acts on a click must still render where no invoker is
  // contributed (a story, a test); the action fails when run instead.
  const [invoker] = Hooks.useCapabilities(Capabilities.OperationInvoker);
  const { capabilities } = PluginManagerProvider.usePluginManager();
  const [pending, setPending] = useState(false);
  // A ref rather than state, so two clicks in one render cannot both start the action.
  const running = useRef<AbortController | undefined>(undefined);
  const latest = useRef({ action, errorToast });
  latest.current = { action, errorToast };

  const run = useCallback(
    (params?: AppGraphNode.InvokeProps) => {
      // A cancelled run may still be finishing; a new one need not wait for it.
      if (running.current && !running.current.signal.aborted) {
        return;
      }
      const controller = new AbortController();
      running.current = controller;
      setPending(true);
      const { action, errorToast } = latest.current;
      // Suspended, so an action that throws while building its Effect still reaches the toast and the cleanup.
      const effect: Effect.Effect<unknown, Error> = invoker
        ? Effect.suspend(() => AppAction.provide(action, { invoker, capabilities }, params))
        : Effect.fail(new NoOperationInvokerError());
      void Effect.runPromiseExit(
        effect.pipe(
          Effect.catchCause((cause) => {
            if (Cause.hasInterruptsOnly(cause)) {
              return Effect.void;
            }
            const failure = Cause.squash(cause);
            log.catch(failure);
            return errorToast === false || !invoker
              ? Effect.void
              : invoker
                  .invoke(LayoutOperation.AddToast, {
                    id: DEFAULT_TOAST_ID,
                    icon: 'ph--warning--regular',
                    ...errorToast,
                    description: failure instanceof Error ? failure.message : String(failure),
                  })
                  .pipe(Effect.ignore);
          }),
          Effect.ensuring(
            Effect.sync(() => {
              // A run started after this one was cancelled owns the state now.
              if (running.current === controller) {
                running.current = undefined;
                setPending(false);
              }
            }),
          ),
        ),
        { signal: controller.signal },
      );
    },
    [invoker, capabilities],
  );

  const cancel = useCallback(() => running.current?.abort(), []);
  useEffect(() => cancel, [cancel]);

  return { run, cancel, pending };
};
