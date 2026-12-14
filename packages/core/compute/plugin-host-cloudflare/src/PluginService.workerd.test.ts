//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Schema from 'effect/Schema';
import * as Stream from 'effect/Stream';
import { beforeEach, describe, test } from 'vitest';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as Plugin from '@dxos/app-framework/Plugin';
import * as Operation from '@dxos/compute/Operation';
import * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';
import * as Service from '@dxos/compute/Service';
import { DXN } from '@dxos/keys';
import { type PluginProtocol } from '@dxos/protocols';

import * as PluginHost from './PluginHost.ts';

/** The contract one plugin provides and the other calls; the two plugins share nothing else. */
const Glossary = Service.make('org.dxos.service.hostTest.glossary', {
  version: '0.1.0',
  methods: {
    define: { payload: Schema.Struct({ term: Schema.String }), success: Schema.NullOr(Schema.String) },
    forget: { payload: Schema.Struct({ term: Schema.String }), success: Schema.Void },
    terms: { payload: Schema.Struct({}), success: Schema.String, stream: true },
  },
  properties: {
    size: Schema.Number,
  },
  events: {},
});

const TERMS: Record<string, string> = { contract: 'A service that crosses a host boundary.', tag: 'A plain service.' };

/** How many providers exist right now, and how many were ever built. */
const providers = { live: 0, built: 0 };

const glossaryProvider = (lifecycle: Service.Lifecycle) =>
  Service.provide(Glossary, {
    lifecycle,
    make: () =>
      Layer.effect(
        Glossary,
        Effect.acquireRelease(
          Effect.sync(() => {
            providers.live += 1;
            providers.built += 1;
            const glossary: Service.Client<(typeof Glossary)['shape']> = {
              define: ({ term }) => Effect.succeed(TERMS[term] ?? null),
              forget: () => Effect.void,
              terms: () => Stream.fromIterable(Object.keys(TERMS)),
              size: { get: Effect.succeed(Object.keys(TERMS).length), changes: Stream.empty },
            };
            return glossary;
          }),
          () => Effect.sync(() => void (providers.live -= 1)),
        ),
      ),
  });

const providerModule = (lifecycle: Service.Lifecycle) =>
  Capability.inlineModule('GlossaryProvider', { provides: [Capabilities.ServiceProvider] }, () =>
    Effect.succeed(Capability.contribute(Capabilities.ServiceProvider, glossaryProvider(lifecycle))),
  );

/** Reads the glossary through its contract, every kind of member once. */
const Lookup = Operation.make({
  meta: { key: DXN.make('com.example.operation.hostTest.lookup'), name: 'Lookup' },
  services: [Glossary],
  input: Schema.Struct({ term: Schema.String }),
  output: Schema.Struct({
    definition: Schema.NullOr(Schema.String),
    terms: Schema.Array(Schema.String),
    size: Schema.Number,
  }),
});

const LookupHandler = Lookup.pipe(
  Operation.withHandler(
    Effect.fnUntraced(function* ({ term }) {
      const glossary = yield* Glossary;
      yield* glossary.forget({ term: 'nothing' });
      return {
        definition: yield* glossary.define({ term }),
        terms: yield* Stream.runCollect(glossary.terms({})),
        size: yield* glossary.size.get,
      };
    }),
  ),
);

const consumerModule = Capability.inlineModule('GlossaryConsumer', { provides: [Capabilities.OperationHandler] }, () =>
  Effect.succeed(Capability.contribute(Capabilities.OperationHandler, OperationHandlerSet.make(LookupHandler))),
);

type Module = ReturnType<typeof providerModule>;

const makePlugin = (name: string, modules: readonly Module[]) =>
  modules
    .reduce(
      (plugin, module) => plugin.pipe(Plugin.addModule(module)),
      Plugin.define(Plugin.makeMeta({ key: DXN.make(`org.dxos.plugin.hostTest.${name}`), name })),
    )
    .pipe(Plugin.make);

const makeHost = (name: string, modules: readonly Module[]) =>
  PluginHost.make(() => ({ primary: makePlugin(name, modules)() }));

/** EDGE's service router as a consumer's host sees it: it sends each call to the bundle that provides the contract. */
const routeTo = (provider: PluginHost.Host | undefined, routed: string[]): PluginProtocol.ContractHost => ({
  call: async (service, member, payload) => {
    routed.push(`${service} ${member}`);
    return provider === undefined
      ? { ok: false, error: { code: 'service-not-found', message: `No plugin provides ${service}.` } }
      : provider.callService({ service, member, payload }, {});
  },
});

const lookup = (host: PluginHost.Host, contracts?: PluginProtocol.ContractHost) =>
  host.invoke({ operationKey: String(Lookup.meta.key), input: { term: 'contract' } }, {}, { contracts });

describe('services between plugins', () => {
  beforeEach(() => {
    providers.live = 0;
    providers.built = 0;
  });

  test('a plugin lists the contract it provides, apart from its operations', async ({ expect }) => {
    const catalog = await makeHost('provider', [providerModule('call')]).describe();
    expect(catalog.services).toEqual([
      { key: Glossary.key, version: '0.1.0', provider: Glossary.key, lifecycle: 'call' },
    ]);
    expect(catalog.operations).toEqual([]);
    expect(catalog.failures).toEqual([]);
  });

  test("a plugin calls a contract another plugin provides, through EDGE's router", async ({ expect }) => {
    const provider = makeHost('provider', [providerModule('call')]);
    const consumer = makeHost('consumer', [consumerModule]);
    const routed: string[] = [];

    expect(await lookup(consumer, routeTo(provider, routed))).toEqual({
      ok: true,
      output: { definition: TERMS.contract, terms: Object.keys(TERMS), size: 2 },
    });
    // Each of the handler's four calls crossed as one call of the service verb.
    expect(routed).toEqual(
      ['call/forget', 'call/define', 'call/terms', 'get/size'].map((member) => `${Glossary.key} ${member}`),
    );
    // The provider has the call lifecycle: one was built for each call, and none outlived its call.
    expect(providers).toEqual({ live: 0, built: 4 });
  });

  test('a plugin that provides the contract it calls reaches it in process', async ({ expect }) => {
    const host = makeHost('both', [providerModule('call'), consumerModule]);
    const routed: string[] = [];
    expect(await lookup(host, routeTo(undefined, routed))).toEqual({
      ok: true,
      output: { definition: TERMS.contract, terms: Object.keys(TERMS), size: 2 },
    });
    expect(routed).toEqual([]);
    expect(providers).toEqual({ live: 0, built: 4 });
  });

  test('a contract no plugin provides fails the handler, naming the contract', async ({ expect }) => {
    const result = await lookup(makeHost('consumer', [consumerModule]), routeTo(undefined, []));
    expect(result.ok).toBe(false);
    expect(JSON.stringify(result)).toContain(Glossary.key);
  });

  test('a provider with the application lifecycle is not served on EDGE', async ({ expect }) => {
    const catalog = await makeHost('provider', [providerModule('application')]).describe();
    expect(catalog.services).toEqual([]);
    expect(catalog.operations).toEqual([]);
  });

  test('a contract is not an operation: invoke does not reach it, and callService names a missing one', async ({
    expect,
  }) => {
    const provider = makeHost('provider', [providerModule('call')]);
    const invoked = await provider.invoke(
      { operationKey: Glossary.key, input: { member: 'get/size', payload: '' } },
      {},
    );
    expect(invoked).toMatchObject({ ok: false, error: { code: 'operation-not-found' } });

    expect(await provider.callService({ service: Glossary.key, member: 'get/size', payload: '' }, {})).toEqual({
      ok: true,
      value: '2',
    });
    const missing = await provider.callService(
      { service: 'org.dxos.service.none', member: 'get/size', payload: '' },
      {},
    );
    expect(missing).toMatchObject({ ok: false, error: { code: 'service-not-found' } });
  });
});
