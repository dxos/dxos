//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import type * as Schema from 'effect/Schema';

import * as ServiceBroker from '@dxos/compute/ServiceBroker';
import * as ServiceRegistry from '@dxos/compute/ServiceRegistry';

import {
  CALL_TIMEOUT,
  LIST_TIMEOUT,
  LIST_URL,
  MAX_DESCRIBED_OPERATIONS,
  MAX_DESCRIPTION,
  REGISTRY_ID,
  SPEC_CACHE_SIZE,
  SPEC_TIMEOUT,
} from './constants.ts';
import * as OpenApi from './services/openapi.ts';
import {
  RequestError,
  type Transport,
  defaultTransport,
  getJson,
  isRecord,
  send,
  stringOf,
} from './services/transport.ts';

/** One API of the directory, at its preferred version. */
export type Entry = {
  /** The directory's id, e.g. `gov.bc.ca:geocoder`. */
  readonly id: string;
  readonly version: string;
  readonly title: string;
  readonly description: string;
  readonly categories: readonly string[];
  readonly provider?: string;
  readonly specUrl: string;
  readonly docs?: string;
};

/** A definition read for a listing: where the API answers and how to call each operation. */
type Definition = {
  readonly entry: Entry;
  readonly baseUrl?: string;
  readonly auth: OpenApi.Auth;
  readonly operations: readonly OpenApi.Operation[];
};

/** The directory's entries, each at its preferred version; an entry with no definition URL is left out. */
export const parseList = (list: unknown): Entry[] =>
  isRecord(list)
    ? Object.entries(list).flatMap(([id, api]): Entry[] => {
        if (!isRecord(api) || !isRecord(api.versions)) {
          return [];
        }
        const version = stringOf(api.preferred) ?? Object.keys(api.versions).at(-1);
        const listed = version ? api.versions[version] : undefined;
        if (!version || !isRecord(listed)) {
          return [];
        }
        const specUrl = stringOf(listed.openapiUrl) ?? stringOf(listed.swaggerUrl);
        if (!specUrl) {
          return [];
        }
        const info = isRecord(listed.info) ? listed.info : {};
        const categories = Array.isArray(info['x-apisguru-categories'])
          ? info['x-apisguru-categories'].filter((category) => typeof category === 'string')
          : [];
        const docs = isRecord(listed.externalDocs) ? stringOf(listed.externalDocs.url) : undefined;
        const provider = stringOf(info['x-providerName']);
        return [
          {
            id,
            version,
            title: stringOf(info.title) ?? id,
            description: stringOf(info.description) ?? '',
            categories,
            specUrl,
            ...(provider ? { provider } : {}),
            ...(docs ? { docs } : {}),
          },
        ];
      })
    : [];

/** How well an entry matches the words: a hit in its id or title counts above one only in its description. */
const score = (entry: Entry, text: string): number =>
  ServiceRegistry.matches(text, [entry.id, entry.title, ...entry.categories])
    ? 2
    : ServiceRegistry.matches(text, [entry.id, entry.title, entry.description, ...entry.categories])
      ? 1
      : 0;

const toListing = ({ entry, baseUrl, auth, operations }: Definition): ServiceBroker.ServiceInfo =>
  ServiceRegistry.listing({
    registry: REGISTRY_ID,
    name: entry.id,
    version: entry.version,
    methods: operations.map((operation) => operation.name),
    metadata: {
      title: entry.title,
      description: entry.description.slice(0, MAX_DESCRIPTION),
      source: REGISTRY_ID,
      categories: [...entry.categories],
      url: baseUrl,
      auth,
      provider: entry.provider,
      docs: entry.docs,
      spec: entry.specUrl,
      operations: Object.fromEntries(
        operations.slice(0, MAX_DESCRIBED_OPERATIONS).map((operation): [string, Schema.Json] => [
          operation.name,
          {
            operation: operation.operation,
            request: `${operation.method.toUpperCase()} ${operation.path}`,
            ...(operation.summary ? { summary: operation.summary } : {}),
            parameters: [
              ...operation.parameters.map((parameter) => parameter.name),
              ...(operation.body ? ['body'] : []),
            ],
            required: operation.parameters.filter((parameter) => parameter.required).map((parameter) => parameter.name),
          },
        ]),
      ),
    },
  });

/** Reads an answer as JSON when it says it is JSON, else as text. */
const readResult = (response: Response): Promise<Schema.Json> =>
  response.text().then((text): Schema.Json => {
    if (/json/i.test(response.headers.get('content-type') ?? '')) {
      try {
        const parsed: Schema.Json = JSON.parse(text);
        return parsed;
      } catch {
        return text;
      }
    }
    return text;
  });

export type Options = {
  readonly transport?: Transport;
};

/**
 * The APIs.guru directory as a {@link ServiceRegistry.ServiceRegistry}. The directory is read once per registry, and
 * a search reads the definition of each hit to list its operations.
 */
export const make = ({ transport = defaultTransport }: Options = {}): ServiceRegistry.ServiceRegistry => {
  const list = ServiceRegistry.cached(
    getJson(transport, new URL(LIST_URL), LIST_TIMEOUT).pipe(
      Effect.map(parseList),
      Effect.mapError(
        (cause) =>
          new ServiceRegistry.ServiceRegistryError({ message: 'The APIs.guru directory did not load.', cause }),
      ),
    ),
  );

  // Oldest first, so the first key is the one to evict.
  const definitions = new Map<string, Definition>();
  const definition = (entry: Entry): Effect.Effect<Definition, RequestError> => {
    const known = definitions.get(entry.id);
    if (known) {
      return Effect.succeed(known);
    }
    return getJson(transport, new URL(entry.specUrl), SPEC_TIMEOUT).pipe(
      Effect.flatMap((spec) =>
        isRecord(spec)
          ? Effect.succeed({
              entry,
              baseUrl: OpenApi.baseUrl(spec),
              auth: OpenApi.auth(spec),
              operations: OpenApi.operations(spec),
            })
          : Effect.fail(new RequestError({ message: `The definition of ${entry.id} is not an object.` })),
      ),
      Effect.tap((read) =>
        Effect.sync(() => {
          definitions.set(entry.id, read);
          const [oldest] = definitions.keys();
          if (definitions.size > SPEC_CACHE_SIZE && oldest !== undefined) {
            definitions.delete(oldest);
          }
        }),
      ),
    );
  };

  const search: ServiceRegistry.ServiceRegistry['search'] = (request) =>
    Effect.gen(function* () {
      const entries = yield* list;
      const limit = ServiceRegistry.limitOf(request);
      const name = request.key === undefined ? undefined : ServiceRegistry.nameOf(REGISTRY_ID, request.key);
      if (request.key !== undefined && name === undefined) {
        return [];
      }
      const candidates = entries
        .filter((entry) => name === undefined || entry.id === name)
        .map((entry) => ({ entry, score: score(entry, request.text ?? '') }))
        .filter((candidate) => candidate.score > 0)
        // Stable, so equal scores keep the directory's order.
        .sort((left, right) => right.score - left.score)
        .map((candidate) => candidate.entry);

      // A hit whose definition does not load is dropped and the next candidate read in its place.
      const hits: Definition[] = [];
      let next = 0;
      while (hits.length < limit && next < candidates.length) {
        const batch = candidates.slice(next, next + (limit - hits.length));
        next += batch.length;
        const read = yield* Effect.forEach(batch, (entry) => Effect.option(definition(entry)), {
          concurrency: 'unbounded',
        });
        hits.push(...read.flatMap((option) => (option._tag === 'Some' ? [option.value] : [])));
      }
      return hits.map(toListing);
    });

  const resolve: ServiceRegistry.ServiceRegistry['resolve'] = (info) =>
    Effect.gen(function* () {
      const name = ServiceRegistry.nameOf(REGISTRY_ID, info.key);
      const entries = yield* Effect.orElseSucceed(list, (): Entry[] => []);
      const entry = entries.find((candidate) => candidate.id === name);
      const read = entry ? yield* Effect.option(definition(entry)) : undefined;
      if (!read || read._tag === 'None') {
        return yield* Effect.fail(new ServiceBroker.ServiceNotAvailableError(info.key));
      }
      const { baseUrl, operations } = read.value;
      return ServiceRegistry.client(info, (method, payload) =>
        Effect.gen(function* () {
          const operation = operations.find((candidate) => candidate.name === method);
          if (!operation) {
            return yield* Effect.fail(`${info.key} has no operation ${method}.`);
          }
          if (!baseUrl) {
            return yield* Effect.fail(`The definition of ${info.key} names no server to call.`);
          }
          const fields = payload === null || payload === undefined ? {} : payload;
          if (!isRecord(fields)) {
            return yield* Effect.fail(`${method} takes an object of parameters by name.`);
          }
          const request = OpenApi.toRequest(baseUrl, operation, fields);
          if (OpenApi.isProblem(request)) {
            const accepted = [
              ...operation.parameters.map((parameter) => parameter.name),
              ...(operation.body ? ['body'] : []),
            ];
            return yield* Effect.fail(
              [
                request.missing.length > 0 ? `missing required ${request.missing.join(', ')}` : undefined,
                request.unknown.length > 0 ? `unknown ${request.unknown.join(', ')}` : undefined,
              ]
                .filter(Boolean)
                .join('; ') + ` (accepts: ${accepted.join(', ') || 'nothing'}).`,
            );
          }
          const response = yield* send(transport, request.url, request.init, CALL_TIMEOUT);
          const result = yield* Effect.tryPromise(() => readResult(response));
          if (!response.ok) {
            return yield* Effect.fail(
              `${request.url.host} answered ${response.status}: ${(typeof result === 'string' ? result : JSON.stringify(result)).slice(0, 500)}`,
            );
          }
          return result;
        }),
      );
    });

  return {
    id: REGISTRY_ID,
    name: 'APIs.guru',
    size: Effect.map(list, (entries) => ({ count: entries.length, exact: true })),
    search,
    resolve,
  };
};
