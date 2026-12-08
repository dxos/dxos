//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Stream from 'effect/Stream';

import * as Credential from '@dxos/compute/Credential';
import * as ServiceBroker from '@dxos/compute/ServiceBroker';
import * as ServiceRegistry from '@dxos/compute/ServiceRegistry';

import { type RegistrySource } from '../hooks/useServices.ts';

//
// Listings modelled on what the APIs.guru, MCP and Apify registries return.
//

const APIS_GURU = 'apis.guru';
const MCP = 'registry.modelcontextprotocol.io';
const APIFY = 'apify.com';

const apisGuru = [
  ServiceRegistry.listing({
    registry: APIS_GURU,
    name: 'weather.gov',
    version: '2.6.0',
    methods: ['getAlertsActive', 'getPoint', 'getGridpointForecast'],
    metadata: {
      title: 'National Weather Service API',
      description:
        'Forecasts, alerts and observations from the US National Weather Service, by point or by forecast office grid.',
      source: APIS_GURU,
      categories: ['weather', 'open_data'],
      url: 'https://api.weather.gov',
      auth: 'none',
      provider: 'weather.gov',
      operations: {
        getAlertsActive: {
          request: 'GET /alerts/active',
          summary: 'Returns all currently active alerts.',
          parameters: ['area', 'severity', 'urgency'],
          required: [],
        },
        getPoint: {
          request: 'GET /points/{point}',
          summary: 'Returns metadata about a given latitude/longitude point.',
          parameters: ['point'],
          required: ['point'],
        },
        getGridpointForecast: {
          request: 'GET /gridpoints/{wfo}/{x},{y}/forecast',
          summary: 'Returns a textual forecast for a 2.5km grid area.',
          parameters: ['wfo', 'x', 'y', 'units'],
          required: ['wfo', 'x', 'y'],
        },
      },
    },
  }),
  ServiceRegistry.listing({
    registry: APIS_GURU,
    name: 'open-meteo.com',
    version: '1.0',
    methods: ['forecast'],
    metadata: {
      title: 'Open-Meteo Weather Forecast',
      description: 'Hourly and daily weather forecasts for any coordinate, with no key needed for non-commercial use.',
      source: APIS_GURU,
      categories: ['weather'],
      url: 'https://api.open-meteo.com/v1',
      auth: 'none',
      operations: {
        forecast: {
          request: 'GET /forecast',
          summary: '7 day weather forecast for coordinates.',
          parameters: ['latitude', 'longitude', 'hourly', 'daily', 'timezone'],
          required: ['latitude', 'longitude'],
        },
      },
    },
  }),
];

const mcp = [
  ServiceRegistry.listing({
    registry: MCP,
    name: 'io.github.weatherkit/forecast',
    version: '0.4.1',
    methods: ['getForecast', 'getAlerts'],
    metadata: {
      title: 'Weather forecast',
      description: 'An MCP server with forecast and severe-weather alert tools.',
      source: MCP,
      url: 'https://forecast.weatherkit.dev/mcp',
      server: 'io.github.weatherkit/forecast',
      auth: 'none',
      trust: 'untrusted',
      tools: {
        getForecast: {
          tool: 'get_forecast',
          description: 'Get the forecast for a location.',
          parameters: ['latitude', 'longitude', 'days'],
          required: ['latitude', 'longitude'],
        },
        getAlerts: {
          tool: 'get_alerts',
          description: 'Get weather alerts for a US state.',
          parameters: ['state'],
          required: ['state'],
        },
      },
    },
  }),
];

const apify = [
  ServiceRegistry.listing({
    registry: APIFY,
    name: 'compass/crawler-google-places',
    methods: ['run'],
    metadata: {
      title: 'Google Maps Scraper',
      description:
        'Extract data from Google Maps places: reviews, opening hours, contact details, prices and popular times, for any search or area.',
      source: APIFY,
      categories: ['TRAVEL', 'LEAD_GENERATION'],
      url: 'https://apify.com/compass/crawler-google-places',
      auth: 'apiKey',
      author: 'compass',
      pricing: {
        model: 'PAY_PER_EVENT',
        free: false,
        primaryEvent: 'place-scraped',
        primaryEventUsd: 0.004,
        startUsd: 0.007,
        events: { 'apify-actor-start': 0.007, 'place-scraped': 0.004, 'review-scraped': 0.0005 },
      },
      pricingModel: 'PAY_PER_EVENT',
      priceUsd: 0.004,
      users: 284_310,
      rating: 4.7,
    },
  }),
  ServiceRegistry.listing({
    registry: APIFY,
    name: 'voyager/booking-scraper',
    methods: ['run'],
    metadata: {
      title: 'Booking.com Scraper',
      description: 'Hotels, prices, ratings and availability from Booking.com for a destination and dates.',
      source: APIFY,
      categories: ['TRAVEL'],
      url: 'https://apify.com/voyager/booking-scraper',
      auth: 'apiKey',
      author: 'voyager',
      pricing: { model: 'PRICE_PER_DATASET_ITEM', free: false, perResultUsd: 0.0025 },
      pricingModel: 'PRICE_PER_DATASET_ITEM',
      priceUsd: 0.0025,
      users: 41_920,
      rating: 4.5,
    },
  }),
  ServiceRegistry.listing({
    registry: APIFY,
    name: 'apify/weather-scraper',
    methods: ['run'],
    metadata: {
      title: 'Weather Scraper',
      description: 'Current conditions and a ten-day forecast for a list of cities.',
      source: APIFY,
      categories: ['OTHER'],
      url: 'https://apify.com/apify/weather-scraper',
      auth: 'apiKey',
      author: 'apify',
      pricing: { model: 'FREE', free: true },
      pricingModel: 'FREE',
      users: 3_204,
    },
  }),
];

const provider = (key: string, methods: string[], title: string, description: string): ServiceBroker.ServiceInfo => ({
  id: key,
  key,
  host: 'local',
  lifecycle: 'space',
  kind: 'contract',
  metadata: { title, description },
  methods,
  properties: [],
  events: [],
  requires: [],
  built: false,
  served: true,
  calls: 0,
});

/** Providers of the app's own enabled plugins, as a host lists them. */
export const composerServices: readonly ServiceBroker.ServiceInfo[] = [
  provider('org.dxos.service.geocoder', ['search', 'reverse'], 'Geocoder', 'Places and coordinates, either way round.'),
  provider('org.dxos.service.weather', ['forecast'], 'Weather', 'Forecasts for the places in this space.'),
  provider(
    'org.dxos.service.calendar',
    ['listEvents', 'createEvent'],
    'Calendar',
    'Events in the calendars this space syncs.',
  ),
  provider('org.dxos.service.mailbox', ['search', 'send'], 'Mailbox', 'Search and send mail from a synced mailbox.'),
];

export type MockRegistryOptions = {
  /** Ids of the registries whose catalog does not load. */
  readonly failing?: readonly string[];
  /** How long a search takes. */
  readonly latency?: number;
};

const mockRegistry = (
  id: string,
  name: string,
  listings: readonly ServiceBroker.ServiceInfo[],
  size: ServiceRegistry.Size | undefined,
  { failing = [], latency = 0 }: MockRegistryOptions,
  credential?: string,
): ServiceRegistry.ServiceRegistry => {
  const down = failing.includes(id);
  const error = new ServiceRegistry.ServiceRegistryError({ message: `The ${name} catalog did not answer.` });
  return {
    id,
    name,
    ...(credential !== undefined ? { credential } : {}),
    ...(size !== undefined ? { size: down ? Effect.fail(error) : Effect.succeed(size) } : {}),
    search: (request) =>
      down
        ? Effect.fail(error)
        : Effect.sleep(latency).pipe(
            Effect.as(
              listings
                .filter((info) => request.key === undefined || info.key === request.key)
                .filter((info) => ServiceRegistry.matches(request.text, [info.key, JSON.stringify(info.metadata)]))
                .slice(0, ServiceRegistry.limitOf(request)),
            ),
          ),
    resolve: (info) => Effect.succeed(ServiceRegistry.client(info, () => Effect.fail('Mock registries run nothing.'))),
  };
};

/** The registries Composer contributes, with listings and sizes modelled on the real ones, and no network. */
export const mockRegistries = (options: MockRegistryOptions = {}): RegistrySource[] => [
  {
    registry: mockRegistry(APIS_GURU, 'APIs.guru', apisGuru, { count: 2_529, exact: true }, options),
    plugin: { name: 'APIs.guru', icon: 'ph--brackets-curly--regular', hue: 'sky' },
  },
  {
    // The MCP registry pages through its servers and states no total.
    registry: mockRegistry(MCP, 'MCP Registry', mcp, undefined, options),
    plugin: { name: 'Model Context Protocol', icon: 'ph--plugs-connected--regular', hue: 'violet' },
  },
  {
    // Apify is the one registry that reads a token from the space when it calls.
    registry: mockRegistry(APIFY, 'Apify Store', apify, { count: 18_342, exact: true }, options, APIFY),
    // Apify's own manifest names `ph--spider--regular`, which the Phosphor set lacks.
    plugin: { name: 'Apify', icon: 'ph--storefront--regular', hue: 'green' },
  },
];

export type MockBrokerOptions = {
  /** `AccessToken` sources the space holds a token for. */
  readonly tokens?: readonly string[];
};

/**
 * A broker over the given registries and {@link composerServices}, resolving the space's credentials from `tokens`, as
 * the process manager's broker composes its host's providers and every contributed registry.
 */
export const mockBroker = (
  sources: readonly RegistrySource[],
  { tokens = [] }: MockBrokerOptions = {},
): ServiceBroker.ServiceBroker =>
  ServiceBroker.compose(
    ServiceBroker.succeed(Credential.CredentialsService, () =>
      Effect.succeed({
        queryCredentials: async ({ service }) =>
          tokens.filter((source) => source === service).map((source) => ({ service: source, apiKey: 'token' })),
        getCredential: async ({ service }) => {
          if (service === undefined || !tokens.includes(service)) {
            throw new Error(`No credential for ${service}.`);
          }
          return { service, apiKey: 'token' };
        },
      }),
    ),
    ServiceBroker.make((tag) => Effect.fail(new ServiceBroker.ServiceNotAvailableError(String(tag.key))), {
      services: { get: Effect.succeed(composerServices), changes: Stream.make(composerServices) },
    }),
    ServiceBroker.fromRegistries(sources.map(({ registry }) => registry)),
  );
