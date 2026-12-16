//
// Copyright 2025 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Fiber from 'effect/Fiber';
import * as Option from 'effect/Option';
import * as Stream from 'effect/Stream';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as ModuleImport from '@dxos/app-framework/ModuleImport';
import type * as PluginManager from '@dxos/app-framework/PluginManager';
import * as LayoutOperation from '@dxos/app-toolkit/LayoutOperation';
import * as SettingsOperation from '@dxos/app-toolkit/SettingsOperation';
import type * as Operation from '@dxos/compute/Operation';
import * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';
import * as Process from '@dxos/compute/Process';
import { Annotation } from '@dxos/echo';
import * as EffectEx from '@dxos/effect/EffectEx';
import { log } from '@dxos/log';

import { DeckCapabilities } from '#types';

import { DeckNamespace } from '../namespace.ts';
import { upsertToast } from '../util/index.ts';

const NOTIFY_TOAST_DURATION = 5_000;
const ERROR_TOAST_DURATION = 10_000;
const UNDO_TOAST_DURATION = 10_000;
const PLUGIN_FAILURE_TOAST_ID = 'plugin-failure';
const IMPORT_FAILURE_TOAST_ID = 'module-import-failure';

/**
 * The single producer of toasts driven by operation invocations:
 * - Per-invoke notifications ride the process monitor: each invocation spawns a process carrying the
 *   caller's `notify` config on its params; this tracker watches process state transitions and toasts
 *   on start / success / failure.
 * - Undo toasts come from the history tracker's `undoable` stream (it owns the undo registry lookup);
 *   the toast action triggers `historyTracker.undoPromise()`.
 * - Module import failures come from the framework's `ModuleImport` channel; the toast offers a reload,
 *   which fetches the current build.
 */
export default Capability.makeModule(
  Effect.fnUntraced(function* () {
    // Captured so the forked undo fiber (a separate root effect; `Effect.runFork` does not
    // inherit the current fiber's context) can still resolve capabilities via `Capability.waitFor`.
    const capabilities = yield* Capability.Service;
    const registry = yield* Capabilities.AtomRegistry;
    const ephemeralAtom = yield* DeckCapabilities.EphemeralState;
    const monitor = yield* Capabilities.ProcessManager;
    const manager = yield* Capabilities.PluginManager;
    const invoker = yield* Capabilities.OperationInvoker;
    const operationHandlers = yield* Capabilities.OperationHandler;

    const addToast = (toast: LayoutOperation.Toast) => {
      const state = registry.get(ephemeralAtom);
      registry.set(ephemeralAtom, { ...state, toasts: upsertToast(state.toasts, toast) });
    };

    // Run a serialized invocation carried by an error's `notifyOverride` (see `LayoutOperation.NotifyOverride`):
    // resolve the operation by key against the merged handler pool, then invoke it with this module's
    // live invoker. Fire-and-forget; a missing handler / operation failure surfaces via the invoker.
    const runInvocation = (action: Operation.SerializedInvocation) =>
      void EffectEx.runPromise(
        Effect.gen(function* () {
          // Handler sets register eagerly at startup, so the merged contributions are complete;
          // only the matched handler's body loads here (keyed sets resolve per operation).
          const handlers = OperationHandlerSet.merge(...operationHandlers.get());
          const operation = yield* OperationHandlerSet.getHandlerByKey(handlers, action.operation);
          yield* invoker.invoke(operation, action.input);
        }),
      ).catch((err) => log.catch(err));

    //
    // Notifications — driven by the process monitor.
    //

    // Tracks the last-seen state per process so we only toast on transitions.
    const lastState = new Map<Process.ID, Process.State>();

    const handleProcesses = (processes: readonly Process.Process[]) => {
      const seen = new Set<Process.ID>();
      for (const process of processes) {
        seen.add(process.pid);
        const previous = lastState.get(process.pid);
        lastState.set(process.pid, process.state);
        if (previous === process.state) {
          continue;
        }

        const notify = Option.getOrNull(Annotation.getDictionary(process.params.annotations, Process.NotifyAnnotation));
        if (!notify) {
          continue;
        }

        // Transition into RUNNING (the first snapshot may be a pre-RUNNING state like IDLE/HYBERNATING).
        if (previous !== Process.State.RUNNING && process.state === Process.State.RUNNING && notify.start) {
          addToast({ id: `notify-start-${process.pid}`, title: notify.start, duration: NOTIFY_TOAST_DURATION });
        } else if (process.state === Process.State.SUCCEEDED && notify.success) {
          addToast({ id: `notify-success-${process.pid}`, title: notify.success, duration: NOTIFY_TOAST_DURATION });
        } else if (process.state === Process.State.FAILED && notify.error) {
          // Surface only the curated `notify.error` title. The raw exception (provider errors, stack
          // traces, auth tokens) is logged for debugging, never forwarded to the toast.
          if (process.error) {
            log.warn('operation failed', { pid: process.pid, error: process.error.message });
          }
          // A failing error may still carry `context.notifyOverride` (see `LayoutOperation.getNotifyOverride`)
          // to replace the generic title with a specific, curated message and an action — e.g. a
          // connector reporting an expired credential. Its fields are safe to display (no raw error).
          const override = LayoutOperation.getNotifyOverride(process.error);
          const actionLabel = override?.actionLabel;
          const action = override?.action;
          addToast({
            id: `notify-error-${process.pid}`,
            title: override?.title ?? notify.error,
            ...(override?.description !== undefined ? { description: override.description } : {}),
            icon: 'ph--warning--regular',
            duration: ERROR_TOAST_DURATION,
            // The override carries a serializable invocation; the tracker holds the live invoker to run it.
            // `actionAlt` is required for the toast to render its action button (defaults to the label).
            ...(actionLabel && action
              ? { actionLabel, actionAlt: override?.actionAlt ?? actionLabel, onAction: () => runInvocation(action) }
              : {}),
          });
        }
      }

      // Drop bookkeeping for processes that have left the tree.
      for (const pid of lastState.keys()) {
        if (!seen.has(pid)) {
          lastState.delete(pid);
        }
      }
    };

    const unsubscribeMonitor = registry.subscribe(monitor.processTreeAtom, handleProcesses);

    //
    // Plugin failures — show one toast when any plugin fails to activate, with a link to the registry.
    //

    let hasShownFailureToast = false;
    let importFailureReported = false;

    const handleFailures = (failures: readonly PluginManager.PluginFailure[]) => {
      if (failures.length === 0) {
        hasShownFailureToast = false;
        return;
      }
      // A failed import is already offered a reload, which the registry cannot fix.
      if (
        hasShownFailureToast ||
        (importFailureReported && failures.every((failure) => ModuleImport.isImportFailure(failure.error)))
      ) {
        return;
      }
      hasShownFailureToast = true;
      // The fixed id keeps at most one failure toast visible — `upsertToast` replaces any stale one.
      const toast: LayoutOperation.Toast = {
        id: PLUGIN_FAILURE_TOAST_ID,
        title: ['plugin-failure.title', { ns: DeckNamespace.key }],
        description: ['plugin-failure.description', { ns: DeckNamespace.key }],
        icon: 'ph--warning--regular',
        duration: ERROR_TOAST_DURATION,
        ...(SettingsOperation.isPluginRegistryAvailable(registry.get(manager.enabled))
          ? {
              actionLabel: ['plugin-failure-action.label', { ns: DeckNamespace.key }],
              actionAlt: ['plugin-failure-action.alt', { ns: DeckNamespace.key }],
              onAction: () => void invoker.invokePromise(SettingsOperation.OpenPluginRegistry, {}),
            }
          : {}),
      };
      const state = registry.get(ephemeralAtom);
      registry.set(ephemeralAtom, { ...state, toasts: upsertToast(state.toasts, toast) });
    };

    const unsubscribeFailures = registry.subscribe(manager.failed, handleFailures);

    //
    // Module import failures — one persistent toast prompting a reload.
    //

    const handleImportFailure = () => {
      importFailureReported = true;
      const state = registry.get(ephemeralAtom);
      // Read from the toast list rather than a flag, so a dismissed toast returns on the next failure.
      if (state.toasts.some(({ id }) => id === IMPORT_FAILURE_TOAST_ID)) {
        return;
      }
      const toast: LayoutOperation.Toast = {
        id: IMPORT_FAILURE_TOAST_ID,
        title: ['module-import-failure.title', { ns: DeckNamespace.key }],
        description: ['module-import-failure.description', { ns: DeckNamespace.key }],
        icon: 'ph--arrow-clockwise--regular',
        // Stays until acted on: the failed part of the app stays broken until the page reloads.
        duration: Number.POSITIVE_INFINITY,
        actionLabel: ['module-import-failure-action.label', { ns: DeckNamespace.key }],
        actionAlt: ['module-import-failure-action.alt', { ns: DeckNamespace.key }],
        onAction: () => window.location.reload(),
      };
      // Pointing at the registry only helps a failure that a reload does not fix.
      const onlyImportFailures = registry
        .get(manager.failed)
        .every((failure) => ModuleImport.isImportFailure(failure.error));
      const toasts = onlyImportFailures
        ? state.toasts.filter(({ id }) => id !== PLUGIN_FAILURE_TOAST_ID)
        : state.toasts;
      registry.set(ephemeralAtom, { ...state, toasts: upsertToast(toasts, toast) });
    };

    const unsubscribeImportFailures = ModuleImport.subscribe(handleImportFailure);

    //
    // Undo — driven by the history tracker's `undoable` stream (it owns the registry lookup).
    //

    const showUndoToast = (message: LayoutOperation.Toast['title'], onUndo: () => void) => {
      const undoId = `notify-undo-${crypto.randomUUID()}`;
      const state = registry.get(ephemeralAtom);
      // Replace the previous undo toast (only the most recent action can be undone).
      const toasts = state.currentUndoId
        ? state.toasts.filter((toast) => toast.id !== state.currentUndoId)
        : state.toasts;
      const toast: LayoutOperation.Toast = {
        id: undoId,
        title: message ?? ['undo-available.label', { ns: DeckNamespace.key }],
        duration: UNDO_TOAST_DURATION,
        actionLabel: ['undo-action.label', { ns: DeckNamespace.key }],
        actionAlt: ['undo-action.alt', { ns: DeckNamespace.key }],
        closeLabel: ['undo-close.label', { ns: DeckNamespace.key }],
        onAction: onUndo,
      };
      registry.set(ephemeralAtom, { ...state, currentUndoId: undoId, toasts: upsertToast(toasts, toast) });
    };

    // The history tracker may be contributed after this module activates; `waitFor` resolves
    // it once available, then we observe its undoable stream.
    const undoFiber = Effect.runFork(
      Effect.gen(function* () {
        const historyTracker = yield* Capability.waitFor(Capabilities.HistoryTracker);
        yield* Stream.fromPubSub(historyTracker.undoable).pipe(
          // An editor with its own undo keys records its edits without a toast.
          Stream.filter((event) => event.toast !== false),
          Stream.runForEach((event) =>
            Effect.sync(() => showUndoToast(event.message, () => void historyTracker.undoPromise())),
          ),
        );
      }).pipe(Effect.provideService(Capability.Service, capabilities)),
    );

    // Track all subscriptions so they are torn down when the module deactivates.
    yield* Effect.addFinalizer(() =>
      Effect.gen(function* () {
        unsubscribeMonitor();
        unsubscribeFailures();
        unsubscribeImportFailures();
        yield* Fiber.interrupt(undoFiber);
      }),
    );
    return [];
  }),
);
