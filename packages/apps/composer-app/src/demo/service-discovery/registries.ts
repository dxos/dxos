//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import type * as Schema from 'effect/Schema';

import * as Budget from '@dxos/compute/Budget';
import type * as ServiceBroker from '@dxos/compute/ServiceBroker';
import * as ServiceRegistry from '@dxos/compute/ServiceRegistry';

import { PLACES, forecastOf } from './places.ts';

// The ids of the real registries, so a listing's key reads as it would live; the real plugins must be off.
export const APIS_GURU = 'apis.guru';
export const MCP = 'registry.modelcontextprotocol.io';
export const APIFY = 'apify.com';

export const SCRAPER = 'compass/crawler-google-places';
export const FORECAST = 'open-meteo.com';

/** The scraper's listed price, which is what the mock reports as the run's cost. */
export const SCRAPER_PRICING = { startUsd: 0.007, primaryEventUsd: 0.004 } as const;

const apisGuru = [
  ServiceRegistry.listing({
    registry: APIS_GURU,
    name: FORECAST,
    version: '1.0',
    methods: ['forecast'],
    metadata: {
      title: 'Open-Meteo Weather Forecast',
      description: 'Daily weather forecasts for any coordinate, with no key needed for non-commercial use.',
      source: APIS_GURU,
      categories: ['weather'],
      url: 'https://api.open-meteo.com/v1',
      auth: 'none',
      pricing: { free: true },
    },
  }),
  ServiceRegistry.listing({
    registry: APIS_GURU,
    name: 'weather.gov',
    version: '2.6.0',
    methods: ['getAlertsActive', 'getGridpointForecast'],
    metadata: {
      title: 'National Weather Service API',
      description: 'Forecasts, alerts and observations from the US National Weather Service.',
      source: APIS_GURU,
      categories: ['weather', 'open_data'],
      url: 'https://api.weather.gov',
      auth: 'none',
      pricing: { free: true },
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
      auth: 'none',
      trust: 'untrusted',
    },
  }),
];

const apify = [
  ServiceRegistry.listing({
    registry: APIFY,
    name: SCRAPER,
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
        ...SCRAPER_PRICING,
        events: { 'apify-actor-start': SCRAPER_PRICING.startUsd, 'place-scraped': SCRAPER_PRICING.primaryEventUsd },
      },
      pricingModel: 'PAY_PER_EVENT',
      priceUsd: SCRAPER_PRICING.primaryEventUsd,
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
];

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** What a listing answers with no network: canned results for the two services the demo calls, a refusal for any other. */
export const answer = (
  info: ServiceBroker.ServiceInfo,
  method: string,
  payload: Schema.Json,
  today = new Date(),
): Effect.Effect<Schema.Json, string> => {
  if (info.key === ServiceRegistry.keyOf(APIFY, SCRAPER) && method === 'run') {
    const cap = isRecord(payload) ? payload.maxCrawledPlacesPerSearch : undefined;
    const places = PLACES.slice(0, typeof cap === 'number' && cap > 0 ? cap : PLACES.length);
    // An actor's answer is a plain list, so its cost goes to the meter beside it, as the real Apify registry does.
    return Budget.reportCost(SCRAPER_PRICING.startUsd + SCRAPER_PRICING.primaryEventUsd * places.length).pipe(
      Effect.as(places.map((place) => ({ ...place }))),
    );
  }
  if (info.key === ServiceRegistry.keyOf(APIS_GURU, FORECAST) && method === 'forecast') {
    return Effect.succeed({ days: forecastOf(today).map((day) => ({ ...day })) });
  }
  return Effect.fail(`${info.key} is a mock listing; only ${SCRAPER} and ${FORECAST} answer.`);
};

const mockRegistry = (
  id: string,
  name: string,
  listings: readonly ServiceBroker.ServiceInfo[],
  size?: ServiceRegistry.Size,
): ServiceRegistry.ServiceRegistry => ({
  id,
  name,
  ...(size !== undefined ? { size: Effect.succeed(size) } : {}),
  search: (request) =>
    Effect.succeed(
      listings
        .filter((info) => request.key === undefined || info.key === request.key)
        .filter((info) => ServiceRegistry.matches(request.text, [info.key, JSON.stringify(info.metadata)]))
        .slice(0, ServiceRegistry.limitOf(request)),
    ),
  resolve: (info) => Effect.succeed(ServiceRegistry.client(info, (method, payload) => answer(info, method, payload))),
});

/** The three registries of the demo, sized as the real ones state, answering from canned data. */
export const registries = (): ServiceRegistry.ServiceRegistry[] => [
  mockRegistry(APIS_GURU, 'APIs.guru (mock)', apisGuru, { count: 2_529, exact: true }),
  // The MCP registry pages through its servers and states no total.
  mockRegistry(MCP, 'MCP Registry (mock)', mcp),
  mockRegistry(APIFY, 'Apify Store (mock)', apify, { count: 18_342, exact: true }),
];
