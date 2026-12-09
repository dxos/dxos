//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import * as ServiceRegistry from '@dxos/compute/ServiceRegistry';
import * as EffectEx from '@dxos/effect/EffectEx';

import { RECOMMENDED_KEYS } from './recommended.ts';
import {
  COMPOSER_REGISTRY_ID,
  credentialSourceOf,
  groupResults,
  needsCredential,
  toServiceView,
  visibleServices,
} from './services.ts';
import { composerServices, mockBroker, mockRegistries } from './testing/services.ts';

const rows = (sources: ReturnType<typeof mockRegistries>) => [
  ...sources.map(({ registry }) => ({ id: registry.id, name: registry.name })),
  { id: COMPOSER_REGISTRY_ID, name: 'Composer Plugin Registry' },
];

const search = (text: string, options?: Parameters<typeof mockRegistries>[0]) => {
  const sources = mockRegistries(options);
  return EffectEx.runPromise(mockBroker(sources).search({ text }, {})).then((result) =>
    groupResults(result, rows(sources)),
  );
};

describe('groupResults', () => {
  test('groups listings by the registry that listed them, in the order the registries are listed', async ({
    expect,
  }) => {
    const groups = await search('weather');
    expect(groups.map((group) => group.registry)).toEqual([
      'apis.guru',
      'registry.modelcontextprotocol.io',
      'apify.com',
      COMPOSER_REGISTRY_ID,
    ]);
    expect(groups.find((group) => group.registry === 'apify.com')?.services.map((service) => service.key)).toEqual([
      'apify.com/apify/weather-scraper',
    ]);
  });

  test("puts the app's own providers under the Composer Plugin Registry", async ({ expect }) => {
    const groups = await search('geocoder');
    expect(groups).toHaveLength(1);
    expect(groups[0].registry).toBe(COMPOSER_REGISTRY_ID);
    expect(groups[0].services[0]).toMatchObject({ key: 'org.dxos.service.geocoder', title: 'Geocoder' });
  });

  test('leaves out a source that found nothing, and keeps one that failed with its error', async ({ expect }) => {
    const groups = await search('google maps', { failing: ['apis.guru'] });
    expect(groups.map((group) => [group.registry, group.services.length, group.error])).toEqual([
      ['apis.guru', 0, 'The APIs.guru catalog did not answer.'],
      ['apify.com', 1, undefined],
    ]);
  });

  test('names an error from a source it does not list by its id', ({ expect }) => {
    const groups = groupResults({ services: [], errors: [{ registry: 'down.test', message: 'Down.' }] }, []);
    expect(groups).toEqual([{ registry: 'down.test', name: 'down.test', services: [], error: 'Down.' }]);
  });
});

describe('toServiceView', () => {
  test('reads each method with the parameters its listing describes', async ({ expect }) => {
    const [guru] = await search('weather.gov');
    const [service] = guru.services;
    expect(service.methods.map((method) => method.name)).toEqual([
      'getAlertsActive',
      'getPoint',
      'getGridpointForecast',
    ]);
    expect(service.methods[1]).toEqual({
      name: 'getPoint',
      summary: 'Returns metadata about a given latitude/longitude point.',
      parameters: ['point'],
      required: ['point'],
    });
    expect(needsCredential(service)).toBe(false);
  });

  test('reads MCP tools as methods', async ({ expect }) => {
    const [group] = await search('alert tools');
    expect(group.services[0].methods[1]).toMatchObject({ name: 'getAlerts', parameters: ['state'] });
  });

  test("states a listing's price, and that it needs a credential", async ({ expect }) => {
    const [apify] = await search('google maps');
    const [service] = apify.services;
    expect(service.price).toBe('$0.004 · pay per event');
    expect(service.pricing).toContainEqual(['primary event price', '$0.004']);
    expect(service.pricing).toContainEqual(['review-scraped', '$0.0005']);
    expect(needsCredential(service)).toBe(true);
  });

  test("reads a provider's name and price per second", ({ expect }) => {
    const service = toServiceView(
      { ...composerServices[0], metadata: { name: 'P-Video', pricePerSecond: 0.02 } },
      COMPOSER_REGISTRY_ID,
    );
    expect(service.title).toBe('P-Video');
    expect(service.price).toBe('$0.02 per second');
  });

  test('calls a free listing free', async ({ expect }) => {
    const groups = await search('weather scraper');
    const apify = groups.find((group) => group.registry === 'apify.com');
    expect(apify?.services[0].price).toBe('Free');
  });
});

describe('credentialSourceOf', () => {
  const registries = mockRegistries().map(({ registry }) => ({ id: registry.id, credential: registry.credential }));

  test('checks the token a registry that reads one calls with', async ({ expect }) => {
    const [apify] = await search('google maps');
    expect(credentialSourceOf(apify.services[0], registries)).toBe('apify.com');
  });

  test('makes no claim for a key an upstream API wants that its registry never reads', ({ expect }) => {
    const service = toServiceView(
      ServiceRegistry.listing({
        registry: 'apis.guru',
        name: 'googleapis.com:maps',
        methods: ['geocode'],
        metadata: { title: 'Google Maps', description: 'Geocoding.', source: 'apis.guru', auth: 'apiKey' },
      }),
      'apis.guru',
    );
    expect(needsCredential(service)).toBe(true);
    expect(credentialSourceOf(service, registries)).toBeUndefined();
  });

  test('checks nothing for a listing that needs no credential', async ({ expect }) => {
    const [guru] = await search('weather.gov');
    expect(credentialSourceOf(guru.services[0], registries)).toBeUndefined();
  });
});

describe('visibleServices', () => {
  const sources = mockRegistries();
  const registries = rows(sources);
  const keysOf = (visible: ReturnType<typeof visibleServices>) => visible?.services.map((service) => service.key);
  const lookUp = async () => {
    const broker = mockBroker(sources);
    const results = await Promise.all(RECOMMENDED_KEYS.map((key) => EffectEx.runPromise(broker.search({ key }, {}))));
    return results.flatMap((result, index) =>
      result.services
        .filter((info) => info.key === RECOMMENDED_KEYS[index] || info.contract === RECOMMENDED_KEYS[index])
        .slice(0, 1),
    );
  };

  test('the mock registries list every recommended key but the one no enabled plugin provides', async ({ expect }) => {
    const recommended = await lookUp();
    expect(recommended.map((info) => info.contract ?? info.key)).toEqual(
      RECOMMENDED_KEYS.filter((key) => key !== 'org.dxos.service.finance.priceSource'),
    );
  });

  test('the recommended tab shows the recommended listings, marked, in their order', async ({ expect }) => {
    const recommended = await lookUp();
    const visible = visibleServices(
      { tab: 'recommended', query: '', recommended, listed: composerServices },
      registries,
    );
    expect(visible?.services.every((service) => service.recommended)).toBe(true);
    expect(keysOf(visible)?.[0]).toBe('apify.com/compass/crawler-google-places');
    expect(keysOf(visible)).not.toContain('org.dxos.service.geocoder');
  });

  test('the recommended tab narrows by the query, without a search', async ({ expect }) => {
    const recommended = await lookUp();
    const visible = visibleServices({ tab: 'recommended', query: 'crawler', recommended }, registries);
    expect(keysOf(visible)).toEqual([
      'apify.com/compass/crawler-google-places',
      'apify.com/apify/website-content-crawler',
    ]);
  });

  test('with no query, the all tab shows the recommended listings, then what the broker lists on its own', async ({
    expect,
  }) => {
    const recommended = await lookUp();
    const visible = visibleServices({ tab: 'all', query: ' ', recommended, listed: composerServices }, registries);
    const keys = keysOf(visible) ?? [];
    expect(keys.slice(0, recommended.length)).toEqual(recommended.map((info) => info.key));
    expect(keys.slice(recommended.length)).toEqual([
      'org.dxos.service.geocoder',
      'org.dxos.service.weather',
      'org.dxos.service.calendar',
      'org.dxos.service.mailbox',
    ]);
  });

  test('leaves out the tags the host lists', ({ expect }) => {
    const tag = { ...composerServices[0], key: 'ClientService', id: 'ClientService', kind: 'tag' as const };
    const visible = visibleServices({ tab: 'all', query: '', listed: [tag, ...composerServices] }, registries);
    expect(keysOf(visible)).not.toContain('ClientService');
  });

  test('with a query, the all tab puts the recommended matches first and the search result after, once', async ({
    expect,
  }) => {
    const recommended = await lookUp();
    expect(visibleServices({ tab: 'all', query: 'weather', listed: composerServices }, registries)).toBeUndefined();
    const result = await EffectEx.runPromise(mockBroker(sources).search({ text: 'booking' }, {}));
    const visible = visibleServices({ tab: 'all', query: 'booking', recommended, result }, registries);
    expect(keysOf(visible)).toEqual(['apify.com/voyager/booking-scraper']);
    expect(visible?.services[0].recommended).toBe(true);

    const weather = visibleServices(
      { tab: 'all', query: 'weather', recommended, result: { services: composerServices.slice(1, 2), errors: [] } },
      registries,
    );
    expect(keysOf(weather)).toEqual(['org.dxos.service.weather']);
  });

  test('reports the sources a search could not reach', ({ expect }) => {
    const visible = visibleServices(
      { tab: 'all', query: 'x', result: { services: [], errors: [{ registry: 'apis.guru', message: 'Down.' }] } },
      registries,
    );
    expect(visible?.errors).toEqual([{ registry: 'apis.guru', name: 'APIs.guru', message: 'Down.' }]);
  });
});
