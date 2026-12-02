//
// Copyright 2026 DXOS.org
//

import { describe, expect, it } from '@effect/vitest';
import * as Context from 'effect/Context';
import * as Deferred from 'effect/Deferred';
import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as Fiber from 'effect/Fiber';
import * as Layer from 'effect/Layer';
import * as Scope from 'effect/Scope';
import * as Tracer from 'effect/Tracer';

import * as Process from '@dxos/compute/Process';
import * as Service from '@dxos/compute/Service';
import * as ServiceBroker from '@dxos/compute/ServiceBroker';
import * as EffectEx from '@dxos/effect/EffectEx';
import { makeRecordingTracer } from '@dxos/effect/testing';
import { SpaceId } from '@dxos/keys';

import { LayerDependencyCycleError } from './errors.ts';
import * as LayerStack from './LayerStack.ts';

//
// Test service tags.
//

class ServiceA extends Context.Service<ServiceA, { readonly value: string }>()('test/ServiceA') {}
class ServiceB extends Context.Service<ServiceB, { readonly value: string }>()('test/ServiceB') {}
class ServiceC extends Context.Service<ServiceC, { readonly value: string }>()('test/ServiceC') {}
class ServiceD extends Context.Service<ServiceD, { readonly value: string }>()('test/ServiceD') {}

/**
 * Helpers.
 */
const resolveWithScope = <A, E>(effect: Effect.Effect<A, E, Scope.Scope>) =>
  Effect.scoped(effect) as Effect.Effect<A, E, never>;

const sliceSpans: Tracer.Span[] = [];

describe('LayerStack', () => {
  it.effect(
    'builds service layers under the ambient tracer',
    Effect.fn(
      function* ({ expect }) {
        const layer = Service.provide(ServiceA, {
          lifecycle: 'application',
          make: () => Layer.effect(ServiceA, Effect.succeed({ value: 'a' }).pipe(Effect.withSpan('Slice.build'))),
        });

        const stack = new LayerStack.LayerStack({ layers: [layer] });
        yield* resolveWithScope(stack.getServiceBroker().resolve(ServiceA, {}));

        expect(sliceSpans.map(({ name }) => name)).toContain('Slice.build');
      },
      Effect.provide(Layer.succeed(Tracer.Tracer, makeRecordingTracer(sliceSpans))),
    ),
  );

  describe('ambient services', () => {
    it.effect(
      'satisfies a spec requirement from the services the embedder supplied',
      Effect.fn(function* ({ expect }) {
        const stack = new LayerStack.LayerStack({
          services: Context.make(ServiceA, { value: 'ambient' }),
          layers: [
            Service.provide(ServiceB, {
              lifecycle: 'application',
              requires: [ServiceA],
              make: () =>
                Layer.effect(
                  ServiceB,
                  Effect.map(ServiceA, (service) => ({ value: `b:${service.value}` })),
                ),
            }),
          ],
        });

        const resolved = yield* resolveWithScope(stack.getServiceBroker().resolve(ServiceB, {}));
        expect(resolved).toEqual({ value: 'b:ambient' });
      }),
    );

    it.effect(
      'is a fallback: a spec providing the same tag wins, for direct resolution and for its consumers',
      Effect.fn(function* ({ expect }) {
        const stack = new LayerStack.LayerStack({
          services: Context.make(ServiceA, { value: 'ambient' }),
          layers: [
            Service.provide(ServiceA, {
              lifecycle: 'application',
              make: () => Layer.succeed(ServiceA, { value: 'spec' }),
            }),
            Service.provide(ServiceB, {
              lifecycle: 'application',
              requires: [ServiceA],
              make: () =>
                Layer.effect(
                  ServiceB,
                  Effect.map(ServiceA, (service) => ({ value: `b:${service.value}` })),
                ),
            }),
          ],
        });

        const resolver = stack.getServiceBroker();
        expect(yield* resolveWithScope(resolver.resolve(ServiceA, {}))).toEqual({ value: 'spec' });
        expect(yield* resolveWithScope(resolver.resolve(ServiceB, {}))).toEqual({ value: 'b:spec' });
      }),
    );

    it.effect(
      'resolves an ambient service no spec provides',
      Effect.fn(function* ({ expect }) {
        const stack = new LayerStack.LayerStack({
          services: Context.make(ServiceA, { value: 'ambient' }),
          layers: [],
        });

        expect(yield* resolveWithScope(stack.getServiceBroker().resolve(ServiceA, {}))).toEqual({
          value: 'ambient',
        });
      }),
    );

    it.effect(
      'reaches a space-affinity spec as well',
      Effect.fn(function* ({ expect }) {
        const stack = new LayerStack.LayerStack({
          services: Context.make(ServiceA, { value: 'ambient' }),
          layers: [
            Service.provide(ServiceB, {
              lifecycle: 'space',
              requires: [ServiceA],
              make: () =>
                Layer.effect(
                  ServiceB,
                  Effect.map(ServiceA, (service) => ({ value: `b:${service.value}` })),
                ),
            }),
          ],
        });

        const resolved = yield* resolveWithScope(
          stack.getServiceBroker().resolve(ServiceB, { space: SpaceId.random() }),
        );
        expect(resolved).toEqual({ value: 'b:ambient' });
      }),
    );

    it.effect(
      'prunes a spec whose ambient requirement is absent, leaving the others',
      Effect.fn(function* ({ expect }) {
        const stack = new LayerStack.LayerStack({
          layers: [
            Service.provide(ServiceB, {
              lifecycle: 'application',
              requires: [ServiceA],
              make: () =>
                Layer.effect(
                  ServiceB,
                  Effect.map(ServiceA, (service) => ({ value: `b:${service.value}` })),
                ),
            }),
            Service.provide(ServiceC, {
              lifecycle: 'application',
              make: () => Layer.succeed(ServiceC, { value: 'c' }),
            }),
          ],
        });

        const exit = yield* Effect.exit(resolveWithScope(stack.getServiceBroker().resolve(ServiceB, {})));
        expect(Exit.isFailure(exit)).toBe(true);
        expect(yield* resolveWithScope(stack.getServiceBroker().resolve(ServiceC, {}))).toEqual({ value: 'c' });
      }),
    );
  });

  describe('teardown', () => {
    it.effect(
      'disposes every batch even when a later one fails',
      Effect.fn(function* ({ expect }) {
        const released: string[] = [];
        const stack = new LayerStack.LayerStack({
          layers: [
            Service.provide(ServiceA, {
              lifecycle: 'application',
              make: () =>
                Layer.effect(
                  ServiceA,
                  Effect.acquireRelease(Effect.succeed({ value: 'a' }), () =>
                    Effect.sync(() => {
                      released.push('a');
                    }),
                  ),
                ),
            }),
            Service.provide(ServiceB, {
              lifecycle: 'application',
              make: () =>
                Layer.effect(
                  ServiceB,
                  Effect.acquireRelease(Effect.succeed({ value: 'b' }), () => Effect.die(new Error('teardown failed'))),
                ),
            }),
          ],
        });

        // Resolved one at a time so each lands in its own batch runtime; the failing one is disposed
        // first, and the batch beneath it must still be released.
        yield* resolveWithScope(stack.getServiceBroker().resolve(ServiceA, {}));
        yield* resolveWithScope(stack.getServiceBroker().resolve(ServiceB, {}));

        const exit = yield* Effect.exit(stack.destroy());
        expect(Exit.isFailure(exit)).toBe(true);
        expect(released).toEqual(['a']);
      }),
    );
  });

  describe('layer', () => {
    it.effect(
      'takes its ambient services from the layer context, declared as tags',
      Effect.fn(function* ({ expect }) {
        const stackLayer = LayerStack.layer({
          services: [ServiceA],
          layers: [
            Service.provide(ServiceB, {
              lifecycle: 'application',
              requires: [ServiceA],
              make: () =>
                Layer.effect(
                  ServiceB,
                  Effect.map(ServiceA, (service) => ({ value: `b:${service.value}` })),
                ),
            }),
          ],
        });

        const resolved = yield* Effect.gen(function* () {
          const stack = yield* LayerStack.Service;
          return yield* resolveWithScope(stack.getServiceBroker().resolve(ServiceB, {}));
        }).pipe(Effect.provide(stackLayer), Effect.provideService(ServiceA, { value: 'declared' }), Effect.scoped);
        expect(resolved).toEqual({ value: 'b:declared' });
      }),
    );

    it.effect(
      'provides the resolver alongside the stack',
      Effect.fn(function* ({ expect }) {
        const stackLayer = LayerStack.layer({
          services: [],
          layers: [
            Service.provide(ServiceA, {
              lifecycle: 'application',
              make: () => Layer.succeed(ServiceA, { value: 'a' }),
            }),
          ],
        });

        const resolved = yield* ServiceBroker.resolve(ServiceA, {}).pipe(Effect.provide(stackLayer), Effect.scoped);
        expect(resolved).toEqual({ value: 'a' });
      }),
    );

    it.effect(
      'destroys the stack when the layer scope closes',
      Effect.fn(function* ({ expect }) {
        const released: string[] = [];
        const stackLayer = LayerStack.layer({
          services: [],
          layers: [
            Service.provide(ServiceA, {
              lifecycle: 'application',
              make: () =>
                Layer.effect(
                  ServiceA,
                  Effect.acquireRelease(Effect.succeed({ value: 'a' }), () =>
                    Effect.sync(() => {
                      released.push('a');
                    }),
                  ),
                ),
            }),
          ],
        });

        yield* Effect.gen(function* () {
          const stack = yield* LayerStack.Service;
          yield* resolveWithScope(stack.getServiceBroker().resolve(ServiceA, {}));
        }).pipe(Effect.provide(stackLayer), Effect.scoped);

        expect(released).toEqual(['a']);
      }),
    );
  });

  describe('eager specs', () => {
    it.effect(
      'builds a side-effect-only spec nothing asks for',
      Effect.fn(function* ({ expect }) {
        const built: string[] = [];
        const stack = new LayerStack.LayerStack({
          layers: [
            Service.provide(ServiceA, {
              lifecycle: 'application',
              make: () => Layer.succeed(ServiceA, { value: 'a' }),
            }),
            // Provides nothing, so only `eager` can pull it in.
            Service.sideEffect('test.sideEffect', {
              lifecycle: 'application',
              requires: [ServiceA],
              make: () => Layer.effectDiscard(Effect.map(ServiceA, (service) => built.push(service.value))),
            }),
          ],
        });

        yield* resolveWithScope(stack.getServiceBroker().resolve(ServiceA, {}));
        expect(built).toEqual(['a']);
      }),
    );

    it.effect(
      'leaves a lazy spec unbuilt until one of its tags is requested',
      Effect.fn(function* ({ expect }) {
        const built: string[] = [];
        const stack = new LayerStack.LayerStack({
          layers: [
            Service.provide(ServiceA, {
              lifecycle: 'application',
              make: () => Layer.succeed(ServiceA, { value: 'a' }),
            }),
            Service.provide(ServiceB, {
              lifecycle: 'application',
              make: () =>
                Layer.effect(
                  ServiceB,
                  Effect.sync(() => {
                    built.push('b');
                    return { value: 'b' };
                  }),
                ),
            }),
          ],
        });

        yield* resolveWithScope(stack.getServiceBroker().resolve(ServiceA, {}));
        expect(built).toEqual([]);

        yield* resolveWithScope(stack.getServiceBroker().resolve(ServiceB, {}));
        expect(built).toEqual(['b']);
      }),
    );

    it.effect(
      'builds an eager spec once across repeated resolutions',
      Effect.fn(function* ({ expect }) {
        let builds = 0;
        const stack = new LayerStack.LayerStack({
          layers: [
            Service.provide(ServiceA, {
              lifecycle: 'application',
              make: () => Layer.succeed(ServiceA, { value: 'a' }),
            }),
            Service.sideEffect('test.sideEffect', {
              lifecycle: 'application',
              make: () => Layer.effectDiscard(Effect.sync(() => void builds++)),
            }),
          ],
        });

        yield* resolveWithScope(stack.getServiceBroker().resolve(ServiceA, {}));
        yield* resolveWithScope(stack.getServiceBroker().resolve(ServiceA, {}));
        expect(builds).toEqual(1);
      }),
    );
  });

  it.effect(
    'disposes later-materialized batches before the ones they depend on',
    Effect.fn(function* ({ expect }) {
      const closed: string[] = [];
      const stack = new LayerStack.LayerStack({
        layers: [
          // Eager, so it lands in the slice's first batch.
          Service.provide(ServiceA, {
            lifecycle: 'application',
            eager: true,
            make: () =>
              Layer.effect(
                ServiceA,
                Effect.acquireRelease(Effect.succeed({ value: 'a' }), () => Effect.sync(() => closed.push('a'))),
              ),
          }),
          // Lazy and dependent, so it is materialized into a later batch.
          Service.provide(ServiceB, {
            lifecycle: 'application',
            requires: [ServiceA],
            make: () =>
              Layer.effect(
                ServiceB,
                Effect.acquireRelease(
                  Effect.map(ServiceA, (service) => ({ value: `b:${service.value}` })),
                  () => Effect.sync(() => closed.push('b')),
                ),
              ),
          }),
        ],
      });

      yield* resolveWithScope(stack.getServiceBroker().resolve(ServiceB, {}));
      yield* stack.destroy();
      expect(closed).toEqual(['b', 'a']);
    }),
  );

  describe('application-affinity resolution', () => {
    it.effect(
      'resolves a single service provided by an application-affinity layer',
      Effect.fn(function* ({ expect }) {
        const layer = Service.provide(ServiceA, {
          lifecycle: 'application',
          make: () => Layer.succeed(ServiceA, { value: 'a' }),
        });

        const stack = new LayerStack.LayerStack({ layers: [layer] });
        const resolver = stack.getServiceBroker();

        const resolved = yield* resolveWithScope(resolver.resolve(ServiceA, {}));
        expect(resolved).toEqual({ value: 'a' });
      }),
    );

    it.effect(
      'fails with ServiceNotAvailableError for unknown service',
      Effect.fn(function* ({ expect }) {
        const stack = new LayerStack.LayerStack({ layers: [] });
        const resolver = stack.getServiceBroker();

        const exit = yield* resolveWithScope(resolver.resolve(ServiceA, {})).pipe(Effect.exit);

        expect(Exit.isFailure(exit)).toBe(true);
        if (Exit.isFailure(exit)) {
          const failure = Exit.match(exit, {
            onFailure: (cause) => cause,
            onSuccess: () => null,
          });
          expect(String(failure)).toContain('ServiceNotAvailable');
        }
      }),
    );

    it.effect(
      'resolves layers with cross-dependencies within the same affinity',
      Effect.fn(function* ({ expect }) {
        // ServiceB depends on ServiceA (both application-affinity).
        const layerA = Service.provide(ServiceA, {
          lifecycle: 'application',
          make: () => Layer.succeed(ServiceA, { value: 'a' }),
        });
        const layerB = Service.provide(ServiceB, {
          lifecycle: 'application',
          requires: [ServiceA],
          make: () =>
            Layer.effect(
              ServiceB,
              Effect.gen(function* () {
                const a = yield* ServiceA;
                return { value: `b(${a.value})` };
              }),
            ),
        });

        // Intentionally register layerB before layerA: the topological sort should reorder them.
        const stack = new LayerStack.LayerStack({ layers: [layerB, layerA] });
        const resolver = stack.getServiceBroker();

        const resolved = yield* resolveWithScope(resolver.resolve(ServiceB, {}));
        expect(resolved).toEqual({ value: 'b(a)' });
      }),
    );

    it.effect(
      'caches application slice across resolutions (layer runs once)',
      Effect.fn(function* ({ expect }) {
        let constructions = 0;
        const layer = Service.provide(ServiceA, {
          lifecycle: 'application',
          make: () =>
            Layer.effect(
              ServiceA,
              Effect.sync(() => {
                constructions++;
                return { value: `a#${constructions}` };
              }),
            ),
        });

        const stack = new LayerStack.LayerStack({ layers: [layer] });
        const resolver = stack.getServiceBroker();

        const first = yield* resolveWithScope(resolver.resolve(ServiceA, {}));
        const second = yield* resolveWithScope(resolver.resolve(ServiceA, {}));

        expect(constructions).toBe(1);
        expect(first).toEqual(second);
      }),
    );
  });

  describe('space-affinity resolution', () => {
    it.effect(
      'resolves a space-affinity service when space context is provided',
      Effect.fn(function* ({ expect }) {
        const layer = Service.provide(ServiceA, {
          lifecycle: 'space',
          make: (ctx) => Layer.succeed(ServiceA, { value: `space:${ctx.space}` }),
        });

        const stack = new LayerStack.LayerStack({ layers: [layer] });
        const resolver = stack.getServiceBroker();

        const space = SpaceId.random();
        const resolved = yield* resolveWithScope(resolver.resolve(ServiceA, { space }));
        expect(resolved).toEqual({ value: `space:${space}` });
      }),
    );

    it.effect(
      'creates separate slices per space',
      Effect.fn(function* ({ expect }) {
        let constructions = 0;
        const layer = Service.provide(ServiceA, {
          lifecycle: 'space',
          make: (ctx) =>
            Layer.effect(
              ServiceA,
              Effect.sync(() => {
                constructions++;
                return { value: `space:${ctx.space}` };
              }),
            ),
        });

        const stack = new LayerStack.LayerStack({ layers: [layer] });
        const resolver = stack.getServiceBroker();

        const spaceA = SpaceId.random();
        const spaceB = SpaceId.random();
        const resolvedA = yield* resolveWithScope(resolver.resolve(ServiceA, { space: spaceA }));
        const resolvedB = yield* resolveWithScope(resolver.resolve(ServiceA, { space: spaceB }));

        expect(constructions).toBe(2);
        expect(resolvedA).toEqual({ value: `space:${spaceA}` });
        expect(resolvedB).toEqual({ value: `space:${spaceB}` });
      }),
    );

    it.effect(
      'resolves a space-affinity service that depends on an application-affinity service',
      Effect.fn(function* ({ expect }) {
        const appLayer = Service.provide(ServiceA, {
          lifecycle: 'application',
          make: () => Layer.succeed(ServiceA, { value: 'shared' }),
        });
        const spaceLayer = Service.provide(ServiceB, {
          lifecycle: 'space',
          requires: [ServiceA],
          make: (ctx) =>
            Layer.effect(
              ServiceB,
              Effect.gen(function* () {
                const a = yield* ServiceA;
                return { value: `${a.value}:${ctx.space}` };
              }),
            ),
        });

        const stack = new LayerStack.LayerStack({ layers: [appLayer, spaceLayer] });
        const resolver = stack.getServiceBroker();

        const space = SpaceId.random();
        const resolved = yield* resolveWithScope(resolver.resolve(ServiceB, { space }));
        expect(resolved).toEqual({ value: `shared:${space}` });
      }),
    );

    it.effect(
      'resolves an application service while a space layer is still building',
      Effect.fn(function* ({ expect }) {
        const building = yield* Deferred.make<void>();
        const appLayer = Service.provide(ServiceA, {
          lifecycle: 'application',
          make: () => Layer.succeed(ServiceA, { value: 'app' }),
        });
        const spaceLayer = Service.provide(ServiceB, {
          lifecycle: 'space',
          make: () => Layer.effect(ServiceB, Deferred.succeed(building, undefined).pipe(Effect.andThen(Effect.never))),
        });

        const stack = new LayerStack.LayerStack({ layers: [appLayer, spaceLayer] });
        const resolver = stack.getServiceBroker();

        const space = SpaceId.random();
        const spaceResolution = yield* Effect.forkChild(resolveWithScope(resolver.resolve(ServiceB, { space })));
        yield* Deferred.await(building);

        expect(yield* resolveWithScope(resolver.resolve(ServiceA, {}))).toEqual({ value: 'app' });
        expect(yield* resolveWithScope(resolver.resolve(ServiceA, { space }))).toEqual({ value: 'app' });
        yield* Fiber.interrupt(spaceResolution);
      }),
    );

    it.effect(
      'resolves a built space service while another layer in its slice is still building',
      Effect.fn(function* ({ expect }) {
        const building = yield* Deferred.make<void>();
        const builtLayer = Service.provide(ServiceA, {
          lifecycle: 'space',
          make: () => Layer.succeed(ServiceA, { value: 'built' }),
        });
        const slowLayer = Service.provide(ServiceB, {
          lifecycle: 'space',
          make: () => Layer.effect(ServiceB, Deferred.succeed(building, undefined).pipe(Effect.andThen(Effect.never))),
        });

        const stack = new LayerStack.LayerStack({ layers: [builtLayer, slowLayer] });
        const resolver = stack.getServiceBroker();

        const space = SpaceId.random();
        expect(yield* resolveWithScope(resolver.resolve(ServiceA, { space }))).toEqual({ value: 'built' });
        const slowResolution = yield* Effect.forkChild(resolveWithScope(resolver.resolve(ServiceB, { space })));
        yield* Deferred.await(building);

        expect(yield* resolveWithScope(resolver.resolve(ServiceA, { space }))).toEqual({ value: 'built' });
        yield* Fiber.interrupt(slowResolution);
      }),
    );

    it.effect(
      'builds a slice once when two resolutions for it run concurrently',
      Effect.fn(function* ({ expect }) {
        const building = yield* Deferred.make<void>();
        const release = yield* Deferred.make<void>();
        let constructions = 0;
        const spaceLayer = Service.provide(ServiceB, {
          lifecycle: 'space',
          make: () =>
            Layer.effect(
              ServiceB,
              Effect.gen(function* () {
                constructions++;
                yield* Deferred.succeed(building, undefined);
                yield* Deferred.await(release);
                return { value: 'b' };
              }),
            ),
        });

        const stack = new LayerStack.LayerStack({ layers: [spaceLayer] });
        const resolver = stack.getServiceBroker();

        const space = SpaceId.random();
        const first = yield* Effect.forkChild(resolveWithScope(resolver.resolve(ServiceB, { space })));
        yield* Deferred.await(building);
        const second = yield* Effect.forkChild(resolveWithScope(resolver.resolve(ServiceB, { space })));
        yield* Effect.yieldNow;
        yield* Deferred.succeed(release, undefined);

        expect(yield* Fiber.join(first)).toEqual({ value: 'b' });
        expect(yield* Fiber.join(second)).toEqual({ value: 'b' });
        expect(constructions).toBe(1);
      }),
    );

    it.effect(
      'initializes a slice on the next resolution after its first initialization failed',
      Effect.fn(function* ({ expect }) {
        let attempts = 0;
        const appLayer = Service.provide(ServiceA, {
          lifecycle: 'application',
          make: () =>
            Layer.effect(
              ServiceA,
              Effect.suspend(() =>
                attempts++ === 0
                  ? Effect.die(
                      new ServiceBroker.ServiceNotAvailableError('test/ServiceA', { message: 'first build fails' }),
                    )
                  : Effect.succeed({ value: 'a' }),
              ),
            ),
        });
        const spaceLayer = Service.provide(ServiceB, {
          lifecycle: 'space',
          requires: [ServiceA],
          make: () =>
            Layer.effect(
              ServiceB,
              Effect.gen(function* () {
                const a = yield* ServiceA;
                return { value: `space:${a.value}` };
              }),
            ),
        });

        const stack = new LayerStack.LayerStack({ layers: [appLayer, spaceLayer] });
        const resolver = stack.getServiceBroker();
        const space = SpaceId.random();

        const failed = yield* resolveWithScope(resolver.resolve(ServiceB, { space })).pipe(Effect.exit);
        expect(Exit.isFailure(failed)).toBe(true);
        expect(yield* resolveWithScope(resolver.resolve(ServiceB, { space }))).toEqual({ value: 'space:a' });
      }),
    );
  });

  describe('process-affinity resolution', () => {
    it.effect(
      'resolves a process-affinity service that depends on a space-affinity service',
      Effect.fn(function* ({ expect }) {
        const spaceLayer = Service.provide(ServiceA, {
          lifecycle: 'space',
          make: (ctx) => Layer.succeed(ServiceA, { value: `space:${ctx.space}` }),
        });
        const processLayer = Service.provide(ServiceB, {
          lifecycle: 'process',
          requires: [ServiceA],
          make: (ctx) =>
            Layer.effect(
              ServiceB,
              Effect.gen(function* () {
                const a = yield* ServiceA;
                return { value: `process(${a.value}):${ctx.process}` };
              }),
            ),
        });

        const stack = new LayerStack.LayerStack({ layers: [spaceLayer, processLayer] });
        const resolver = stack.getServiceBroker();

        const space = SpaceId.random();
        const process = 'pid-1' as any;
        const resolved = yield* resolveWithScope(resolver.resolve(ServiceB, { space, process }));
        expect(resolved).toEqual({ value: `process(space:${space}):pid-1` });
      }),
    );

    it.effect(
      'process slice initialises even when an unrelated process-affinity spec has unsatisfied requirements',
      Effect.fn(function* ({ expect }) {
        // Self-sufficient spec — provides ServiceA without requiring anything
        // from a lower-affinity slice. This stands in for an op like
        // `update-complementary` that needs nothing space-scoped.
        const selfSufficient = Service.provide(ServiceA, {
          lifecycle: 'process',
          make: () => Layer.succeed(ServiceA, { value: 'self-sufficient' }),
        });

        // Spec that requires a space-affinity service (ServiceC). When the
        // resolver is invoked for a process context with no `space`, the
        // space slice can't materialise ServiceC. Previously this would fail
        // the entire process slice init — including the unrelated
        // `selfSufficient` spec. Now the LayerStack must drop just this spec
        // so the slice still serves other tags.
        const spaceDependent = Service.provide(ServiceB, {
          lifecycle: 'process',
          requires: [ServiceC],
          make: () =>
            Layer.effect(
              ServiceB,
              Effect.gen(function* () {
                const c = yield* ServiceC;
                return { value: `space-dependent:${c.value}` };
              }),
            ),
        });

        const spaceService = Service.provide(ServiceC, {
          lifecycle: 'space',
          make: (ctx) => Layer.succeed(ServiceC, { value: `space:${ctx.space}` }),
        });

        const stack = new LayerStack.LayerStack({ layers: [selfSufficient, spaceDependent, spaceService] });
        const resolver = stack.getServiceBroker();

        // No space context — `spaceDependent`'s requirement cannot be met.
        // `selfSufficient` must still resolve successfully.
        const resolvedA = yield* resolveWithScope(resolver.resolve(ServiceA, { process: 'p1' as any }));
        expect(resolvedA).toEqual({ value: 'self-sufficient' });

        // Asking for the actually-unavailable tag fails with a precise
        // `ServiceNotAvailable` for THAT tag, not for the missing dependency.
        const exit = yield* resolveWithScope(resolver.resolve(ServiceB, { process: 'p1' as any })).pipe(Effect.exit);
        expect(Exit.isFailure(exit)).toBe(true);
        const failureText = String(
          Exit.match(exit, {
            onFailure: (cause) => cause,
            onSuccess: () => '',
          }),
        );
        expect(failureText).toContain('ServiceNotAvailable');
        expect(failureText).toContain('test/ServiceB');
        expect(failureText).toContain('provider spec pruned due to missing deps');
        expect(failureText).toContain('test/ServiceC');
        expect(failureText).toContain('space=<missing>');

        // With a space context the same `spaceDependent` spec can resolve.
        // Different process id → separate process slice that gets to use the
        // satisfied space slice this time around.
        const space = SpaceId.random();
        const resolvedB = yield* resolveWithScope(resolver.resolve(ServiceB, { space, process: 'p2' as any }));
        expect(resolvedB).toEqual({ value: `space-dependent:space:${space}` });
      }),
    );

    it.effect(
      'does not materialise conversation-scoped specs when resolving unrelated services',
      Effect.fn(function* ({ expect }) {
        let conversationSpecConstructions = 0;

        // Mirrors `sync-triggers`: process op that only needs a space-affinity service.
        const opLayer = Service.provide(ServiceA, {
          lifecycle: 'process',
          requires: [ServiceC],
          make: () =>
            Layer.effect(
              ServiceA,
              Effect.gen(function* () {
                const spaceService = yield* ServiceC;
                return { value: `op:${spaceService.value}` };
              }),
            ),
        });

        // Mirrors `AiContextSpec`: same space deps, but only valid with `conversation`.
        const conversationScoped = Service.provide(ServiceB, {
          lifecycle: 'process',
          requires: [ServiceC],
          make: (context) =>
            Layer.effect(
              ServiceB,
              Effect.gen(function* () {
                conversationSpecConstructions++;
                if (!context.conversation) {
                  return yield* Effect.die(
                    new ServiceBroker.ServiceNotAvailableError('test/ServiceB', {
                      message: 'conversation-scoped spec materialised without conversation',
                    }),
                  );
                }
                const spaceService = yield* ServiceC;
                return { value: `conversation:${spaceService.value}:${context.conversation}` };
              }),
            ),
        });

        const spaceService = Service.provide(ServiceC, {
          lifecycle: 'space',
          make: (ctx) => Layer.succeed(ServiceC, { value: `space:${ctx.space}` }),
        });

        const stack = new LayerStack.LayerStack({ layers: [opLayer, conversationScoped, spaceService] });
        const resolver = stack.getServiceBroker();
        const space = SpaceId.random();
        const process = 'sync-triggers' as any;

        // Op only declares `Database.Service` — resolved from the space slice.
        const resolvedSpace = yield* resolveWithScope(resolver.resolve(ServiceC, { space, process }));
        expect(resolvedSpace).toEqual({ value: `space:${space}` });
        expect(conversationSpecConstructions).toBe(0);

        // Another unrelated process tag with satisfied space deps must not touch conversation spec.
        const resolvedOp = yield* resolveWithScope(resolver.resolve(ServiceA, { space, process }));
        expect(resolvedOp).toEqual({ value: `op:space:${space}` });
        expect(conversationSpecConstructions).toBe(0);

        // Only when the conversation-scoped tag is actually requested does its factory run.
        const exit = yield* resolveWithScope(resolver.resolve(ServiceB, { space, process })).pipe(Effect.exit);
        expect(Exit.isFailure(exit)).toBe(true);
        expect(conversationSpecConstructions).toBe(1);
        const failureText = String(
          Exit.match(exit, {
            onFailure: (cause) => cause,
            onSuccess: () => '',
          }),
        );
        expect(failureText).toContain('ServiceNotAvailable');
        expect(failureText).toContain('test/ServiceB');

        // With conversation present the same tag resolves successfully.
        const conversation = 'echo://BBBBBBBBBBBBBBBBBBBBBBBBBB/01JTESTFEED0000000000000000' as any;
        const resolvedConversation = yield* resolveWithScope(
          resolver.resolve(ServiceB, { space, conversation, process: 'agent' as any }),
        );
        expect(resolvedConversation).toEqual({
          value: `conversation:space:${space}:${conversation}`,
        });
      }),
    );

    it.effect(
      'materialising a second tag in the same slice does not re-run prior factories',
      Effect.fn(function* ({ expect }) {
        let serviceAConstructions = 0;
        let serviceBConstructions = 0;
        let serviceCConstructions = 0;

        const layerA = Service.provide(ServiceA, {
          lifecycle: 'process',
          make: () =>
            Layer.effect(
              ServiceA,
              Effect.sync(() => {
                serviceAConstructions++;
                return { value: 'a' };
              }),
            ),
        });
        const layerB = Service.provide(ServiceB, {
          lifecycle: 'process',
          make: () =>
            Layer.effect(
              ServiceB,
              Effect.sync(() => {
                serviceBConstructions++;
                return { value: 'b' };
              }),
            ),
        });
        const layerC = Service.provide(ServiceC, {
          lifecycle: 'process',
          make: () =>
            Layer.effect(
              ServiceC,
              Effect.sync(() => {
                serviceCConstructions++;
                return { value: 'c' };
              }),
            ),
        });

        const stack = new LayerStack.LayerStack({ layers: [layerA, layerB, layerC] });
        const resolver = stack.getServiceBroker();
        const process = 'p-multi' as any;

        yield* resolveWithScope(resolver.resolve(ServiceA, { process }));
        yield* resolveWithScope(resolver.resolve(ServiceB, { process }));
        yield* resolveWithScope(resolver.resolve(ServiceC, { process }));

        expect(serviceAConstructions).toBe(1);
        expect(serviceBConstructions).toBe(1);
        expect(serviceCConstructions).toBe(1);
      }),
    );

    it.effect(
      'reuses application and space slices across resolutions for different processes',
      Effect.fn(function* ({ expect }) {
        let appConstructions = 0;
        let spaceConstructions = 0;
        let processConstructions = 0;

        const appLayer = Service.provide(ServiceA, {
          lifecycle: 'application',
          make: () =>
            Layer.effect(
              ServiceA,
              Effect.sync(() => {
                appConstructions++;
                return { value: 'a' };
              }),
            ),
        });
        const spaceLayer = Service.provide(ServiceB, {
          lifecycle: 'space',
          make: (ctx) =>
            Layer.effect(
              ServiceB,
              Effect.sync(() => {
                spaceConstructions++;
                return { value: `space:${ctx.space}` };
              }),
            ),
        });
        const processLayer = Service.provide(ServiceC, {
          lifecycle: 'process',
          make: (ctx) =>
            Layer.effect(
              ServiceC,
              Effect.sync(() => {
                processConstructions++;
                return { value: `process:${ctx.process}` };
              }),
            ),
        });

        const stack = new LayerStack.LayerStack({ layers: [appLayer, spaceLayer, processLayer] });
        const resolver = stack.getServiceBroker();

        const space = SpaceId.random();
        // Materialise each affinity once, then resolve again from a second process context.
        yield* resolveWithScope(resolver.resolve(ServiceA, {}));
        yield* resolveWithScope(resolver.resolve(ServiceA, {}));
        yield* resolveWithScope(resolver.resolve(ServiceB, { space }));
        yield* resolveWithScope(resolver.resolve(ServiceB, { space }));
        yield* resolveWithScope(resolver.resolve(ServiceC, { space, process: 'p1' as any }));
        yield* resolveWithScope(resolver.resolve(ServiceC, { space, process: 'p2' as any }));

        // Lazy materialisation: factories run once per slice, not at slice init.
        expect(appConstructions).toBe(1);
        expect(spaceConstructions).toBe(1);
        // Process slices should be instantiated per process.
        expect(processConstructions).toBe(2);
      }),
    );
  });

  describe('layer sorting and validation', () => {
    it('throws on a dependency cycle within a single affinity', ({ expect }) => {
      // ServiceA requires ServiceB and vice versa — cycle at sort time.
      const layerA = Service.provide(ServiceA, {
        lifecycle: 'application',
        requires: [ServiceB],
        make: () =>
          Layer.effect(
            ServiceA,
            Effect.gen(function* () {
              const b = yield* ServiceB;
              return { value: `a(${b.value})` };
            }),
          ),
      });
      const layerB = Service.provide(ServiceB, {
        lifecycle: 'application',
        requires: [ServiceA],
        make: () =>
          Layer.effect(
            ServiceB,
            Effect.gen(function* () {
              const a = yield* ServiceA;
              return { value: `b(${a.value})` };
            }),
          ),
      });

      const stack = new LayerStack.LayerStack({ layers: [layerA, layerB] });
      const resolver = stack.getServiceBroker();

      // Cycle is detected eagerly inside the Slice constructor (which runs during resolution).
      return EffectEx.runAndForwardErrors(resolveWithScope(resolver.resolve(ServiceA, {})).pipe(Effect.exit)).then(
        (exit) => {
          expect(Exit.isFailure(exit)).toBe(true);
        },
      );
    });

    it.effect(
      'resolves layers declared in arbitrary order via topological sort',
      Effect.fn(function* ({ expect }) {
        // Dependency chain: A -> B -> C -> D (D depends on C, C on B, B on A).
        const layerA = Service.provide(ServiceA, {
          lifecycle: 'application',
          make: () => Layer.succeed(ServiceA, { value: 'a' }),
        });
        const layerB = Service.provide(ServiceB, {
          lifecycle: 'application',
          requires: [ServiceA],
          make: () =>
            Layer.effect(
              ServiceB,
              Effect.gen(function* () {
                const a = yield* ServiceA;
                return { value: `b(${a.value})` };
              }),
            ),
        });
        const layerC = Service.provide(ServiceC, {
          lifecycle: 'application',
          requires: [ServiceB],
          make: () =>
            Layer.effect(
              ServiceC,
              Effect.gen(function* () {
                const b = yield* ServiceB;
                return { value: `c(${b.value})` };
              }),
            ),
        });
        const layerD = Service.provide(ServiceD, {
          lifecycle: 'application',
          requires: [ServiceC],
          make: () =>
            Layer.effect(
              ServiceD,
              Effect.gen(function* () {
                const c = yield* ServiceC;
                return { value: `d(${c.value})` };
              }),
            ),
        });

        // Shuffle the order: D, B, A, C.
        const stack = new LayerStack.LayerStack({ layers: [layerD, layerB, layerA, layerC] });
        const resolver = stack.getServiceBroker();

        const resolved = yield* resolveWithScope(resolver.resolve(ServiceD, {}));
        expect(resolved).toEqual({ value: 'd(c(b(a)))' });
      }),
    );
  });

  describe('context validation', () => {
    it.effect(
      'fails when a space-affinity service is requested without a space context',
      Effect.fn(function* ({ expect }) {
        const layer = Service.provide(ServiceA, {
          lifecycle: 'space',
          make: (ctx) => Layer.succeed(ServiceA, { value: `space:${ctx.space}` }),
        });

        const stack = new LayerStack.LayerStack({ layers: [layer] });
        const resolver = stack.getServiceBroker();

        // No `space` in the context — the resolver should not find the service.
        const exit = yield* resolveWithScope(resolver.resolve(ServiceA, {})).pipe(Effect.exit);
        expect(Exit.isFailure(exit)).toBe(true);
      }),
    );
  });

  it.effect(
    'returns failure for a tag that is not provided by any layer',
    Effect.fn(function* ({ expect }) {
      const layer = Service.provide(ServiceA, {
        lifecycle: 'application',
        make: () => Layer.succeed(ServiceA, { value: 'a' }),
      });

      const stack = new LayerStack.LayerStack({ layers: [layer] });
      const resolver = stack.getServiceBroker();

      // ServiceB is not provided by any registered layer.
      const exit = yield* resolveWithScope(resolver.resolve(ServiceB, {})).pipe(Effect.exit);
      expect(Exit.isFailure(exit)).toBe(true);
    }),
  );
  describe('addLayers', () => {
    /** A spec whose factory counts how often it is built and how often its scope is torn down. */
    const countedSpec = <Id>(
      tag: Context.Key<Id, { readonly value: string }>,
      opts: { affinity?: Service.Lifecycle; requires?: Context.Key<any, any>[]; value?: string } = {},
    ) => {
      const counts = { builds: 0, releases: 0 };
      const spec = Service.provide(tag, {
        lifecycle: opts.affinity ?? 'application',
        requires: opts.requires ?? [],
        make: () =>
          Layer.effect(
            tag,
            Effect.acquireRelease(
              Effect.sync(() => {
                counts.builds++;
                return { value: opts.value ?? tag.key };
              }),
              () =>
                Effect.sync(() => {
                  counts.releases++;
                }),
            ),
          ),
      });
      return { spec, counts };
    };

    it.effect(
      'resolves a spec added before the stack was used',
      Effect.fn(function* ({ expect }) {
        const stack = new LayerStack.LayerStack({ layers: [] });
        stack.addLayers([countedSpec(ServiceA, { value: 'a' }).spec]);

        expect(yield* resolveWithScope(stack.getServiceBroker().resolve(ServiceA, {}))).toEqual({ value: 'a' });
      }),
    );

    it.effect(
      'extends a built application slice without rebuilding or releasing its services',
      Effect.fn(function* ({ expect }) {
        const early = countedSpec(ServiceA, { value: 'a' });
        const late = countedSpec(ServiceB, { value: 'b' });
        const stack = new LayerStack.LayerStack({ layers: [early.spec] });
        const resolver = stack.getServiceBroker();

        const before = yield* resolveWithScope(resolver.resolve(ServiceA, {}));
        expect(Exit.isFailure(yield* resolveWithScope(resolver.resolve(ServiceB, {})).pipe(Effect.exit))).toBe(true);

        stack.addLayers([late.spec]);

        expect(yield* resolveWithScope(resolver.resolve(ServiceB, {}))).toEqual({ value: 'b' });
        expect(yield* resolveWithScope(resolver.resolve(ServiceA, {}))).toBe(before);
        expect(early.counts).toEqual({ builds: 1, releases: 0 });
        expect(late.counts).toEqual({ builds: 1, releases: 0 });

        yield* stack.destroy();
        expect(early.counts.releases).toBe(1);
        expect(late.counts.releases).toBe(1);
      }),
    );

    it.effect(
      'gives a late spec the services the slice already built',
      Effect.fn(function* ({ expect }) {
        const early = countedSpec(ServiceA, { value: 'a' });
        const stack = new LayerStack.LayerStack({ layers: [early.spec] });
        const resolver = stack.getServiceBroker();
        yield* resolveWithScope(resolver.resolve(ServiceA, {}));

        stack.addLayers([
          Service.provide(ServiceB, {
            lifecycle: 'application',
            requires: [ServiceA],
            make: () =>
              Layer.effect(
                ServiceB,
                Effect.map(ServiceA, (service) => ({ value: `b:${service.value}` })),
              ),
          }),
        ]);

        expect(yield* resolveWithScope(resolver.resolve(ServiceB, {}))).toEqual({ value: 'b:a' });
        expect(early.counts.builds).toBe(1);
      }),
    );

    it.effect(
      're-admits a spec pruned for a dependency that a late spec provides',
      Effect.fn(function* ({ expect }) {
        const dependent = Service.provide(ServiceB, {
          lifecycle: 'application',
          requires: [ServiceA],
          make: () =>
            Layer.effect(
              ServiceB,
              Effect.map(ServiceA, (service) => ({ value: `b:${service.value}` })),
            ),
        });
        const stack = new LayerStack.LayerStack({ layers: [dependent, countedSpec(ServiceC).spec] });
        const resolver = stack.getServiceBroker();

        // Builds the slice, pruning `dependent` because nothing provides ServiceA yet.
        yield* resolveWithScope(resolver.resolve(ServiceC, {}));
        expect(Exit.isFailure(yield* resolveWithScope(resolver.resolve(ServiceB, {})).pipe(Effect.exit))).toBe(true);

        stack.addLayers([countedSpec(ServiceA, { value: 'late' }).spec]);

        expect(yield* resolveWithScope(resolver.resolve(ServiceB, {}))).toEqual({ value: 'b:late' });
      }),
    );

    it.effect(
      'extends a built space slice with a spec that needs a new application service',
      Effect.fn(function* ({ expect }) {
        const space = SpaceId.random();
        const spaceSpec = countedSpec(ServiceA, { affinity: 'space', value: 'a' });
        const stack = new LayerStack.LayerStack({ layers: [spaceSpec.spec] });
        const resolver = stack.getServiceBroker();
        const before = yield* resolveWithScope(resolver.resolve(ServiceA, { space }));

        // The space slice never required ServiceB, so extending it must resolve it from below.
        stack.addLayers([
          countedSpec(ServiceB, { value: 'app' }).spec,
          Service.provide(ServiceC, {
            lifecycle: 'space',
            requires: [ServiceB],
            make: (context) =>
              Layer.effect(
                ServiceC,
                Effect.map(ServiceB, (service) => ({ value: `c:${service.value}:${context.space}` })),
              ),
          }),
        ]);

        expect(yield* resolveWithScope(resolver.resolve(ServiceC, { space }))).toEqual({
          value: `c:app:${space}`,
        });
        expect(yield* resolveWithScope(resolver.resolve(ServiceA, { space }))).toBe(before);
        expect(spaceSpec.counts).toEqual({ builds: 1, releases: 0 });
      }),
    );

    it.effect(
      'reaches space slices created after the spec was added',
      Effect.fn(function* ({ expect }) {
        const stack = new LayerStack.LayerStack({ layers: [] });
        const resolver = stack.getServiceBroker();
        const first = SpaceId.random();
        yield* resolveWithScope(resolver.resolve(ServiceA, { space: first })).pipe(Effect.exit);

        stack.addLayers([
          Service.provide(ServiceA, {
            lifecycle: 'space',
            make: (context) => Layer.succeed(ServiceA, { value: `a:${context.space}` }),
          }),
        ]);

        const second = SpaceId.random();
        expect(yield* resolveWithScope(resolver.resolve(ServiceA, { space: first }))).toEqual({ value: `a:${first}` });
        expect(yield* resolveWithScope(resolver.resolve(ServiceA, { space: second }))).toEqual({
          value: `a:${second}`,
        });
      }),
    );

    it.effect(
      'adds a process-affinity spec for processes resolved afterwards',
      Effect.fn(function* ({ expect }) {
        const space = SpaceId.random();
        const stack = new LayerStack.LayerStack({ layers: [countedSpec(ServiceA, { value: 'app' }).spec] });
        const resolver = stack.getServiceBroker();
        yield* resolveWithScope(resolver.resolve(ServiceA, { space, process: Process.ID.make('p1') }));

        stack.addLayers([
          Service.provide(ServiceB, {
            lifecycle: 'process',
            requires: [ServiceA],
            make: (context) =>
              Layer.effect(
                ServiceB,
                Effect.map(ServiceA, (service) => ({ value: `${service.value}:${context.process}` })),
              ),
          }),
        ]);

        expect(yield* resolveWithScope(resolver.resolve(ServiceB, { space, process: Process.ID.make('p2') }))).toEqual({
          value: 'app:p2',
        });
      }),
    );

    it.effect(
      'extends a process slice that is still held open',
      Effect.fn(function* ({ expect }) {
        const space = SpaceId.random();
        const process = Process.ID.make('held');
        const early = countedSpec(ServiceA, { affinity: 'process', value: 'a' });
        const stack = new LayerStack.LayerStack({ layers: [early.spec] });
        const resolver = stack.getServiceBroker();

        // One scope across both resolutions, as a running process holds its slice.
        yield* Effect.scoped(
          Effect.gen(function* () {
            const before = yield* resolver.resolve(ServiceA, { space, process });
            stack.addLayers([countedSpec(ServiceB, { affinity: 'process', value: 'b' }).spec]);
            expect(yield* resolver.resolve(ServiceB, { space, process })).toEqual({ value: 'b' });
            expect(yield* resolver.resolve(ServiceA, { space, process })).toBe(before);
          }),
        );
        expect(early.counts).toEqual({ builds: 1, releases: 1 });
      }),
    );

    it.effect(
      'ignores a spec that is already in the stack',
      Effect.fn(function* ({ expect }) {
        const existing = countedSpec(ServiceA);
        const stack = new LayerStack.LayerStack({ layers: [existing.spec] });
        const resolver = stack.getServiceBroker();
        yield* resolveWithScope(resolver.resolve(ServiceA, {}));

        stack.addLayers([existing.spec, existing.spec]);
        yield* resolveWithScope(resolver.resolve(ServiceA, {}));

        expect(existing.counts.builds).toBe(1);
      }),
    );

    it.effect(
      'keeps the instance already built when a late spec provides the same tag',
      Effect.fn(function* ({ expect }) {
        const stack = new LayerStack.LayerStack({ layers: [countedSpec(ServiceA, { value: 'first' }).spec] });
        const resolver = stack.getServiceBroker();
        yield* resolveWithScope(resolver.resolve(ServiceA, {}));

        const duplicate = countedSpec(ServiceA, { value: 'second' });
        stack.addLayers([duplicate.spec]);

        expect(yield* resolveWithScope(resolver.resolve(ServiceA, {}))).toEqual({ value: 'first' });
        expect(duplicate.counts.builds).toBe(0);
      }),
    );

    it.effect(
      'rejects specs that close a cycle and leaves the stack unchanged',
      Effect.fn(function* ({ expect }) {
        const stack = new LayerStack.LayerStack({
          layers: [
            Service.provide(ServiceA, {
              lifecycle: 'application',
              requires: [ServiceB],
              make: () => Layer.succeed(ServiceA, { value: 'a' }),
            }),
            countedSpec(ServiceC).spec,
          ],
        });
        const resolver = stack.getServiceBroker();
        yield* resolveWithScope(resolver.resolve(ServiceC, {}));

        const cyclic = Service.provide(ServiceB, {
          lifecycle: 'application',
          requires: [ServiceA],
          make: () => Layer.succeed(ServiceB, { value: 'b' }),
        });
        const innocent = countedSpec(ServiceD).spec;
        expect(() => stack.addLayers([innocent, cyclic])).toThrow(LayerDependencyCycleError);

        // Neither spec was committed: the built slice and slices built later still work.
        expect(yield* resolveWithScope(resolver.resolve(ServiceC, {}))).toEqual({ value: ServiceC.key });
        expect(Exit.isFailure(yield* resolveWithScope(resolver.resolve(ServiceD, {})).pipe(Effect.exit))).toBe(true);
        stack.addLayers([innocent]);
        expect(yield* resolveWithScope(resolver.resolve(ServiceD, {}))).toEqual({ value: ServiceD.key });
      }),
    );

    it.effect(
      'does not lose a spec added while the slice is resolving its requirements',
      Effect.fn(function* ({ expect }) {
        const space = SpaceId.random();
        const started = yield* Deferred.make<void>();
        const release = yield* Deferred.make<void>();
        const blocking = Service.provide(ServiceA, {
          lifecycle: 'application',
          make: () =>
            Layer.effect(
              ServiceA,
              Deferred.succeed(started, undefined).pipe(
                Effect.andThen(Deferred.await(release)),
                Effect.as({ value: 'a' }),
              ),
            ),
        });
        const stack = new LayerStack.LayerStack({
          layers: [
            blocking,
            Service.provide(ServiceB, {
              lifecycle: 'space',
              requires: [ServiceA],
              make: () => Layer.succeed(ServiceB, { value: 'b' }),
            }),
          ],
        });
        const resolver = stack.getServiceBroker();

        // The space slice reads its requirements, then waits on ServiceA being built.
        const fiber = yield* Effect.forkChild(resolveWithScope(resolver.resolve(ServiceB, { space })));
        yield* Deferred.await(started);

        // Lands after the slice read its requirements but before it applied them.
        stack.addLayers([
          countedSpec(ServiceC, { value: 'c' }).spec,
          Service.provide(ServiceD, {
            lifecycle: 'space',
            requires: [ServiceC],
            make: () =>
              Layer.effect(
                ServiceD,
                Effect.map(ServiceC, (service) => ({ value: `d:${service.value}` })),
              ),
          }),
        ]);
        yield* Deferred.succeed(release, undefined);

        expect(yield* Fiber.join(fiber)).toEqual({ value: 'b' });
        expect(yield* resolveWithScope(resolver.resolve(ServiceD, { space }))).toEqual({ value: 'd:c' });
      }),
    );

    it('does not mutate the array the stack was constructed with', ({ expect }) => {
      const layers = [countedSpec(ServiceA).spec];
      const stack = new LayerStack.LayerStack({ layers });
      stack.addLayers([countedSpec(ServiceB).spec]);
      expect(layers).toHaveLength(1);
    });
  });
});

describe('LayerStack upstream', () => {
  it.effect('binds a requirement upstream once upstream can supply it', () =>
    Effect.gen(function* () {
      let available = false;
      const remote = ServiceBroker.fromContext(Context.make(ServiceA, { value: 'remote-a' }));
      const upstream = ServiceBroker.make((tag, context) =>
        available ? remote.resolve(tag, context) : Effect.fail(new ServiceBroker.ServiceNotAvailableError(tag.key)),
      );
      const consumer = Service.provide(ServiceB, {
        lifecycle: 'application',
        requires: [ServiceA],
        make: () =>
          Layer.effect(
            ServiceB,
            Effect.gen(function* () {
              const { value } = yield* ServiceA;
              return { value: `b over ${value}` };
            }),
          ),
      });
      const stack = new LayerStack.LayerStack({ layers: [consumer], upstream });
      const broker = stack.getServiceBroker();

      // Upstream lacks A, so B is pruned rather than built.
      const first = yield* resolveWithScope(broker.resolve(ServiceB, {}).pipe(Effect.result));
      expect(first._tag).toEqual('Failure');

      // The stack tries upstream again on the next resolution instead of keeping B pruned for good.
      available = true;
      const second = yield* resolveWithScope(broker.resolve(ServiceB, {}));
      expect(second.value).toEqual('b over remote-a');

      const [info] = yield* broker.services.get;
      expect(info.requires).toEqual([{ key: ServiceA.key, binding: 'remote' }]);
      yield* stack.destroy();
    }),
  );

  it.effect('keeps upstream resources until the stack is destroyed', () =>
    Effect.gen(function* () {
      let released = false;
      const remote = ServiceBroker.fromContext(Context.make(ServiceA, { value: 'remote-a' }));
      const upstream = ServiceBroker.make((tag, context) =>
        Effect.acquireRelease(Effect.void, () =>
          Effect.sync(() => {
            released = true;
          }),
        ).pipe(Effect.andThen(remote.resolve(tag, context))),
      );
      const consumer = Service.provide(ServiceB, {
        lifecycle: 'application',
        requires: [ServiceA],
        make: () =>
          Layer.effect(
            ServiceB,
            Effect.gen(function* () {
              const { value } = yield* ServiceA;
              return { value: `b over ${value}` };
            }),
          ),
      });
      const stack = new LayerStack.LayerStack({ layers: [consumer], upstream });

      // The keep-alive slice still uses A after the resolving call's scope has closed.
      const service = yield* resolveWithScope(stack.getServiceBroker().resolve(ServiceB, {}));
      expect(service.value).toEqual('b over remote-a');
      expect(released).toBe(false);

      yield* stack.destroy();
      expect(released).toBe(true);
    }),
  );
  it.effect('releases what a failed upstream resolution acquired', () =>
    Effect.gen(function* () {
      let released = 0;
      const upstream = ServiceBroker.make((tag) =>
        Effect.acquireRelease(Effect.void, () =>
          Effect.sync(() => {
            released++;
          }),
        ).pipe(Effect.andThen(Effect.fail(new ServiceBroker.ServiceNotAvailableError(tag.key)))),
      );
      const consumer = Service.provide(ServiceB, {
        lifecycle: 'application',
        requires: [ServiceA],
        make: () => Layer.succeed(ServiceB, { value: 'b' }),
      });
      const stack = new LayerStack.LayerStack({ layers: [consumer], upstream });

      const result = yield* resolveWithScope(stack.getServiceBroker().resolve(ServiceB, {}).pipe(Effect.result));
      expect(result._tag).toEqual('Failure');
      // Released at once, not held until the stack is destroyed.
      expect(released).toBe(1);
      yield* stack.destroy();
    }),
  );

  it.effect('reuses an upstream requirement it holds while it retries another', () =>
    Effect.gen(function* () {
      const resolved: string[] = [];
      let cAvailable = false;
      const remote = ServiceBroker.fromContext(
        Context.make(ServiceA, { value: 'remote-a' }).pipe(Context.add(ServiceC, { value: 'remote-c' })),
      );
      const upstream = ServiceBroker.make((tag, context) =>
        Effect.sync(() => resolved.push(tag.key)).pipe(
          Effect.andThen(
            tag.key === ServiceC.key && !cAvailable
              ? Effect.fail(new ServiceBroker.ServiceNotAvailableError(tag.key))
              : remote.resolve(tag, context),
          ),
        ),
      );
      const consumer = Service.provide(ServiceB, {
        lifecycle: 'application',
        requires: [ServiceA, ServiceC],
        make: () =>
          Layer.effect(
            ServiceB,
            Effect.gen(function* () {
              const a = yield* ServiceA;
              const c = yield* ServiceC;
              return { value: `${a.value}+${c.value}` };
            }),
          ),
      });
      const stack = new LayerStack.LayerStack({ layers: [consumer], upstream });
      const broker = stack.getServiceBroker();

      expect((yield* resolveWithScope(broker.resolve(ServiceB, {}).pipe(Effect.result)))._tag).toEqual('Failure');
      cAvailable = true;
      expect((yield* resolveWithScope(broker.resolve(ServiceB, {}))).value).toEqual('remote-a+remote-c');
      // A was bound on the first attempt and kept; only C was asked for again.
      expect(resolved.filter((key) => key === ServiceA.key)).toHaveLength(1);
      expect(resolved.filter((key) => key === ServiceC.key)).toHaveLength(2);
      yield* stack.destroy();
    }),
  );
  it.effect('binds an upstream requirement once for concurrent first resolutions', () =>
    Effect.gen(function* () {
      const resolved: string[] = [];
      const remote = ServiceBroker.fromContext(Context.make(ServiceA, { value: 'remote-a' }));
      const upstream = ServiceBroker.make((tag, context) =>
        Effect.sync(() => resolved.push(tag.key)).pipe(
          // Yields so the other caller reaches the upstream step while this one is still resolving.
          Effect.andThen(Effect.yieldNow),
          Effect.andThen(remote.resolve(tag, context)),
        ),
      );
      const consumer = Service.provide(ServiceB, {
        lifecycle: 'application',
        requires: [ServiceA],
        make: () => Layer.succeed(ServiceB, { value: 'b' }),
      });
      const stack = new LayerStack.LayerStack({ layers: [consumer], upstream });
      const broker = stack.getServiceBroker();

      yield* Effect.all(
        [resolveWithScope(broker.resolve(ServiceB, {})), resolveWithScope(broker.resolve(ServiceB, {}))],
        {
          concurrency: 'unbounded',
        },
      );
      expect(resolved).toEqual([ServiceA.key]);
      yield* stack.destroy();
    }),
  );
  it.effect('prefers a local provider added later over an upstream binding held from an earlier attempt', () =>
    Effect.gen(function* () {
      const remote = ServiceBroker.fromContext(Context.make(ServiceA, { value: 'remote-a' }));
      const consumer = Service.provide(ServiceB, {
        lifecycle: 'application',
        requires: [ServiceA, ServiceC],
        make: () =>
          Layer.effect(
            ServiceB,
            Effect.gen(function* () {
              const a = yield* ServiceA;
              const c = yield* ServiceC;
              return { value: `${a.value}+${c.value}` };
            }),
          ),
      });
      const stack = new LayerStack.LayerStack({ layers: [consumer], upstream: remote });
      const broker = stack.getServiceBroker();

      // A binds upstream, C is missing, so B is not built.
      expect((yield* resolveWithScope(broker.resolve(ServiceB, {}).pipe(Effect.result)))._tag).toEqual('Failure');

      stack.addLayers([
        Service.provide(ServiceA, {
          lifecycle: 'application',
          make: () => Layer.succeed(ServiceA, { value: 'local-a' }),
        }),
        Service.provide(ServiceC, {
          lifecycle: 'application',
          make: () => Layer.succeed(ServiceC, { value: 'local-c' }),
        }),
      ]);
      expect((yield* resolveWithScope(broker.resolve(ServiceB, {}))).value).toEqual('local-a+local-c');
      yield* stack.destroy();
    }),
  );

  it.effect('stops listing a requirement as remote once destroy() releases it', () =>
    Effect.gen(function* () {
      const remote = ServiceBroker.fromContext(Context.make(ServiceA, { value: 'remote-a' }));
      const consumer = Service.provide(ServiceB, {
        lifecycle: 'application',
        requires: [ServiceA],
        make: () => Layer.succeed(ServiceB, { value: 'b' }),
      });
      const stack = new LayerStack.LayerStack({ layers: [consumer], upstream: remote });
      const broker = stack.getServiceBroker();
      yield* resolveWithScope(broker.resolve(ServiceB, {}));
      expect((yield* broker.services.get)[0].requires).toEqual([{ key: ServiceA.key, binding: 'remote' }]);
      yield* stack.destroy();
      expect((yield* broker.services.get)[0].requires).toEqual([{ key: ServiceA.key, binding: 'missing' }]);
    }),
  );
});
