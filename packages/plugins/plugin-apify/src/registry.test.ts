//
// Copyright 2026 DXOS.org
//

import { describe, expect, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';

import * as Budget from '@dxos/compute/Budget';
import * as Credential from '@dxos/compute/Credential';
import * as ServiceBroker from '@dxos/compute/ServiceBroker';
import * as ServiceRegistry from '@dxos/compute/ServiceRegistry';
import { Filter } from '@dxos/echo';
import { filterMatchValue } from '@dxos/echo/internal';
import { SpaceId } from '@dxos/keys';

import { MISSING_TOKEN, type TokenSource, make, runCost } from './registry.ts';
import { type Transport } from './services/transport.ts';
import store from './testing/store-google-maps.json';
import { spaceToken } from './token.ts';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/** The store as recorded, and a fake run endpoint: no test reaches Apify, since a real run is billed. */
// A synchronous run answers 201 Created with the dataset's items.
const stub = (run: (init: RequestInit) => Response = () => json([{ title: 'Cafe' }], 201)) => {
  const sent: { readonly url: URL; readonly init: RequestInit }[] = [];
  const transport: Transport = async (url, init) => {
    sent.push({ url, init });
    if (url.pathname === '/v2/store') {
      return url.searchParams.get('limit') === '1' && !url.searchParams.has('search')
        ? json({ data: { total: 133125, count: 1, items: store.data.items.slice(0, 1) } })
        : json(store);
    }
    if (url.pathname.endsWith('/run-sync-get-dataset-items')) {
      return run(init);
    }
    if (url.pathname.endsWith('/runs/last')) {
      return json({ data: { status: 'SUCCEEDED', usageTotalUsd: 0.0421 } });
    }
    throw new Error(`unreachable: ${url}`);
  };
  return { sent, transport };
};

const noToken: TokenSource = () => Effect.succeed(undefined);

describe('Apify registry', () => {
  it.effect('counts the store from its stated total', () =>
    Effect.gen(function* () {
      const { transport } = stub();
      expect(yield* ServiceRegistry.sizeOf(make({ transport, token: noToken }))).toEqual({
        count: 133125,
        exact: true,
      });
    }),
  );

  it.effect('lists each actor with one run method and its price', () =>
    Effect.gen(function* () {
      const { sent, transport } = stub();
      const hits = yield* make({ transport, token: noToken }).search({ text: 'google maps', limit: 3 }, {});
      expect(sent[0].url.searchParams.get('search')).toEqual('google maps');
      expect(hits.map((hit) => hit.key)).toEqual([
        'apify.com/lukaskrivka/google-maps-with-contact-details',
        'apify.com/vortex_data/google-maps',
        'apify.com/epctex/google-maps-scraper',
      ]);
      const [paid, , free] = hits;
      expect(paid.methods).toEqual(['run']);
      expect(paid.metadata).toMatchObject({
        source: 'apify.com',
        url: 'https://apify.com/lukaskrivka/google-maps-with-contact-details',
        author: 'lukaskrivka',
        pricingModel: 'PAY_PER_EVENT',
        priceUsd: 0.005,
        pricing: { model: 'PAY_PER_EVENT', free: false, primaryEvent: 'place-scraped', startUsd: 0.00005 },
      });
      expect(free.metadata).toMatchObject({ pricingModel: 'FREE', priceUsd: 0, pricing: { free: true } });
      const cheap = hits.filter((hit) =>
        filterMatchValue(Filter.props({ priceUsd: Filter.lt(0.001) }).ast, hit.metadata),
      );
      expect(cheap.map((hit) => hit.key)).toEqual(['apify.com/epctex/google-maps-scraper']);
    }),
  );

  it.effect('finds an actor by key', () =>
    Effect.gen(function* () {
      const { transport } = stub();
      const registry = make({ transport, token: noToken });
      const [hit] = yield* registry.search({ key: 'apify.com/vortex_data/google-maps' }, {});
      expect(hit.key).toEqual('apify.com/vortex_data/google-maps');
      expect(yield* registry.search({ key: 'apify.com/nobody/google-maps' }, {})).toHaveLength(0);
    }),
  );

  it.effect('runs an actor synchronously with the space token and returns its dataset', () =>
    Effect.gen(function* () {
      const { sent, transport } = stub();
      const registry = make({ transport, token: () => Effect.succeed('apify-token') });
      const [hit] = yield* registry.search({ key: 'apify.com/vortex_data/google-maps' }, {});
      const client = yield* Effect.scoped(registry.resolve(hit, {}));
      expect(yield* client.run({ searchStringsArray: ['cafe'], maxCrawledPlacesPerSearch: 1 })).toEqual([
        { title: 'Cafe' },
      ]);
      const run = sent.find(({ url }) => url.pathname.endsWith('/run-sync-get-dataset-items'));
      expect(run?.url.toString()).toEqual(
        'https://api.apify.com/v2/acts/vortex_data~google-maps/run-sync-get-dataset-items',
      );
      expect(run?.init.method).toEqual('POST');
      expect(new Headers(run?.init.headers).get('authorization')).toEqual('Bearer apify-token');
      expect(run?.init.body).toEqual('{"searchStringsArray":["cafe"],"maxCrawledPlacesPerSearch":1}');
    }),
  );

  it.effect("reports what the actor's run used, read from its latest run", () =>
    Effect.gen(function* () {
      const { sent, transport } = stub();
      const registry = make({ transport, token: () => Effect.succeed('apify-token') });
      const [hit] = yield* registry.search({ key: 'apify.com/vortex_data/google-maps' }, {});
      const client = yield* Effect.scoped(registry.resolve(hit, {}));
      const reported: number[] = [];
      yield* client.run({}).pipe(Effect.provideService(Budget.CostReport, { report: (usd) => reported.push(usd) }));
      expect(reported).toEqual([0.0421]);
      const usage = sent.at(-1);
      expect(usage?.url.toString()).toEqual('https://api.apify.com/v2/acts/vortex_data~google-maps/runs/last');
      expect(new Headers(usage?.init.headers).get('authorization')).toEqual('Bearer apify-token');
    }),
  );

  it('prices a run by the most of its usage, its charged events and its primary event per item', ({ expect }) => {
    const pricingInfo = {
      pricingPerEvent: {
        actorChargeEvents: {
          'place-scraped': { isPrimaryEvent: true, eventPriceUsd: 0.004 },
          'apify-actor-start': { eventPriceUsd: 0.00005 },
        },
      },
    };
    // Just after the run ends, only the start fee is counted, though ten places were answered.
    const early = { usageTotalUsd: 0.0002, chargedEventCounts: { 'apify-actor-start': 4 }, pricingInfo };
    expect(runCost(early, 10)).toBeCloseTo(0.04);
    const settled = {
      usageTotalUsd: 0.0402,
      chargedEventCounts: { 'place-scraped': 10, 'apify-actor-start': 4 },
      pricingInfo,
    };
    expect(runCost(settled, 10)).toBeCloseTo(0.0402);
    expect(runCost({ usageTotalUsd: 0.4 }, 3)).toBe(0.4);
    expect(runCost({}, 3)).toBeUndefined();
  });

  it.effect('fails a run with no token, saying how to add one, and sends nothing', () =>
    Effect.gen(function* () {
      const { sent, transport } = stub();
      const registry = make({ transport, token: noToken });
      const [hit] = yield* registry.search({ key: 'apify.com/vortex_data/google-maps' }, {});
      const client = yield* Effect.scoped(registry.resolve(hit, {}));
      const before = sent.length;
      const exit = yield* Effect.exit(client.run({}));
      expect(Exit.isFailure(exit) && String(exit.cause)).toContain(MISSING_TOKEN);
      expect(sent).toHaveLength(before);
    }),
  );

  it.effect("fails a refused run with Apify's message", () =>
    Effect.gen(function* () {
      const { transport } = stub(() =>
        json({ error: { type: 'not-enough-usage', message: 'Monthly limit reached' } }, 402),
      );
      const registry = make({ transport, token: () => Effect.succeed('apify-token') });
      const [hit] = yield* registry.search({ key: 'apify.com/vortex_data/google-maps' }, {});
      const client = yield* Effect.scoped(registry.resolve(hit, {}));
      const exit = yield* Effect.exit(client.run({}));
      expect(Exit.isFailure(exit) && String(exit.cause)).toContain('Apify answered 402: Monthly limit reached');
    }),
  );

  it.effect('fails a run whose answer is not JSON with its status', () =>
    Effect.gen(function* () {
      const { transport } = stub(() => new Response('<html>Bad gateway</html>', { status: 502 }));
      const registry = make({ transport, token: () => Effect.succeed('apify-token') });
      const [hit] = yield* registry.search({ key: 'apify.com/vortex_data/google-maps' }, {});
      const client = yield* Effect.scoped(registry.resolve(hit, {}));
      const exit = yield* Effect.exit(client.run({}));
      expect(Exit.isFailure(exit) && String(exit.cause)).toContain('Apify answered 502.');
    }),
  );
});

describe('spaceToken', () => {
  it.effect('reads the apify.com credential of the calling space through the broker', () =>
    Effect.gen(function* () {
      const space = SpaceId.random();
      const asked: unknown[] = [];
      const broker = ServiceBroker.succeed(Credential.CredentialsService, (context) =>
        Effect.succeed({
          queryCredentials: async (query) => {
            asked.push({ space: context.space, query });
            return context.space === space ? [{ service: 'apify.com', apiKey: 'space-token' }] : [];
          },
          getCredential: async () => {
            throw new Error('unused');
          },
        }),
      );
      const token = spaceToken(() => broker);
      expect(yield* token({ space })).toEqual('space-token');
      expect(yield* token({ space: SpaceId.random() })).toBeUndefined();
      expect(yield* token({})).toBeUndefined();
      expect(asked[0]).toEqual({ space, query: { service: 'apify.com' } });
      expect(yield* spaceToken(() => undefined)({ space })).toBeUndefined();
    }),
  );
});
