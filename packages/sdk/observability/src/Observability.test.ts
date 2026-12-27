//
// Copyright 2025 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as Function from 'effect/Function';
import { expect, vi } from 'vitest';

import { ObservabilityError } from './errors.ts';
import * as Observability from './Observability.ts';
import * as ObservabilityExtension from './ObservabilityExtension.ts';

const createMockExtension = (
  overrides?: Partial<ObservabilityExtension.Extension> & { apis?: ObservabilityExtension.ExtensionApi[] },
): ObservabilityExtension.Extension => ({
  initialize: vi.fn(() => Effect.succeed(undefined)),
  close: vi.fn(() => Effect.succeed(undefined)),
  enable: vi.fn(() => Effect.succeed(undefined)),
  disable: vi.fn(() => Effect.succeed(undefined)),
  flush: vi.fn(() => Effect.succeed(undefined)),
  identify: vi.fn(),
  alias: vi.fn(),
  setTags: vi.fn(),
  enabled: true,
  apis: [],
  ...overrides,
});

describe('Observability', () => {
  describe('lifecycle', () => {
    it.effect('initializes all extensions in order', () =>
      Effect.gen(function* () {
        const callOrder: number[] = [];
        const ext1 = createMockExtension({
          initialize: vi.fn(() => {
            callOrder.push(1);
            return Effect.succeed(undefined);
          }),
        });
        const ext2 = createMockExtension({
          initialize: vi.fn(() => {
            callOrder.push(2);
            return Effect.succeed(undefined);
          }),
        });

        yield* Function.pipe(
          Observability.make(),
          Observability.addExtension(Effect.succeed(ext1)),
          Observability.addExtension(Effect.succeed(ext2)),
          Observability.initialize,
        );
        expect(callOrder).toEqual([1, 2]);
      }),
    );

    it.effect('calls close on all extensions', () =>
      Effect.gen(function* () {
        const ext1 = createMockExtension();
        const ext2 = createMockExtension();

        const obs = yield* Function.pipe(
          Observability.make(),
          Observability.addExtension(Effect.succeed(ext1)),
          Observability.addExtension(Effect.succeed(ext2)),
          Observability.initialize,
        );
        yield* obs.close();
        expect(ext1.close).toHaveBeenCalled();
        expect(ext2.close).toHaveBeenCalled();
      }),
    );

    it.effect('initialize is idempotent (second call is no-op)', () =>
      Effect.gen(function* () {
        const ext = createMockExtension();
        const obs = yield* Function.pipe(
          Observability.make(),
          Observability.addExtension(Effect.succeed(ext)),
          Observability.initialize,
        );
        yield* obs.initialize();
        expect(ext.initialize).toHaveBeenCalledTimes(1);
      }),
    );

    it.effect('initialize resets on error (can retry)', () =>
      Effect.gen(function* () {
        let callCount = 0;
        const ext = createMockExtension({
          initialize: vi.fn(() =>
            ++callCount === 1
              ? Effect.fail(new ObservabilityError({ message: 'init failed' }))
              : Effect.succeed(undefined),
          ),
        });

        const obs = yield* Function.pipe(Observability.make(), Observability.addExtension(Effect.succeed(ext)));
        // First init fails but is caught internally.
        yield* obs.initialize();
        // Can retry since _initialized was reset.
        yield* obs.initialize();
        expect(callCount).toBe(2);
      }),
    );

    it.effect('close clears subscriptions', () =>
      Effect.gen(function* () {
        const cleanup = vi.fn();
        const provider: Observability.DataProvider = () => Effect.succeed(cleanup);

        const obs = yield* Function.pipe(
          Observability.make(),
          Observability.addDataProvider(provider),
          Observability.initialize,
        );
        yield* obs.close();
        expect(cleanup).toHaveBeenCalled();
      }),
    );
  });

  describe('enable/disable', () => {
    it.effect('enable calls enable on all extensions', () =>
      Effect.gen(function* () {
        const ext1 = createMockExtension();
        const ext2 = createMockExtension();
        const obs = yield* Function.pipe(
          Observability.make(),
          Observability.addExtension(Effect.succeed(ext1)),
          Observability.addExtension(Effect.succeed(ext2)),
          Observability.initialize,
        );
        yield* obs.enable();
        expect(ext1.enable).toHaveBeenCalled();
        expect(ext2.enable).toHaveBeenCalled();
      }),
    );

    it.effect('disable calls disable on all extensions', () =>
      Effect.gen(function* () {
        const ext1 = createMockExtension();
        const ext2 = createMockExtension();
        const obs = yield* Function.pipe(
          Observability.make(),
          Observability.addExtension(Effect.succeed(ext1)),
          Observability.addExtension(Effect.succeed(ext2)),
          Observability.initialize,
        );
        yield* obs.disable();
        expect(ext1.disable).toHaveBeenCalled();
        expect(ext2.disable).toHaveBeenCalled();
      }),
    );

    it.effect('disable reaches every extension when one fails', () =>
      Effect.gen(function* () {
        const ext1 = createMockExtension({ disable: vi.fn(() => Effect.die(new Error('shutdown failed'))) });
        const ext2 = createMockExtension();
        const obs = yield* Function.pipe(
          Observability.make(),
          Observability.addExtension(Effect.succeed(ext1)),
          Observability.addExtension(Effect.succeed(ext2)),
          Observability.initialize,
        );
        yield* obs.disable();
        expect(ext2.disable).toHaveBeenCalled();
      }),
    );
  });

  describe('flush', () => {
    it.effect('flush calls flush on all extensions', () =>
      Effect.gen(function* () {
        const ext1 = createMockExtension();
        const ext2 = createMockExtension();
        const obs = yield* Function.pipe(
          Observability.make(),
          Observability.addExtension(Effect.succeed(ext1)),
          Observability.addExtension(Effect.succeed(ext2)),
          Observability.initialize,
        );
        yield* obs.flush();
        expect(ext1.flush).toHaveBeenCalled();
        expect(ext2.flush).toHaveBeenCalled();
      }),
    );
  });

  describe('extensions', () => {
    it.effect('cannot add extension after initialization', () =>
      Effect.gen(function* () {
        const obs = yield* Function.pipe(Observability.make(), Observability.initialize);
        // addExtension calls the internal _addExtension which throws an invariant after init.
        // The invariant throw becomes a defect inside Effect.gen.
        const exit = yield* Function.pipe(
          Effect.succeed(obs),
          Observability.addExtension(Effect.succeed(createMockExtension())),
          Effect.exit,
        );
        expect(Exit.isFailure(exit)).toBe(true);
      }),
    );

    it.effect('enabled returns true when all extensions are enabled', () =>
      Effect.gen(function* () {
        const ext1 = createMockExtension({ enabled: true });
        const ext2 = createMockExtension({ enabled: true });
        const obs = yield* Function.pipe(
          Observability.make(),
          Observability.addExtension(Effect.succeed(ext1)),
          Observability.addExtension(Effect.succeed(ext2)),
          Observability.initialize,
        );
        expect(obs.enabled).toBe(true);
      }),
    );

    it.effect('enabled returns false when any extension is disabled', () =>
      Effect.gen(function* () {
        const ext1 = createMockExtension({ enabled: true });
        const ext2 = createMockExtension({ enabled: false });
        const obs = yield* Function.pipe(
          Observability.make(),
          Observability.addExtension(Effect.succeed(ext1)),
          Observability.addExtension(Effect.succeed(ext2)),
          Observability.initialize,
        );
        expect(obs.enabled).toBe(false);
      }),
    );
  });

  describe('identify/alias', () => {
    it.effect('identify forwards to all extensions', () =>
      Effect.gen(function* () {
        const ext1 = createMockExtension();
        const ext2 = createMockExtension();
        const obs = yield* Function.pipe(
          Observability.make(),
          Observability.addExtension(Effect.succeed(ext1)),
          Observability.addExtension(Effect.succeed(ext2)),
          Observability.initialize,
        );
        obs.identify('user-1', { name: 'Alice' }, { first_seen: 'today' });
        expect(ext1.identify).toHaveBeenCalledWith('user-1', { name: 'Alice' }, { first_seen: 'today' });
        expect(ext2.identify).toHaveBeenCalledWith('user-1', { name: 'Alice' }, { first_seen: 'today' });
      }),
    );

    it.effect('alias forwards to all extensions', () =>
      Effect.gen(function* () {
        const ext1 = createMockExtension();
        const ext2 = createMockExtension();
        const obs = yield* Function.pipe(
          Observability.make(),
          Observability.addExtension(Effect.succeed(ext1)),
          Observability.addExtension(Effect.succeed(ext2)),
          Observability.initialize,
        );
        obs.alias('new-id', 'old-id');
        expect(ext1.alias).toHaveBeenCalledWith('new-id', 'old-id');
        expect(ext2.alias).toHaveBeenCalledWith('new-id', 'old-id');
      }),
    );
  });

  describe('setTags', () => {
    it.effect('forwards processed tags to all extensions', () =>
      Effect.gen(function* () {
        const ext = createMockExtension();
        const obs = yield* Function.pipe(
          Observability.make(),
          Observability.addExtension(Effect.succeed(ext)),
          Observability.initialize,
        );
        obs.setTags({ key: 'value' });
        expect(ext.setTags).toHaveBeenCalledWith({ key: 'value' }, undefined);
      }),
    );

    it.effect('filters out undefined values', () =>
      Effect.gen(function* () {
        const ext = createMockExtension();
        const obs = yield* Function.pipe(
          Observability.make(),
          Observability.addExtension(Effect.succeed(ext)),
          Observability.initialize,
        );
        obs.setTags({ key: 'value', empty: undefined });
        expect(ext.setTags).toHaveBeenCalledWith({ key: 'value' }, undefined);
      }),
    );

    it.effect('converts values to strings', () =>
      Effect.gen(function* () {
        const ext = createMockExtension();
        const obs = yield* Function.pipe(
          Observability.make(),
          Observability.addExtension(Effect.succeed(ext)),
          Observability.initialize,
        );
        obs.setTags({ count: 42, flag: true });
        expect(ext.setTags).toHaveBeenCalledWith({ count: '42', flag: 'true' }, undefined);
      }),
    );

    it.effect('filters by kind when specified', () =>
      Effect.gen(function* () {
        const errorsExt = createMockExtension({
          apis: [{ kind: 'errors', isAvailable: () => Effect.succeed(true), captureException: vi.fn() }],
        });
        const eventsExt = createMockExtension({
          apis: [{ kind: 'events', isAvailable: () => Effect.succeed(true), captureEvent: vi.fn() }],
        });
        const obs = yield* Function.pipe(
          Observability.make(),
          Observability.addExtension(Effect.succeed(errorsExt)),
          Observability.addExtension(Effect.succeed(eventsExt)),
          Observability.initialize,
        );

        obs.setTags({ key: 'value' }, 'errors');
        expect(errorsExt.setTags).toHaveBeenCalledWith({ key: 'value' }, 'errors');
        // The eventsExt is skipped because its api kind ('events') !== 'errors'.
        expect(eventsExt.setTags).not.toHaveBeenCalled();
      }),
    );
  });

  describe('api delegation', () => {
    it.effect('errors.captureException delegates to error-kind extensions only', () =>
      Effect.gen(function* () {
        const captureException = vi.fn();
        const errorsExt = createMockExtension({
          apis: [{ kind: 'errors', isAvailable: () => Effect.succeed(true), captureException }],
        });
        const eventsExt = createMockExtension({
          apis: [{ kind: 'events', isAvailable: () => Effect.succeed(true), captureEvent: vi.fn() }],
        });
        const obs = yield* Function.pipe(
          Observability.make(),
          Observability.addExtension(Effect.succeed(errorsExt)),
          Observability.addExtension(Effect.succeed(eventsExt)),
          Observability.initialize,
        );
        const error = new Error('test');
        obs.errors.captureException(error, { context: 'test' });
        expect(captureException).toHaveBeenCalledWith(error, { context: 'test' });
      }),
    );

    it.effect('events.captureEvent delegates to events-kind extensions only', () =>
      Effect.gen(function* () {
        const captureEvent = vi.fn();
        const eventsExt = createMockExtension({
          apis: [{ kind: 'events', isAvailable: () => Effect.succeed(true), captureEvent }],
        });
        const errorsExt = createMockExtension({
          apis: [{ kind: 'errors', isAvailable: () => Effect.succeed(true), captureException: vi.fn() }],
        });
        const obs = yield* Function.pipe(
          Observability.make(),
          Observability.addExtension(Effect.succeed(eventsExt)),
          Observability.addExtension(Effect.succeed(errorsExt)),
          Observability.initialize,
        );
        obs.events.captureEvent('button_click', { page: 'home' });
        expect(captureEvent).toHaveBeenCalledWith('button_click', { page: 'home' });
      }),
    );

    it.effect('support delegates to support-kind extensions only', () =>
      Effect.gen(function* () {
        const uploadLogs = vi.fn(async () => 'logs/1.ndjson');
        const sessionContext = vi.fn(() => ({ distinctId: 'd', widgetSessionId: 'w' }));
        const flushLogs = vi.fn(async () => {});
        const dump = new Blob(['{}']);
        const exportLogs = vi.fn(async () => dump);
        const uploadNdjson = vi.fn(async () => 'trajectories/1.ndjson.gz');
        const supportExt = createMockExtension({
          apis: [
            {
              kind: 'support',
              isAvailable: () => Effect.succeed(true),
              uploadLogs,
              exportLogs,
              uploadNdjson,
              sessionContext,
              flushLogs,
            },
          ],
        });
        const obs = yield* Function.pipe(
          Observability.make(),
          Observability.addExtension(Effect.succeed(supportExt)),
          Observability.initialize,
        );
        expect(yield* Effect.promise(() => obs.support.uploadLogs())).toBe('logs/1.ndjson');
        expect(yield* Effect.promise(() => obs.support.uploadNdjson('{}', 'trajectory'))).toBe(
          'trajectories/1.ndjson.gz',
        );
        expect(yield* Effect.promise(() => obs.support.exportLogs())).toBe(dump);
        expect(uploadNdjson).toHaveBeenCalledWith('{}', 'trajectory');
        expect(obs.support.sessionContext()).toEqual({ distinctId: 'd', widgetSessionId: 'w' });
        yield* Effect.promise(() => obs.support.flushLogs({ ticketId: 'ticket-1' }));
        expect(flushLogs).toHaveBeenCalledWith({ ticketId: 'ticket-1' });
      }),
    );

    it.effect('metrics delegates to metrics-kind extensions only', () =>
      Effect.gen(function* () {
        const gauge = vi.fn();
        const increment = vi.fn();
        const distribution = vi.fn();
        const observe = vi.fn(() => () => {});
        const metricsExt = createMockExtension({
          apis: [{ kind: 'metrics', isAvailable: () => Effect.succeed(true), gauge, increment, distribution, observe }],
        });
        const obs = yield* Function.pipe(
          Observability.make(),
          Observability.addExtension(Effect.succeed(metricsExt)),
          Observability.initialize,
        );
        const callback = () => 1;
        obs.metrics.gauge('cpu', 0.5, { host: 'a' }, { unit: '1' });
        obs.metrics.increment('requests', 1, { route: '/api' }, { unit: '{request}' });
        obs.metrics.distribution('latency', 120, { endpoint: '/api' }, { unit: 's' });
        obs.metrics.observe('spaces', callback, { host: 'a' }, { unit: '{space}' });
        expect(gauge).toHaveBeenCalledWith('cpu', 0.5, { host: 'a' }, { unit: '1' });
        expect(increment).toHaveBeenCalledWith('requests', 1, { route: '/api' }, { unit: '{request}' });
        expect(distribution).toHaveBeenCalledWith('latency', 120, { endpoint: '/api' }, { unit: 's' });
        expect(observe).toHaveBeenCalledWith('spaces', callback, { host: 'a' }, { unit: '{space}' });
      }),
    );

    it.effect('metrics.observe cleanup unregisters from every extension', () =>
      Effect.gen(function* () {
        // The contract: one cleanup fn tears down every extension's registration, not just the first.
        const cleaned: string[] = [];
        const extensionFor = (name: string) =>
          createMockExtension({
            apis: [
              {
                kind: 'metrics',
                isAvailable: () => Effect.succeed(true),
                gauge: () => {},
                increment: () => {},
                distribution: () => {},
                observe: () => () => cleaned.push(name),
              },
            ],
          });
        const obs = yield* Function.pipe(
          Observability.make(),
          Observability.addExtension(Effect.succeed(extensionFor('first'))),
          Observability.addExtension(Effect.succeed(extensionFor('second'))),
          Observability.initialize,
        );
        const cleanup = obs.metrics.observe('spaces', () => 3);
        expect(cleaned).toEqual([]);
        cleanup();
        expect(cleaned).toEqual(['first', 'second']);
      }),
    );

    it.effect('ignores extensions that do not provide the requested kind', () =>
      Effect.gen(function* () {
        const captureException = vi.fn();
        const ext = createMockExtension({
          apis: [{ kind: 'errors', isAvailable: () => Effect.succeed(true), captureException }],
        });
        const obs = yield* Function.pipe(
          Observability.make(),
          Observability.addExtension(Effect.succeed(ext)),
          Observability.initialize,
        );
        // Call events — errors extension should not be invoked.
        obs.events.captureEvent('test', {});
        expect(captureException).not.toHaveBeenCalled();
      }),
    );
  });

  describe('data providers', () => {
    it.effect('providers registered before init run during initialization', () =>
      Effect.gen(function* () {
        const providerFn = vi.fn();
        const provider: Observability.DataProvider = (obs) => {
          providerFn(obs);
          return Effect.succeed(undefined);
        };

        yield* Function.pipe(Observability.make(), Observability.addDataProvider(provider), Observability.initialize);
        expect(providerFn).toHaveBeenCalledTimes(1);
      }),
    );

    it.effect('addDataProvider (post-init) immediately runs provider', () =>
      Effect.gen(function* () {
        const cleanup = vi.fn();
        const provider: Observability.DataProvider = () => Effect.succeed(cleanup);

        const obs = yield* Function.pipe(Observability.make(), Observability.initialize);
        yield* obs.addDataProvider(provider);
        // Provider runs immediately; cleanup registered.
        yield* obs.close();
        expect(cleanup).toHaveBeenCalled();
      }),
    );

    it.effect('provider cleanup functions are called on close', () =>
      Effect.gen(function* () {
        const cleanup1 = vi.fn();
        const cleanup2 = vi.fn();
        const provider1: Observability.DataProvider = () => Effect.succeed(cleanup1);
        const provider2: Observability.DataProvider = () => Effect.succeed(cleanup2);

        const obs = yield* Function.pipe(
          Observability.make(),
          Observability.addDataProvider(provider1),
          Observability.addDataProvider(provider2),
          Observability.initialize,
        );
        yield* obs.close();
        expect(cleanup1).toHaveBeenCalled();
        expect(cleanup2).toHaveBeenCalled();
      }),
    );

    it.effect('provider errors do not crash initialization', () =>
      Effect.gen(function* () {
        const failingProvider: Observability.DataProvider = () =>
          Effect.fail(new ObservabilityError({ message: 'provider failed' }));
        const obs = yield* Function.pipe(Observability.make(), Observability.addDataProvider(failingProvider));
        // Should not throw — error is caught internally.
        yield* obs.initialize();
      }),
    );
  });

  describe('composition helpers', () => {
    it.effect('make() creates a new Observability instance', () =>
      Effect.gen(function* () {
        const obs = yield* Observability.make();
        expect(obs).toBeDefined();
        expect(typeof obs.initialize).toBe('function');
        expect(typeof obs.close).toBe('function');
        expect(typeof obs.enable).toBe('function');
        expect(typeof obs.disable).toBe('function');
      }),
    );

    it.effect('addExtension pipes an extension into the instance', () =>
      Effect.gen(function* () {
        const ext = createMockExtension();
        const obs = yield* Function.pipe(Observability.make(), Observability.addExtension(Effect.succeed(ext)));
        yield* obs.initialize();
        expect(ext.initialize).toHaveBeenCalled();
      }),
    );

    it.effect('addDataProvider pipes a provider into the instance', () =>
      Effect.gen(function* () {
        const providerFn = vi.fn(() => Effect.succeed(undefined));
        const provider: Observability.DataProvider = () => providerFn();

        const obs = yield* Function.pipe(Observability.make(), Observability.addDataProvider(provider));
        yield* obs.initialize();
        expect(providerFn).toHaveBeenCalled();
      }),
    );

    it.effect('initialize triggers initialization', () =>
      Effect.gen(function* () {
        const ext = createMockExtension();
        const obs = yield* Function.pipe(
          Observability.make(),
          Observability.addExtension(Effect.succeed(ext)),
          Observability.initialize,
        );
        expect(ext.initialize).toHaveBeenCalled();
        expect(obs).toBeDefined();
      }),
    );

    it.effect('full pipeline: make -> addExtension -> addDataProvider -> initialize', () =>
      Effect.gen(function* () {
        const ext = createMockExtension();
        const providerFn = vi.fn(() => Effect.succeed(undefined));
        const provider: Observability.DataProvider = () => providerFn();

        const obs = yield* Function.pipe(
          Observability.make(),
          Observability.addExtension(Effect.succeed(ext)),
          Observability.addDataProvider(provider),
          Observability.initialize,
        );

        expect(ext.initialize).toHaveBeenCalled();
        expect(providerFn).toHaveBeenCalled();
        expect(obs.enabled).toBe(true);
      }),
    );
  });
});
