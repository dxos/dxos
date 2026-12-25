//
// Copyright 2026 DXOS.org
//

import * as Result from 'effect/Result';
import * as Schema from 'effect/Schema';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import type * as CapabilityManager from '@dxos/app-framework/CapabilityManager';
import * as AppSpace from '@dxos/app-toolkit/AppSpace';
import { type Database } from '@dxos/echo';
import { type SpaceId } from '@dxos/keys';
import { log } from '@dxos/log';
import * as ClientCapabilities from '@dxos/plugin-client/ClientCapabilities';

import { CrxCapabilities, PageAction, Settings } from '#types';

/**
 * Dependencies for the invoke handler, injected so the handler can be
 * unit-tested without a capability manager (the capability module wires the
 * real implementations).
 */
export type InvokeDeps = {
  getActions: () => PageAction.PageAction[];
  getSettings: () => Settings.Settings;
  getTarget: () => Database.Database | undefined;
  invoke: (
    operation: PageAction.PageAction['operation'],
    input: unknown,
  ) => Promise<{ data?: { id?: string }; error?: unknown }>;
};

/**
 * Answer a registry-list request with the currently contributed actions as
 * serializable descriptors.
 */
export const handleListEvent = (detail: unknown, getActions: () => PageAction.PageAction[]): PageAction.ListAck => {
  const decoded = Schema.decodeUnknownResult(PageAction.ListRequest)(detail);
  if (Result.isFailure(decoded)) {
    log.info('rejected invalid page-actions list request');
    // Best-effort id echo so the extension can correlate the failure ack.
    const envelope = Schema.decodeUnknownResult(PageAction.Envelope)(detail);
    const id = Result.isSuccess(envelope) ? (envelope.success.id ?? '') : '';
    return { version: 1, id, ok: false, error: 'invalidPayload' };
  }
  return {
    version: 1,
    id: decoded.success.id,
    ok: true,
    actions: getActions().map(PageAction.toDescriptor),
  };
};

/**
 * Handle a single invoke request. Two-pass decode (loose envelope, then
 * strict payload) so newer versions yield `unsupportedVersion` rather than
 * the generic `invalidPayload`.
 */
export const handleInvokeEvent = async (detail: unknown, deps: InvokeDeps): Promise<PageAction.InvokeAck> => {
  const envelope = Schema.decodeUnknownResult(PageAction.Envelope)(detail);
  if (Result.isFailure(envelope)) {
    log.info('rejected invalid page-action envelope');
    return { version: 1, id: '', ok: false, error: 'invalidPayload' };
  }
  // Best-effort id echo so the extension can correlate failure acks.
  const envelopeId = envelope.success.id ?? '';

  // Master toggle: when off, the bridge acks (so the extension does not time
  // out) but ignores all extension-initiated actions.
  if (!Settings.withDefaults(deps.getSettings()).enabled) {
    log.info('ignored page action: extension actions disabled in settings');
    return { version: 1, id: envelopeId, ok: false, error: 'disabled' };
  }

  if (envelope.success.version !== 1) {
    log.info('rejected unsupported page-action version', { version: envelope.success.version });
    return { version: 1, id: envelopeId, ok: false, error: 'unsupportedVersion' };
  }

  const decoded = Schema.decodeUnknownResult(PageAction.InvokeRequest)(detail);
  if (Result.isFailure(decoded)) {
    log.info('rejected invalid page-action payload');
    return { version: 1, id: envelopeId, ok: false, error: 'invalidPayload' };
  }
  const request = decoded.success;

  const action = deps.getActions().find((candidate) => candidate.id === request.actionId);
  if (!action) {
    log.info('rejected unknown page action', { actionId: request.actionId });
    return { version: 1, id: request.id, ok: false, error: 'unknownAction' };
  }

  const target = deps.getTarget();
  if (!target) {
    return { version: 1, id: request.id, ok: false, error: 'noSpace' };
  }

  try {
    const { data, error } = await deps.invoke(action.operation, { snapshot: request.inputs, target });
    if (error || !data) {
      log.info('page-action operation failed', { actionId: action.id, error });
      return { version: 1, id: request.id, ok: false, error: 'operationFailed' };
    }
    log.info('page action invoked', { actionId: action.id, objectId: data.id });
    return { version: 1, id: request.id, ok: true, objectId: data.id };
  } catch (err) {
    log.catch(err);
    return { version: 1, id: request.id, ok: false, error: 'operationFailed' };
  }
};

/**
 * Attach the page-actions window event listeners, and announce the page to the extension now and each time the
 * contributed actions change. Returns a disposer.
 * Actions are resolved per-event via `getAll` so late-activating plugins are
 * always included.
 */
export const installPageActionListeners = (
  capabilities: CapabilityManager.CapabilityManager,
  invoker: Pick<Capabilities.OperationInvoker, 'invokePromise'>,
  onResult?: (ack: PageAction.InvokeAck, label?: string, spaceId?: SpaceId) => void,
): (() => void) => {
  const getActions = () => capabilities.getAll(CrxCapabilities.PageAction).flat();

  const onList = (event: Event) => {
    const ack = handleListEvent((event as CustomEvent).detail, getActions);
    window.dispatchEvent(new CustomEvent(PageAction.LIST_ACK_EVENT, { detail: ack }));
  };

  const onInvoke = (event: Event) => {
    const detail = (event as CustomEvent).detail;
    // Resolved once so the ack's object is looked up in the space it was created in.
    let target: Database.Database | undefined;
    const deps: InvokeDeps = {
      getActions,
      getSettings: () => capabilities.get(Capabilities.AtomRegistry).get(capabilities.get(CrxCapabilities.Settings)),
      getTarget: () => {
        const client = capabilities.get(ClientCapabilities.Client);
        target = AppSpace.getActiveSpace(client, capabilities)?.db;
        return target;
      },
      invoke: (operation, input) => invoker.invokePromise(operation, input),
    };
    void handleInvokeEvent(detail, deps)
      .catch((err): PageAction.InvokeAck => {
        log.catch(err);
        return { version: 1, id: '', ok: false, error: 'operationFailed' };
      })
      .then((ack) => {
        window.dispatchEvent(new CustomEvent(PageAction.INVOKE_ACK_EVENT, { detail: ack }));
        try {
          const actionId = (detail as { actionId?: string } | null)?.actionId;
          onResult?.(ack, getActions().find((candidate) => candidate.id === actionId)?.label, target?.spaceId);
        } catch (err) {
          log.catch(err);
        }
      });
  };

  window.addEventListener(PageAction.LIST_EVENT, onList as EventListener);
  window.addEventListener(PageAction.INVOKE_EVENT, onInvoke as EventListener);

  // The extension caches the list it reads on each announcement, so a plugin that contributes an action later must
  // cause another one.
  const unsubscribe = capabilities
    .get(Capabilities.AtomRegistry)
    .subscribe(
      capabilities.atom(CrxCapabilities.PageAction),
      () => window.dispatchEvent(new CustomEvent(PageAction.READY_EVENT)),
      { immediate: true },
    );

  return () => {
    unsubscribe();
    window.removeEventListener(PageAction.LIST_EVENT, onList as EventListener);
    window.removeEventListener(PageAction.INVOKE_EVENT, onInvoke as EventListener);
  };
};
