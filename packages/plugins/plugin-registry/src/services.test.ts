//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import * as ServiceRegistry from '@dxos/compute/ServiceRegistry';
import * as EffectEx from '@dxos/effect/EffectEx';

import {
  COMPOSER_REGISTRY_ID,
  credentialSourceOf,
  groupResults,
  needsCredential,
  toServiceView,
  visibleGroups,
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

describe('visibleGroups', () => {
  const registries = rows(mockRegistries());

  test('with no query, shows what the broker lists on its own under the Composer Plugin Registry', ({ expect }) => {
    const groups = visibleGroups({ query: ' ', listed: composerServices }, registries);
    expect(groups?.map((group) => [group.registry, group.services.length])).toEqual([[COMPOSER_REGISTRY_ID, 4]]);
  });

  test('with no query, leaves out the tags the host lists', ({ expect }) => {
    const tag = { ...composerServices[0], key: 'ClientService', id: 'ClientService', kind: 'tag' as const };
    const groups = visibleGroups({ query: '', listed: [tag, ...composerServices] }, registries);
    expect(groups?.flatMap((group) => group.services.map((service) => service.key))).not.toContain('ClientService');
  });

  test('with a query, shows the search result and nothing before it answers', ({ expect }) => {
    expect(visibleGroups({ query: 'weather', listed: composerServices }, registries)).toBeUndefined();
    const groups = visibleGroups(
      { query: 'weather', result: { services: composerServices.slice(1, 2), errors: [] }, listed: composerServices },
      registries,
    );
    expect(groups?.flatMap((group) => group.services.map((service) => service.key))).toEqual([
      'org.dxos.service.weather',
    ]);
  });
});
