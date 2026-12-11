//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import type * as Schema from 'effect/Schema';

import * as Budget from '@dxos/compute/Budget';
import * as Service from '@dxos/compute/Service';
import * as ServiceBroker from '@dxos/compute/ServiceBroker';
import * as ServiceRegistry from '@dxos/compute/ServiceRegistry';

import {
  APIFY_API_URL,
  APIFY_SOURCE,
  MAX_DESCRIPTION,
  PAGE_SIZE,
  REGISTRY_ID,
  RUN_METHOD,
  RUN_TIMEOUT,
  STORE_TIMEOUT,
} from './constants.ts';
import * as Pricing from './pricing.ts';
import { type Transport, defaultTransport, getJson, isRecord, readJson, send, stringOf } from './services/transport.ts';

/** An actor of the store, as a listing names it. */
export type Actor = {
  readonly username: string;
  readonly name: string;
  readonly title: string;
  readonly description: string;
  readonly categories: readonly string[];
  readonly url: string;
  readonly pricing: Pricing.Pricing;
  readonly users?: number;
  readonly rating?: number;
};

/** Reads the Apify access token stored in the space a call runs in, or `undefined` when there is none. */
export type TokenSource = (context: ServiceBroker.ResolutionContext) => Effect.Effect<string | undefined, unknown>;

type StorePage = { readonly total?: number; readonly items: readonly unknown[] };

const readStore = (answer: unknown): StorePage => {
  const data = isRecord(answer) && isRecord(answer.data) ? answer.data : {};
  const total = typeof data.total === 'number' ? data.total : undefined;
  return { items: Array.isArray(data.items) ? data.items : [], ...(total !== undefined ? { total } : {}) };
};

export const parseActors = (items: readonly unknown[]): Actor[] =>
  items.flatMap((item): Actor[] => {
    if (!isRecord(item)) {
      return [];
    }
    const username = stringOf(item.username);
    const name = stringOf(item.name);
    if (!username || !name) {
      return [];
    }
    const stats = isRecord(item.stats) ? item.stats : {};
    const users = typeof stats.totalUsers === 'number' ? stats.totalUsers : undefined;
    const rating = typeof stats.actorReviewRating === 'number' ? stats.actorReviewRating : undefined;
    return [
      {
        username,
        name,
        title: stringOf(item.title) ?? name,
        description: stringOf(item.description) ?? '',
        categories: Array.isArray(item.categories)
          ? item.categories.filter((category) => typeof category === 'string')
          : [],
        url: stringOf(item.url) ?? `https://apify.com/${username}/${name}`,
        pricing: Pricing.normalize(item.currentPricingInfo),
        ...(users !== undefined ? { users } : {}),
        ...(rating !== undefined ? { rating } : {}),
      },
    ];
  });

const toListing = (actor: Actor): ServiceBroker.ServiceInfo =>
  ServiceRegistry.listing({
    registry: REGISTRY_ID,
    name: `${actor.username}/${actor.name}`,
    methods: [RUN_METHOD],
    metadata: {
      title: actor.title,
      description: actor.description.slice(0, MAX_DESCRIPTION),
      source: REGISTRY_ID,
      categories: [...actor.categories],
      url: actor.url,
      auth: 'apiKey',
      author: actor.username,
      pricing: Pricing.toJson(actor.pricing),
      // Flat, so a filter compares actors by price with no nested match.
      pricingModel: actor.pricing.model,
      priceUsd: Pricing.headlinePrice(actor.pricing),
      users: actor.users,
      rating: actor.rating,
    },
  });

const storeUrl = (options: { readonly search?: string; readonly limit: number }): URL => {
  const url = new URL(`${APIFY_API_URL}/store`);
  url.searchParams.set('limit', String(options.limit));
  if (options.search) {
    url.searchParams.set('search', options.search);
  }
  return url;
};

/** The body as JSON; `undefined` for one that is not, such as a proxy's HTML error page. */
const parseJson = (text: string): Schema.Json | undefined => {
  try {
    const parsed: Schema.Json = text === '' ? null : JSON.parse(text);
    return parsed;
  } catch {
    return undefined;
  }
};

/** The error a run reports, Apify's own message where it gave one. */
const runFailure = (status: number, body: unknown): string => {
  const error = isRecord(body) && isRecord(body.error) ? body.error : undefined;
  const message = error ? stringOf(error.message) : undefined;
  return `Apify answered ${status}${message ? `: ${message}` : '.'}`;
};

export const MISSING_TOKEN = `Add an Apify access token to this space (an AccessToken with source '${APIFY_SOURCE}') to run Apify actors.`;

export type Options = {
  readonly transport?: Transport;
  readonly token: TokenSource;
};

/**
 * The Apify Store as a {@link ServiceRegistry.ServiceRegistry}: one listing per actor, with a single `run` method
 * billed to the Apify account whose token the calling space holds.
 */
const numberOf = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) ? value : 0);

/**
 * What a finished run cost, in USD: the most of its stated usage, its charged events at their prices, and its primary
 * event's price per dataset item. Usage and event counts trail the run's end by seconds, so at that moment they may
 * hold only the start fee, while each item answered was charged as the primary event.
 */
export const runCost = (run: unknown, items: number): number | undefined => {
  if (!isRecord(run)) {
    return undefined;
  }
  const pricing = isRecord(run.pricingInfo) ? run.pricingInfo.pricingPerEvent : undefined;
  const events = isRecord(pricing) && isRecord(pricing.actorChargeEvents) ? pricing.actorChargeEvents : {};
  const counts = isRecord(run.chargedEventCounts) ? run.chargedEventCounts : {};
  let charged = 0;
  let perItem = 0;
  for (const [name, event] of Object.entries(events)) {
    if (isRecord(event)) {
      charged += numberOf(counts[name]) * numberOf(event.eventPriceUsd);
      if (event.isPrimaryEvent === true) {
        perItem = numberOf(event.eventPriceUsd);
      }
    }
  }
  const usage = typeof run.usageTotalUsd === 'number' ? run.usageTotalUsd : undefined;
  if (usage === undefined && charged === 0) {
    return undefined;
  }
  return Math.max(usage ?? 0, charged, perItem * items);
};

export const make = ({ transport = defaultTransport, token }: Options): ServiceRegistry.ServiceRegistry => {
  const registryError = (cause: unknown) =>
    new ServiceRegistry.ServiceRegistryError({ message: 'The Apify Store did not answer.', cause });

  const store = (options: { readonly search?: string; readonly limit: number }) =>
    getJson(transport, storeUrl(options), STORE_TIMEOUT).pipe(Effect.map(readStore), Effect.mapError(registryError));

  const size = Effect.flatMap(store({ limit: 1 }), ({ total }) =>
    total === undefined
      ? Effect.fail(registryError('The store stated no total.'))
      : Effect.succeed({ count: total, exact: true }),
  );

  const search: ServiceRegistry.ServiceRegistry['search'] = (request) =>
    Effect.gen(function* () {
      const limit = Math.min(ServiceRegistry.limitOf(request), PAGE_SIZE);
      if (request.key !== undefined) {
        const name = ServiceRegistry.nameOf(REGISTRY_ID, request.key);
        const [username, actorName] = name?.split('/') ?? [];
        if (!username || !actorName) {
          return [];
        }
        const { items } = yield* store({ search: actorName, limit: PAGE_SIZE });
        return parseActors(items)
          .filter((actor) => actor.username === username && actor.name === actorName)
          .map(toListing);
      }
      const { items } = yield* store({ search: request.text, limit });
      return parseActors(items).slice(0, limit).map(toListing);
    });

  const resolve: ServiceRegistry.ServiceRegistry['resolve'] = (info, context) =>
    Effect.gen(function* () {
      const name = ServiceRegistry.nameOf(REGISTRY_ID, info.key);
      const [username, actorName] = name?.split('/') ?? [];
      if (!username || !actorName) {
        return yield* Effect.fail(new ServiceBroker.ServiceNotAvailableError(info.key));
      }
      const target = new URL(`${APIFY_API_URL}/acts/${username}~${actorName}/run-sync-get-dataset-items`);
      const lastRun = new URL(`${APIFY_API_URL}/acts/${username}~${actorName}/runs/last`);
      /** What the actor's latest run cost, in USD, given the items it answered with. */
      const lastRunCost = (apiKey: string, items: number) =>
        send(transport, lastRun, { method: 'GET', headers: { authorization: `Bearer ${apiKey}` } }, STORE_TIMEOUT).pipe(
          Effect.flatMap((response) => readJson(response, lastRun)),
          Effect.flatMap((body) => {
            const cost = runCost(isRecord(body) ? body.data : undefined, items);
            return cost === undefined ? Effect.fail('The run stated no usage.') : Effect.succeed(cost);
          }),
        );
      return ServiceRegistry.client(info, (_method, payload) =>
        Effect.gen(function* () {
          // Read per call, so a token added after the client was resolved is found.
          const missing = (cause?: unknown) =>
            new Service.CallError({ message: MISSING_TOKEN, cause, context: { key: info.key, member: RUN_METHOD } });
          const apiKey = yield* token(context).pipe(Effect.mapError(missing));
          if (!apiKey) {
            return yield* Effect.fail(missing());
          }
          const response = yield* send(
            transport,
            target,
            {
              method: 'POST',
              headers: { 'authorization': `Bearer ${apiKey}`, 'content-type': 'application/json' },
              body: JSON.stringify(payload ?? {}),
            },
            RUN_TIMEOUT,
          );
          const text = yield* Effect.tryPromise(() => response.text());
          const body = parseJson(text);
          if (!response.ok) {
            return yield* Effect.fail(runFailure(response.status, body));
          }
          if (body === undefined) {
            return yield* Effect.fail(`Unreadable answer from ${target.host}.`);
          }
          // A synchronous run answers with its dataset alone, so what it used is read from the run afterwards.
          yield* lastRunCost(apiKey, Array.isArray(body) ? body.length : 0).pipe(
            Effect.flatMap(Budget.reportCost),
            Effect.ignore,
          );
          return body;
        }),
      );
    });

  return { id: REGISTRY_ID, name: 'Apify', credential: APIFY_SOURCE, size, search, resolve };
};
