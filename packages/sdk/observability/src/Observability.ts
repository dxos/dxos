//
// Copyright 2025 DXOS.org
//

// @import-as-namespace

import * as Array from 'effect/Array';
import * as Cause from 'effect/Cause';
import * as Effect from 'effect/Effect';
import * as Function from 'effect/Function';

import { type CleanupFn, SubscriptionList } from '@dxos/async';
import { invariant } from '@dxos/invariant';
import { log } from '@dxos/log';

import * as ObservabilityExtension from './ObservabilityExtension.ts';

export * from './storage/index.ts';

const attachAiCapture = async (observability: Observability): Promise<CleanupFn> => {
  const { AiSpanProcessor, contentCaptureAllowed } = await import('./ai/AiObservability.ts');
  // The fanout alone, not the extensions barrel: a dynamic import's target is bundled whole, and the
  // barrel would carry every OTel exporter and posthog-js into hosts that use neither.
  const { addSpanProcessor } = await import('./extensions/otel/span-fanout.ts');
  return addSpanProcessor(
    new AiSpanProcessor({
      captureInference: (inference) => observability.ai.captureInference(inference),
      captureTurn: (turn) => observability.ai.captureTurn(turn),
      captureToolCall: (toolCall) => observability.ai.captureToolCall(toolCall),
      captureEnabled: () => observability.enabled,
      allowContent: contentCaptureAllowed,
    }),
  );
};

// TODO(wittjosiah): Figure out how to handle when telemetry is disabled.
//   In theory the setting should be both persisted and synchronized.
//   Initialize probably should still run for the cases where data is emitted manually (e.g., support tickets).

/**
 * Provider of observability data.
 */
export type DataProvider = (observability: Observability) => Effect.Effect<CleanupFn | void, Error>;

/**
 * Extensible observability provider.
 */
// TODO(wittjosiah): Add pipe method.
export interface Observability {
  initialize(): Effect.Effect<void>;
  close(): Effect.Effect<void>;
  enable(): Effect.Effect<void>;
  disable(): Effect.Effect<void>;
  flush(): Effect.Effect<void>;
  addDataProvider(dataProvider: DataProvider): Effect.Effect<void, Error>;
  identify(
    distinctId: string,
    attributes?: ObservabilityExtension.Attributes,
    setOnceAttributes?: ObservabilityExtension.Attributes,
  ): void;
  alias(distinctId: string, previousId?: string): void;
  setTags(tags: ObservabilityExtension.Attributes, kind?: ObservabilityExtension.Kind): void;
  enabled: boolean;
  errors: ObservabilityExtension.Errors;
  events: ObservabilityExtension.Events;
  support: ObservabilityExtension.Support;
  ai: ObservabilityExtension.Ai;
  mcp: ObservabilityExtension.Mcp;
  /** True if at least one extension of the given kind reports as available. */
  isAvailable(kind: ObservabilityExtension.Kind): Effect.Effect<boolean>;
  metrics: ObservabilityExtension.Metrics;
}

class ObservabilityImpl implements Observability {
  private _initialized = false;
  private readonly _extensions: ObservabilityExtension.Extension[] = [];
  private readonly _dataProviders: DataProvider[] = [];
  private readonly _subscriptions = new SubscriptionList();

  initialize(): Effect.Effect<void> {
    if (this._initialized) {
      return Effect.succeed(undefined);
    }

    const initializedExtensions: ObservabilityExtension.Extension[] = [];

    return Effect.gen({ self: this }, function* () {
      const context: ObservabilityExtension.ExtensionContext = {
        setTags: (tags, kind) => this.setTags(tags, kind),
      };
      for (const extension of this._extensions) {
        if (extension.initialize) {
          yield* extension.initialize(context);
        }
        initializedExtensions.push(extension);
      }

      const cleanups = yield* Effect.all(this._dataProviders.map((provider) => provider(this)));
      this._subscriptions.add(...cleanups.filter((cleanup) => cleanup !== undefined));
      this._subscriptions.add(yield* Effect.promise(() => attachAiCapture(this)));
      this._initialized = true;
    }).pipe(
      Effect.catch((error) =>
        Effect.gen({ self: this }, function* () {
          log.catch(error);
          // Roll back already-initialized extensions.
          for (const extension of initializedExtensions) {
            if (extension.close) {
              yield* extension.close().pipe(Effect.catch(() => Effect.succeed(undefined)));
            }
          }
          this._subscriptions.clear();
        }),
      ),
    );
  }

  close(): Effect.Effect<void> {
    return Effect.gen({ self: this }, function* () {
      this._subscriptions.clear();
      this._dataProviders.length = 0;
      for (const extension of this._extensions) {
        if (extension.close) {
          yield* extension.close();
        }
      }
      this._initialized = false;
    });
  }

  enable(): Effect.Effect<void> {
    return Effect.gen({ self: this }, function* () {
      for (const extension of this._extensions) {
        if (extension.enable) {
          yield* extension.enable();
        }
      }
    });
  }

  disable(): Effect.Effect<void> {
    return Effect.gen({ self: this }, function* () {
      for (const extension of this._extensions) {
        if (extension.disable) {
          // One extension failing to shut down must not leave a later one exporting.
          yield* extension
            .disable()
            .pipe(Effect.catchCause((cause) => Effect.sync(() => log.catch(Cause.squash(cause)))));
        }
      }
    });
  }

  flush(): Effect.Effect<void> {
    return Effect.gen({ self: this }, function* () {
      for (const extension of this._extensions) {
        if (extension.flush) {
          yield* extension.flush();
        }
      }
    });
  }

  _addExtension(extension: ObservabilityExtension.Extension): void {
    invariant(!this._initialized, 'Observability is already initialized');
    this._extensions.push(extension);
  }

  _addDataProvider(dataProvider: DataProvider): void {
    invariant(!this._initialized, 'Observability is already initialized');
    this._dataProviders.push(dataProvider);
  }

  /**
   * Adds a data provider and initializes it.
   */
  addDataProvider(dataProvider: DataProvider): Effect.Effect<void, Error> {
    return Effect.gen({ self: this }, function* () {
      this._dataProviders.push(dataProvider);
      const cleanup = yield* dataProvider(this);
      if (cleanup) {
        this._subscriptions.add(cleanup);
      }
    });
  }

  identify(
    distinctId: string,
    attributes?: ObservabilityExtension.Attributes,
    setOnceAttributes?: ObservabilityExtension.Attributes,
  ): void {
    for (const extension of this._extensions) {
      extension.identify?.(distinctId, attributes, setOnceAttributes);
    }
  }

  alias(distinctId: string, previousId?: string): void {
    for (const extension of this._extensions) {
      extension.alias?.(distinctId, previousId);
    }
  }

  setTags(tags: ObservabilityExtension.Attributes, kind?: ObservabilityExtension.Kind): void {
    for (const extension of this._extensions) {
      if (kind && !extension.apis.some((api) => api.kind === kind)) {
        continue;
      }

      const processedTags = Object.fromEntries(
        Object.entries(tags)
          .filter((entry): entry is [string, string | number | boolean] => entry[1] !== undefined)
          .map(([key, value]) => [key, value.toString()]),
      );
      extension.setTags?.(processedTags, kind);
    }
  }

  get enabled(): boolean {
    return this._extensions.every((extension) => extension.enabled);
  }

  get errors(): ObservabilityExtension.Errors {
    return {
      captureException: (error, attributes) => {
        for (const extension of this._getExtensions('errors')) {
          extension.captureException(error, attributes);
        }
      },
    };
  }

  get events(): ObservabilityExtension.Events {
    return {
      captureEvent: (event, attributes) => {
        for (const extension of this._getExtensions('events')) {
          extension.captureEvent(event, attributes);
        }
      },
    };
  }

  get mcp(): ObservabilityExtension.Mcp {
    return {
      captureInitialize: (client) => {
        for (const extension of this._getExtensions('mcp')) {
          extension.captureInitialize(client);
        }
      },
      captureToolCall: (call) => {
        for (const extension of this._getExtensions('mcp')) {
          extension.captureToolCall(call);
        }
      },
    };
  }

  get ai(): ObservabilityExtension.Ai {
    return {
      captureInference: (inference) => {
        for (const extension of this._getExtensions('ai')) {
          extension.captureInference(inference);
        }
      },
      captureTurn: (turn) => {
        for (const extension of this._getExtensions('ai')) {
          extension.captureTurn(turn);
        }
      },
      captureToolCall: (toolCall) => {
        for (const extension of this._getExtensions('ai')) {
          extension.captureToolCall(toolCall);
        }
      },
    };
  }

  get support(): ObservabilityExtension.Support {
    return {
      uploadLogs: async () => {
        let key: string | undefined;
        for (const extension of this._getExtensions('support')) {
          key = (await extension.uploadLogs()) ?? key;
        }
        return key;
      },
      exportLogs: async () => {
        for (const extension of this._getExtensions('support')) {
          const logs = await extension.exportLogs();
          if (logs) {
            return logs;
          }
        }
        return undefined;
      },
      uploadNdjson: async (ndjson, kind) => {
        let key: string | undefined;
        for (const extension of this._getExtensions('support')) {
          key = (await extension.uploadNdjson(ndjson, kind)) ?? key;
        }
        return key;
      },
      sessionContext: () => {
        for (const extension of this._getExtensions('support')) {
          const context = extension.sessionContext();
          if (context) {
            return context;
          }
        }
        return undefined;
      },
      flushLogs: async (attributes) => {
        for (const extension of this._getExtensions('support')) {
          await extension.flushLogs(attributes);
        }
      },
    };
  }

  isAvailable(kind: ObservabilityExtension.Kind): Effect.Effect<boolean> {
    const apis = this._getExtensions(kind);
    if (apis.length === 0) {
      return Effect.succeed(false);
    }
    return Effect.gen({ self: this }, function* () {
      for (const api of apis) {
        const available = yield* api.isAvailable();
        if (available) {
          return true;
        }
      }
      return false;
    });
  }

  get metrics(): ObservabilityExtension.Metrics {
    return {
      gauge: (name, value, attributes, meta) => {
        for (const extension of this._getExtensions('metrics')) {
          extension.gauge(name, value, attributes, meta);
        }
      },
      increment: (name, value, attributes, meta) => {
        for (const extension of this._getExtensions('metrics')) {
          extension.increment(name, value, attributes, meta);
        }
      },
      distribution: (name, value, attributes, meta) => {
        for (const extension of this._getExtensions('metrics')) {
          extension.distribution(name, value, attributes, meta);
        }
      },
      observe: (name, callback, attributes, meta) => {
        const cleanups = this._getExtensions('metrics').map((extension) =>
          extension.observe(name, callback, attributes, meta),
        );
        return () => {
          for (const cleanup of cleanups) {
            cleanup();
          }
        };
      },
    };
  }

  private _getExtensions<T extends ObservabilityExtension.Kind>(
    kind: T,
  ): Extract<ObservabilityExtension.ExtensionApi, { kind: T }>[] {
    return Function.pipe(
      this._extensions,
      Array.flatMap((extension) => extension.apis),
      Array.filter((api): api is Extract<ObservabilityExtension.ExtensionApi, { kind: T }> => api.kind === kind),
    );
  }
}

export const make = (): Effect.Effect<Observability> => Effect.succeed(new ObservabilityImpl());

export const addExtension = (_extension: Effect.Effect<ObservabilityExtension.Extension>) =>
  Effect.fn(function* (_observability: Effect.Effect<Observability>) {
    const observability = yield* _observability;
    const extension = yield* _extension;
    invariant('_addExtension' in observability && typeof observability._addExtension === 'function');
    observability._addExtension(extension);
    return observability;
  });

export const addDataProvider = (dataProvider: DataProvider) =>
  Effect.fn(function* (_observability: Effect.Effect<Observability>) {
    const observability = yield* _observability;
    invariant('_addDataProvider' in observability && typeof observability._addDataProvider === 'function');
    observability._addDataProvider(dataProvider);
    return observability;
  });

export const initialize = Effect.fn(function* (_observability: Effect.Effect<Observability>) {
  const observability = yield* _observability;
  yield* observability.initialize();
  return observability;
});
