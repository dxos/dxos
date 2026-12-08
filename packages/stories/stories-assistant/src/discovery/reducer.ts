//
// Copyright 2026 DXOS.org
//

import { type CallView, type DiscoveryEvent, type DiscoveryState, type ScriptView, type ServiceView } from './types.ts';

export const initialState: DiscoveryState = {
  budgetUsd: 0,
  spentUsd: 0,
  registries: [],
  scripts: [],
  calls: [],
  services: [],
  artifacts: [],
};

const updateScript = (state: DiscoveryState, id: string, update: (script: ScriptView) => ScriptView): ScriptView[] =>
  state.scripts.map((script) => (script.id === id ? update(script) : script));

const updateService = (
  state: DiscoveryState,
  key: string,
  update: (service: ServiceView) => ServiceView,
): ServiceView[] => state.services.map((service) => (service.key === key ? update(service) : service));

const increment = (counts: Record<string, number>, method: string): Record<string, number> => ({
  ...counts,
  [method]: (counts[method] ?? 0) + 1,
});

/**
 * Folds one event into the view of a session. Pure, so the view is the same however the events arrive; a
 * `session-started` event clears whatever came before it.
 */
export const reduce = (state: DiscoveryState, event: DiscoveryEvent): DiscoveryState => {
  switch (event.type) {
    case 'session-started':
      return { ...initialState, budgetUsd: event.budgetUsd };

    case 'registry-sized': {
      const exists = state.registries.some((registry) => registry.id === event.registry.id);
      return {
        ...state,
        registries: exists
          ? state.registries.map((registry) => (registry.id === event.registry.id ? event.registry : registry))
          : [...state.registries, event.registry],
      };
    }

    case 'script-started':
      return {
        ...state,
        scripts: [
          ...state.scripts,
          {
            id: event.id,
            index: state.scripts.length + 1,
            title: event.title,
            source: event.source,
            status: 'running',
            output: [],
            startedAt: event.at,
          },
        ],
      };

    case 'script-output':
      return {
        ...state,
        scripts: updateScript(state, event.id, (script) => ({ ...script, output: [...script.output, event.line] })),
      };

    case 'script-finished':
      return {
        ...state,
        scripts: updateScript(state, event.id, (script) => ({
          ...script,
          status: event.status,
          finishedAt: event.at,
          ...(event.error !== undefined ? { error: event.error } : {}),
        })),
      };

    case 'service-discovered':
      return state.services.some((service) => service.key === event.service.key)
        ? state
        : {
            ...state,
            services: [
              ...state.services,
              { ...event.service, calls: {}, failures: {}, costUsd: 0, discoveredAt: event.at },
            ],
          };

    case 'call-started':
      return {
        ...state,
        calls: [
          ...state.calls,
          {
            id: event.id,
            scriptId: event.scriptId,
            key: event.key,
            method: event.method,
            status: 'pending',
            costUsd: 0,
          },
        ],
        services: updateService(state, event.key, (service) => ({
          ...service,
          calls: increment(service.calls, event.method),
        })),
      };

    case 'call-finished': {
      const call = state.calls.find((candidate) => candidate.id === event.id);
      if (!call || call.status !== 'pending') {
        return state;
      }
      // A failed call is charged nothing, whatever the event claims.
      const cost = event.error === undefined ? event.costUsd : 0;
      const finished: CallView = {
        ...call,
        status: event.error === undefined ? 'ok' : 'failed',
        costUsd: cost,
        ...(event.error !== undefined ? { error: event.error } : {}),
      };
      return {
        ...state,
        spentUsd: state.spentUsd + cost,
        calls: state.calls.map((candidate) => (candidate.id === event.id ? finished : candidate)),
        services: updateService(state, call.key, (service) => ({
          ...service,
          failures: event.error === undefined ? service.failures : increment(service.failures, call.method),
          costUsd: service.costUsd + cost,
        })),
      };
    }

    case 'artifact-produced':
      return {
        ...state,
        artifacts: [...state.artifacts.filter((artifact) => artifact.id !== event.artifact.id), event.artifact],
      };
  }
};

/** The view after every event of `events`. */
export const replay = (events: readonly DiscoveryEvent[], state: DiscoveryState = initialState): DiscoveryState =>
  events.reduce(reduce, state);
