//
// Copyright 2025 DXOS.org
//

import * as EffectContext from 'effect/Context';
import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as EffectScope from 'effect/Scope';
import { describe, expect, onTestFinished, test, vi } from 'vitest';

import { Event, sleep } from '@dxos/async';
import { Context, ContextDisposedError } from '@dxos/context';
import { type Entity, type Hypergraph, Scope } from '@dxos/echo';
import { type QueryAST, createIdFromSpaceKey } from '@dxos/echo-protocol';
import * as EffectEx from '@dxos/effect/EffectEx';
import { invariant } from '@dxos/invariant';
import { DXN, EntityId, PublicKey, type SpaceId, SpaceId as SpaceId$ } from '@dxos/keys';
import { makeInProcessClient } from '@dxos/protocols';
import { QueryReactivity } from '@dxos/protocols/buf/dxos/echo/query_pb';
import { QueryService } from '@dxos/protocols/rpc';

import { EchoTestBuilder } from '../testing/index.ts';
import { type ObjectUpdate } from './index-query-source-provider.ts';
import { IndexQuerySource } from './index-query-source-provider.ts';

// Mock graph - only used for queue items which are not tested here.
const mockGraph = {} as Hypergraph.Hypergraph;

/** No-op update signal for tests that don't exercise re-hydration. */
const noopUpdateEvent = new Event<ObjectUpdate>();

const makeScopedQuery = (scopes: QueryAST.Scope[]): QueryAST.Query => ({
  type: 'from',
  query: {
    type: 'select',
    filter: {
      type: 'object',
      typename: DXN.make('org.dxos.type.person', '0.1.0'),
      props: {},
    },
  },
  from: {
    _tag: 'scope',
    scopes,
  },
});

const makeQuery = (spaceId: SpaceId = SpaceId$.random()): QueryAST.Query =>
  makeScopedQuery([Scope.space({ id: spaceId })]);

describe('IndexQuerySource', () => {
  test('does not start a REACTIVE remote query until open() is called', async () => {
    const calls: QueryService.QueryRequest[] = [];

    const service = await makeQueryClient({
      'QueryService.setConfig': () => Effect.void,
      'QueryService.execQuery': (request) => {
        calls.push(request);
        return EffectEx.streamFromEmitter<QueryService.QueryResponse>((emit) => {
          queueMicrotask(() => void emit.single({ queryId: request.queryId, results: [] }));
        });
      },
      'QueryService.reindex': () => Effect.void,
    });

    const source = new IndexQuerySource({
      service,
      runtime: EffectContext.empty(),
      objectLoader: {
        loadObject: async () => undefined,
        updateEvent: noopUpdateEvent,
      },
      graph: mockGraph,
    });

    const query = makeQuery();

    // Update before open should not hit the remote service.
    source.update(query);
    expect(calls).toHaveLength(0);

    // Open alone should not start the query until the next update (GraphQueryContext calls update after open).
    source.open();
    expect(calls).toHaveLength(0);

    // The reactive query is dispatched on the host stream fiber, so it lands after a turn.
    source.update(query);
    await expect.poll(() => calls).toHaveLength(1);
    expect(calls[0].reactivity).toBe(QueryReactivity.REACTIVE);
  });

  test('update() then run() issues only a ONE_SHOT remote query when not open', async () => {
    const calls: QueryService.QueryRequest[] = [];

    const service = await makeQueryClient({
      'QueryService.setConfig': () => Effect.void,
      'QueryService.execQuery': (request) => {
        calls.push(request);
        return EffectEx.streamFromEmitter<QueryService.QueryResponse>((emit) => {
          queueMicrotask(() => void emit.single({ queryId: request.queryId, results: [] }));
        });
      },
      'QueryService.reindex': () => Effect.void,
    });

    const source = new IndexQuerySource({
      service,
      runtime: EffectContext.empty(),
      objectLoader: {
        loadObject: async () => undefined,
        updateEvent: noopUpdateEvent,
      },
      graph: mockGraph,
    });

    // Avoid any side effects caused by `changed` listeners.
    const ctx = new Context();
    source.changed.on(ctx, () => {});

    const query = makeQuery();
    source.update(query);
    const results = await source.run(Context.default(), query);

    expect(results).toEqual([]);
    expect(calls).toHaveLength(1);
    expect(calls[0].reactivity).toBe(QueryReactivity.ONE_SHOT);
  });

  test('rows for one object in several documents reaching a database before it opens load one, once it opens', async () => {
    const builder = await new EchoTestBuilder().open();
    onTestFinished(async () => {
      await builder.close();
    });
    const peer = await builder.createPeer();
    const client = await peer.createClient();
    const spaceKey = PublicKey.random();
    const spaceId = await createIdFromSpaceKey(spaceKey);
    // Registered with the graph, as a database is before it opens.
    const db = client.constructDatabase({ spaceId, spaceKey });
    const id = EntityId.random();

    const service = await makeQueryClient({
      'QueryService.setConfig': () => Effect.void,
      'QueryService.execQuery': (request) =>
        EffectEx.streamFromEmitter<QueryService.QueryResponse>((emit) => {
          // A host that was named no versions returns the object once per version document.
          queueMicrotask(
            () =>
              void emit.single({
                queryId: request.queryId,
                results: [
                  { id, spaceId, documentId: 'version-1', rank: 0 },
                  { id, spaceId, documentId: 'version-2', rank: 0 },
                ],
              }),
          );
        }),
      'QueryService.reindex': () => Effect.void,
    });

    const loaded: (string | undefined)[] = [];
    const source = new IndexQuerySource({
      service,
      runtime: EffectContext.empty(),
      objectLoader: {
        loadObject: async ({ documentId }) => {
          loaded.push(documentId);
          return undefined;
        },
        updateEvent: noopUpdateEvent,
      },
      graph: client.graph,
    });
    onTestFinished(() => source.close());

    const run = source.run(Context.default(), makeQuery(spaceId));
    const root = await peer.host.createSpaceRoot(Context.default(), spaceKey);
    await db.setSpaceRoot(root.url);
    await db.open();
    expect(await run).toEqual([]);
    expect(loaded).toEqual(['version-1']);
  });

  // Regression: a registry-only query forwarded to the remote QueryService fails the whole
  // query on edge — the query host rejects space-less queries ("Query must specify at least one
  // spaceId in options") and `GraphQueryContext.run`'s fail-fast merge discards the
  // `RegistryQuerySource`'s results. Surfaced by `projectCreate` over MCP (`SpaceOperation.
  // AddObject`'s type lookup is registry-scoped); dxos/edge mcp-operations project, DESIGN §6.
  test('registry-only queries never reach the remote service', async () => {
    const calls: QueryService.QueryRequest[] = [];

    const service = await makeQueryClient({
      'QueryService.setConfig': () => Effect.void,
      'QueryService.execQuery': (request) => {
        calls.push(request);
        return EffectEx.streamFromEmitter<QueryService.QueryResponse>((emit) => {
          queueMicrotask(() => void emit.single({ queryId: request.queryId, results: [] }));
        });
      },
      'QueryService.reindex': () => Effect.void,
    });

    const source = new IndexQuerySource({
      service,
      runtime: EffectContext.empty(),
      objectLoader: {
        loadObject: async () => undefined,
        updateEvent: noopUpdateEvent,
      },
      graph: mockGraph,
    });

    // `open()` subscribes to the shared `noopUpdateEvent` and `update()` opens a reactive
    // stream; close on teardown so neither outlives the test, including when an assertion throws.
    onTestFinished(() => source.close());

    const registryOnlyQuery = makeScopedQuery([Scope.registry()]);

    // One-shot: resolves empty locally without a remote round-trip.
    const results = await source.run(Context.default(), registryOnlyQuery);
    expect(results).toEqual([]);
    expect(calls).toHaveLength(0);

    // Reactive: no remote stream is opened either. A registry-only query never targets spaces/feeds,
    // so `update()` returns before scheduling anything async — the assertion needs no wait.
    source.open();
    source.update(registryOnlyQuery);
    expect(calls).toHaveLength(0);

    // A mixed-scope query (space + registry) still queries the index for the space part.
    const mixedQuery = makeScopedQuery([Scope.space({ id: SpaceId$.random() }), Scope.registry()]);
    source.update(mixedQuery);
    await expect.poll(() => calls).toHaveLength(1);
    expect(calls[0].reactivity).toBe(QueryReactivity.REACTIVE);
  });

  test('re-hydrates reactive results when a previously-unavailable object loads', async () => {
    const spaceId = SpaceId$.random();
    const objectId = EntityId.random();

    // First host response references an object that isn't loadable yet (simulating a hydration
    // timeout / unavailable document); a later object update makes it loadable.
    // Fake entity at the loader boundary — only `id` is read by the source under test.
    let loaded: Entity.Unknown | undefined;

    let emit: ((results: QueryService.QueryResult[]) => void) | undefined;
    const service = await makeQueryClient({
      'QueryService.setConfig': () => Effect.void,
      'QueryService.execQuery': (request) =>
        EffectEx.streamFromEmitter<QueryService.QueryResponse>((streamEmit) => {
          emit = (results) => void streamEmit.single({ queryId: request.queryId, results });
        }),
      'QueryService.reindex': () => Effect.void,
    });

    const updateEvent = new Event<ObjectUpdate>();
    const source = new IndexQuerySource({
      service,
      runtime: EffectContext.empty(),
      objectLoader: {
        loadObject: async () => loaded,
        updateEvent,
      },
      graph: mockGraph,
    });

    const ctx = new Context();
    const nextChanged = () =>
      new Promise<void>((resolve) => {
        source.changed.once(() => resolve());
      });

    const query = makeQuery(spaceId);
    source.open();
    source.update(query);

    // `execQuery` runs on the host stream fiber, so the emitter is registered after a turn.
    await expect.poll(() => emit).toBeDefined();
    invariant(emit);

    // Host returns the index hit, but the object can't be hydrated yet → empty results.
    const settled = nextChanged();
    emit([{ id: objectId, spaceId, rank: 0 }]);
    await settled;
    expect(source.getResults()).toEqual([]);

    // The object's document loads locally; the update signal triggers re-hydration of the
    // remembered host records without a new host response.
    loaded = { id: objectId } as unknown as Entity.Unknown;
    const rehydrated = nextChanged();
    updateEvent.emit({ spaceId, objectIds: [objectId] });
    await rehydrated;
    expect(source.getResults().map((entry) => entry.id)).toEqual([objectId]);

    void ctx.dispose();
  });

  // Regression: a per-hit 2-second budget dropped any object whose load outran it, with only a log
  // line, so a one-shot caller — an agent or an MCP tool, which unlike a reactive query gets no
  // second pass — read the short result as the whole set.
  test('a slow load is waited for rather than dropped', async () => {
    const spaceId = SpaceId$.random();
    const prompt = EntityId.random();
    const slow = EntityId.random();

    const service = await makeQueryClient({
      'QueryService.setConfig': () => Effect.void,
      'QueryService.execQuery': (request) =>
        EffectEx.streamFromEmitter<QueryService.QueryResponse>((emit) => {
          queueMicrotask(
            () =>
              void emit.single({
                queryId: request.queryId,
                results: [
                  { id: prompt, spaceId, rank: 0 },
                  { id: slow, spaceId, rank: 0 },
                ],
              }),
          );
        }),
      'QueryService.reindex': () => Effect.void,
    });

    const source = new IndexQuerySource({
      service,
      runtime: EffectContext.empty(),
      objectLoader: {
        loadObject: async ({ objectId }) => {
          if (objectId === slow) {
            // Longer than the budget this used to be held to.
            await new Promise((resolve) => setTimeout(resolve, 2_500));
          }
          return { id: objectId } as unknown as Entity.Unknown;
        },
        updateEvent: noopUpdateEvent,
      },
      graph: mockGraph,
    });
    onTestFinished(() => source.close());

    const results = await source.run(Context.default(), makeQuery(spaceId));

    expect(results.map((entry) => entry.id)).toEqual([prompt, slow]);
  });

  // Regression: every hit armed and cleared its own budget timer, which on a re-hydration pass over a
  // large result set cost more than hydrating the already-loaded objects (UI lag trace, 2026-10-26).
  test('a row whose database closes under its load is dropped', async () => {
    const spaceId = SpaceId$.random();
    const [kept, closed] = [EntityId.random(), EntityId.random()];

    const service = await makeQueryClient({
      'QueryService.setConfig': () => Effect.void,
      'QueryService.execQuery': (request) =>
        EffectEx.streamFromEmitter<QueryService.QueryResponse>((emit) => {
          queueMicrotask(
            () =>
              void emit.single({
                queryId: request.queryId,
                results: [
                  { id: kept, spaceId, rank: 0 },
                  { id: closed, spaceId, rank: 0 },
                ],
              }),
          );
        }),
      'QueryService.reindex': () => Effect.void,
    });

    const source = new IndexQuerySource({
      service,
      runtime: EffectContext.empty(),
      objectLoader: {
        loadObject: async ({ objectId }) => {
          if (objectId === closed) {
            throw new ContextDisposedError();
          }
          return { id: objectId } as unknown as Entity.Unknown;
        },
        updateEvent: noopUpdateEvent,
      },
      graph: mockGraph,
    });
    onTestFinished(() => source.close());

    const results = await source.run(Context.default(), makeQuery(spaceId));
    expect(results.map((entry) => entry.id)).toEqual([kept]);
  });

  // Regression: the one-shot budget covered hydration as well as the host round-trip, so a single
  // document that never arrived held the query open for the whole 20s and then reported itself as
  // an "index query" timeout — naming the index, which had in fact answered in microseconds.
  // Blocks AI chat in production (`assistant.createChat`, `assistant.generateHomeSuggestions`).
  describe('an answered index query is not charged for stalled hydration', () => {
    test('the index-query budget is not spent on hydration, and the error names the stall', async () => {
      const spaceId = SpaceId$.random();
      const stalled = EntityId.random();

      const service = await makeQueryClient({
        'QueryService.setConfig': () => Effect.void,
        'QueryService.execQuery': (request) =>
          EffectEx.streamFromEmitter<QueryService.QueryResponse>((emit) => {
            // The host answers immediately: the index is not the slow party.
            queueMicrotask(
              () => void emit.single({ queryId: request.queryId, results: [{ id: stalled, spaceId, rank: 0 }] }),
            );
          }),
        'QueryService.reindex': () => Effect.void,
      });

      const source = new IndexQuerySource({
        service,
        runtime: EffectContext.empty(),
        objectLoader: {
          // Models an unavailable document: `loadObject` never settles (see `query-api-stall.test.ts`).
          loadObject: () => new Promise<Entity.Unknown | undefined>(() => {}),
          updateEvent: noopUpdateEvent,
        },
        graph: mockGraph,
        // The index-query budget is an order of magnitude larger than the hydration budget, so a
        // failure attributable to it cannot be reached within this test's runtime.
        queryTimeout: 5_000,
        hydrationTimeout: 100,
      });
      onTestFinished(() => source.close());

      const started = Date.now();
      await expect(source.run(Context.default(), makeQuery(spaceId))).rejects.toThrow(
        /index query result hydration \(1 of 1 objects did not load/,
      );
      // Settled on the hydration budget, not the index-query one.
      expect(Date.now() - started).toBeLessThan(2_000);
    });

    test('reactive queries publish the hits that did hydrate and re-hydrate the stalled one', async () => {
      const spaceId = SpaceId$.random();
      const stalled = EntityId.random();

      let emit: ((results: QueryService.QueryResult[]) => void) | undefined;
      const service = await makeQueryClient({
        'QueryService.setConfig': () => Effect.void,
        'QueryService.execQuery': (request) =>
          EffectEx.streamFromEmitter<QueryService.QueryResponse>((streamEmit) => {
            emit = (results) => void streamEmit.single({ queryId: request.queryId, results });
          }),
        'QueryService.reindex': () => Effect.void,
      });

      const updateEvent = new Event<ObjectUpdate>();
      let available = false;
      const source = new IndexQuerySource({
        service,
        runtime: EffectContext.empty(),
        objectLoader: {
          loadObject: ({ objectId }) =>
            available
              ? Promise.resolve({ id: objectId } as unknown as Entity.Unknown)
              : new Promise<Entity.Unknown | undefined>(() => {}),
          updateEvent,
        },
        graph: mockGraph,
        hydrationTimeout: 100,
      });
      onTestFinished(() => source.close());

      const nextChanged = () => new Promise<void>((resolve) => source.changed.once(() => resolve()));

      source.open();
      source.update(makeQuery(spaceId));
      await expect.poll(() => emit).toBeDefined();
      invariant(emit);

      // The stalled hit is not published, but the pass completes on the hydration budget.
      const settled = nextChanged();
      emit([{ id: stalled, spaceId, rank: 0 }]);
      await settled;
      expect(source.getResults()).toEqual([]);

      // Once the document arrives the remembered record is re-hydrated without a host round-trip.
      available = true;
      const rehydrated = nextChanged();
      updateEvent.emit({ spaceId, objectIds: [stalled] });
      await rehydrated;
      expect(source.getResults().map((entry) => entry.id)).toEqual([stalled]);
    });
  });

  describe('hydration budget', () => {
    const makeSource = async (
      results: QueryService.QueryResult[],
      loadObject: (props: { objectId: string }) => Promise<Entity.Unknown | undefined>,
      hydrationTimeout: number,
    ) => {
      const service = await makeQueryClient({
        'QueryService.setConfig': () => Effect.void,
        'QueryService.execQuery': (request) =>
          EffectEx.streamFromEmitter<QueryService.QueryResponse>((emit) => {
            queueMicrotask(() => void emit.single({ queryId: request.queryId, results }));
          }),
        'QueryService.reindex': () => Effect.void,
      });
      const source = new IndexQuerySource({
        service,
        runtime: EffectContext.empty(),
        objectLoader: { loadObject, updateEvent: noopUpdateEvent },
        graph: mockGraph,
        queryTimeout: 5_000,
        hydrationTimeout,
      });
      onTestFinished(() => source.close());
      return source;
    };

    // Regression: every record armed and cleared its own timer, which cost ~1s of main thread per 30s
    // in a Composer trace once reactive queries re-hydrated thousands of hits.
    test('a large result arms one hydration timer per pass, not one per record', async () => {
      const spaceId = SpaceId$.random();
      const records = Array.from({ length: 2_000 }, () => ({ id: EntityId.random(), spaceId, rank: 0 }));
      // A budget no other timer in the stack uses, so its timers can be told apart.
      const hydrationTimeout = 7_777;
      const source = await makeSource(
        records,
        async ({ objectId }) => ({ id: objectId }) as unknown as Entity.Unknown,
        hydrationTimeout,
      );

      const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout');
      onTestFinished(() => setTimeoutSpy.mockRestore());

      const results = await source.run(Context.default(), makeQuery(spaceId));

      expect(results).toHaveLength(records.length);
      const hydrationTimers = setTimeoutSpy.mock.calls.filter(([, delay]) => delay === hydrationTimeout);
      expect(hydrationTimers).toHaveLength(1);
    });

    test('a stall in an earlier chunk does not spend the budget of a later one', async () => {
      const spaceId = SpaceId$.random();
      // More than one hydration chunk (64 records), with the stalled record in the first.
      const records = Array.from({ length: 200 }, () => ({ id: EntityId.random(), spaceId, rank: 0 }));
      const [stalled] = records;
      const source = await makeSource(
        records,
        ({ objectId }) =>
          objectId === stalled.id
            ? new Promise<Entity.Unknown | undefined>(() => {})
            : Promise.resolve({ id: objectId } as unknown as Entity.Unknown),
        100,
      );

      await expect(source.run(Context.default(), makeQuery(spaceId))).rejects.toThrow(
        new RegExp(`index query result hydration \\(1 of 200 objects did not load: ${stalled.id}\\)`),
      );
    });
  });

  test('index progress restarts the one-shot budget', async () => {
    const spaceId = SpaceId$.random();
    let answer: (() => void) | undefined;
    const service = await makeQueryClient({
      'QueryService.setConfig': () => Effect.void,
      'QueryService.execQuery': (request) =>
        EffectEx.streamFromEmitter<QueryService.QueryResponse>((emit) => {
          answer = () => void emit.single({ queryId: request.queryId, results: [] });
        }),
      'QueryService.reindex': () => Effect.void,
    });

    const indexProgress = new Event();
    const source = new IndexQuerySource({
      service,
      runtime: EffectContext.empty(),
      objectLoader: { loadObject: async () => undefined, updateEvent: noopUpdateEvent },
      graph: mockGraph,
      queryTimeout: 100,
      indexProgress,
    });
    onTestFinished(() => source.close());

    const result = source.run(Context.default(), makeQuery(spaceId));
    for (let i = 0; i < 5; i++) {
      await sleep(50);
      indexProgress.emit();
    }
    await expect.poll(() => answer).toBeDefined();
    answer?.();
    await expect(result).resolves.toEqual([]);
  });
});

/**
 * Bridges hand-written {@link QueryService.Handlers} to an in-process effect-rpc client (no wire hop),
 * matching the client shape `IndexQuerySource` consumes. The bridge scope is closed on test teardown.
 */
const makeQueryClient = async (handlers: QueryService.Handlers): Promise<QueryService.Client> => {
  const scope = Effect.runSync(EffectScope.make());
  onTestFinished(() => EffectEx.runPromise(EffectScope.close(scope, Exit.void)));
  return EffectEx.runPromise(
    makeInProcessClient(QueryService.Rpcs, handlers).pipe(Effect.provideService(EffectScope.Scope, scope)),
  );
};
