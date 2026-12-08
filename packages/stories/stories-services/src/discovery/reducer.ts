//
// Copyright 2026 DXOS.org
//

import { type DemoEvent, type DiscoveryState, type ScriptView, type ServiceView } from './types.ts';

export const initialState: DiscoveryState = {
  budgetUsd: 0,
  spentUsd: 0,
  now: 0,
  registries: [],
  transcript: [],
  scripts: [],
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

/**
 * Folds one event into the view of a session. Pure, so a recording and a live source drive the same view; a
 * `session-started` event clears whatever came before it.
 */
export const reduce = (state: DiscoveryState, event: DemoEvent): DiscoveryState => {
  const now = Math.max(state.now, event.at);
  switch (event.type) {
    case 'session-started':
      return { ...initialState, budgetUsd: event.budgetUsd, now: event.at };

    case 'registry-sized': {
      const exists = state.registries.some((registry) => registry.id === event.registry.id);
      return {
        ...state,
        now,
        registries: exists
          ? state.registries.map((registry) => (registry.id === event.registry.id ? event.registry : registry))
          : [...state.registries, event.registry],
      };
    }

    case 'message':
      return {
        ...state,
        now,
        transcript: [
          ...state.transcript,
          { kind: 'message', id: event.id, role: event.role, text: event.text, at: event.at },
        ],
      };

    case 'script-started':
      return {
        ...state,
        now,
        transcript: [...state.transcript, { kind: 'script', id: event.id }],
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
        now,
        scripts: updateScript(state, event.id, (script) => ({ ...script, output: [...script.output, event.line] })),
      };

    case 'script-finished':
      return {
        ...state,
        now,
        scripts: updateScript(state, event.id, (script) => ({
          ...script,
          status: event.status,
          finishedAt: event.at,
          ...(event.error !== undefined ? { error: event.error } : {}),
        })),
      };

    case 'service-discovered': {
      if (state.services.some((service) => service.key === event.service.key)) {
        return { ...state, now };
      }
      return {
        ...state,
        now,
        services: [
          ...state.services,
          { ...event.service, calls: {}, failures: {}, costUsd: 0, discoveredAt: event.at },
        ],
      };
    }

    case 'service-call': {
      // A failed call is charged nothing, whatever the event claims.
      const cost = event.error === undefined ? event.costUsd : 0;
      return {
        ...state,
        now,
        spentUsd: state.spentUsd + cost,
        services: updateService(state, event.key, (service) => ({
          ...service,
          calls: { ...service.calls, [event.method]: (service.calls[event.method] ?? 0) + 1 },
          failures:
            event.error === undefined
              ? service.failures
              : { ...service.failures, [event.method]: (service.failures[event.method] ?? 0) + 1 },
          costUsd: service.costUsd + cost,
        })),
      };
    }

    case 'artifact-produced':
      return {
        ...state,
        now,
        artifacts: [...state.artifacts.filter((artifact) => artifact.id !== event.artifact.id), event.artifact],
      };
  }
};

/** The view after every event of `events`. */
export const replay = (events: readonly DemoEvent[], state: DiscoveryState = initialState): DiscoveryState =>
  events.reduce(reduce, state);
