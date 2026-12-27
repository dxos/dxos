//
// Copyright 2026 DXOS.org
//

import { describe, expect, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';

import * as ServiceRegistry from '@dxos/compute/ServiceRegistry';
import { Filter } from '@dxos/echo';
import { filterMatchValue } from '@dxos/echo/internal';

import { LIST_URL } from './constants.ts';
import { make } from './registry.ts';
import * as OpenApi from './services/openapi.ts';
import { type Transport } from './services/transport.ts';
import canadaHolidays from './testing/canada-holidays.ca.json';
import exchangeRate from './testing/exchangerate-api.com.json';
import list from './testing/list.json';
import petstore from './testing/petstore-swagger2.json';

const SPECS: Record<string, unknown> = {
  'https://api.apis.guru/v2/specs/canada-holidays.ca/1.8.0/openapi.json': canadaHolidays,
  'https://api.apis.guru/v2/specs/exchangerate-api.com/4/openapi.json': exchangeRate,
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/** The directory and its definitions as recorded; any other URL answers 404, as an unreachable definition would. */
const stub = (answer: (url: URL, init: RequestInit) => Response | undefined = () => undefined) => {
  const sent: { readonly url: string; readonly init: RequestInit }[] = [];
  const transport: Transport = async (url, init) => {
    sent.push({ url: url.toString(), init });
    if (url.toString() === LIST_URL) {
      return json(list);
    }
    const spec = SPECS[url.toString()];
    return spec ? json(spec) : (answer(url, init) ?? new Response('not found', { status: 404 }));
  };
  return { sent, transport };
};

describe('ApisGuru registry', () => {
  it.effect('counts the directory, reading it once', () =>
    Effect.gen(function* () {
      const { sent, transport } = stub();
      const registry = make({ transport });
      expect(yield* ServiceRegistry.sizeOf(registry)).toEqual({ count: 5, exact: true });
      yield* registry.search({ text: 'holidays' }, {});
      expect(sent.filter((request) => request.url === LIST_URL)).toHaveLength(1);
    }),
  );

  it.effect('lists the operations of each hit and drops one whose definition fails', () =>
    Effect.gen(function* () {
      const { transport } = stub();
      const registry = make({ transport });
      // The geocoder's definition is not recorded, so it answers 404 and drops out.
      const hits = yield* registry.search({ text: 'open_data' }, {});
      expect(hits.map((hit) => hit.key)).toEqual(['apis.guru/canada-holidays.ca']);
      const [holidays] = hits;
      expect(holidays.methods).toEqual(['province']);
      expect(holidays.host).toEqual('apis.guru');
      expect(holidays.metadata).toMatchObject({
        title: 'Canada Holidays API',
        source: 'apis.guru',
        categories: ['open_data'],
        url: 'https://canada-holidays.ca',
        auth: 'none',
      });
      expect(filterMatchValue(Filter.props({ auth: 'none' }).ast, holidays.metadata)).toBe(true);
    }),
  );

  it.effect('matches every word, honours the limit, and finds a listing by key', () =>
    Effect.gen(function* () {
      const { transport } = stub();
      const registry = make({ transport });
      expect(yield* registry.search({ text: 'EXCHANGE rates' }, {})).toHaveLength(1);
      expect(yield* registry.search({ text: 'exchange holidays' }, {})).toHaveLength(0);
      expect(yield* registry.search({ text: '', limit: 1 }, {})).toHaveLength(1);
      const [byKey] = yield* registry.search({ key: 'apis.guru/exchangerate-api.com' }, {});
      expect(byKey.methods).toEqual(['getLatest']);
      expect(byKey.metadata).toMatchObject({
        operations: {
          getLatest: { operation: 'GET /latest/{base_currency}', request: 'GET /latest/{base_currency}' },
        },
      });
      expect(yield* registry.search({ key: 'other/exchangerate-api.com' }, {})).toHaveLength(0);
    }),
  );

  it.effect('calls an operation with its parameters by name', () =>
    Effect.gen(function* () {
      const { sent, transport } = stub((url) =>
        url.host === 'canada-holidays.ca' ? json({ province: { id: 'BC' } }) : undefined,
      );
      const registry = make({ transport });
      const [holidays] = yield* registry.search({ text: 'canada holidays' }, {});
      const client = yield* Effect.scoped(registry.resolve(holidays, {}));
      expect(yield* client.province({ provinceId: 'BC', year: 2026 })).toEqual({ province: { id: 'BC' } });
      expect(sent.at(-1)?.url).toEqual('https://canada-holidays.ca/api/v1/provinces/BC?year=2026');

      const missing = yield* Effect.exit(client.province({ year: 2026 }));
      expect(Exit.isFailure(missing) && String(missing.cause)).toContain('missing required provinceId');
      const unknown = yield* Effect.exit(client.province({ provinceId: 'BC', colour: 'red' }));
      expect(Exit.isFailure(unknown) && String(unknown.cause)).toContain('unknown colour');
    }),
  );

  it.effect('fails a call the API refuses with its status', () =>
    Effect.gen(function* () {
      const { transport } = stub((url) =>
        url.host === 'api.exchangerate-api.com' ? json({ error: 'nope' }, 500) : undefined,
      );
      const registry = make({ transport });
      const [rates] = yield* registry.search({ text: 'exchangerate' }, {});
      const client = yield* Effect.scoped(registry.resolve(rates, {}));
      const exit = yield* Effect.exit(client.getLatest({ base_currency: 'USD' }));
      expect(Exit.isFailure(exit) && String(exit.cause)).toContain('answered 500');
    }),
  );
});

describe('OpenApi', () => {
  it('reads a Swagger 2 definition: base URL, auth, $ref parameters and a body', () => {
    expect(OpenApi.baseUrl(petstore)).toEqual('https://petstore.example.com/v2');
    expect(OpenApi.auth(petstore)).toEqual('apiKey');
    const [getPet, addPet] = OpenApi.operations(petstore);
    expect(getPet).toMatchObject({ name: 'getPetById', parameters: [{ name: 'petId', in: 'path', required: true }] });
    expect(addPet).toMatchObject({ name: 'postPet', operation: 'POST /pet', body: true, parameters: [] });
    const request = OpenApi.toRequest('https://petstore.example.com/v2', addPet, { body: { name: 'Rex' } });
    expect(OpenApi.isProblem(request)).toBe(false);
    if (!OpenApi.isProblem(request)) {
      expect(request.url.toString()).toEqual('https://petstore.example.com/v2/pet');
      expect(request.init.method).toEqual('POST');
      expect(request.init.body).toEqual('{"name":"Rex"}');
    }
  });

  it('names every operation in lowerCamelCase, from its id or else its method and path', () => {
    const ids = OpenApi.operations({
      paths: {
        '/addresses.{outputFormat}': { get: {} },
        '/occupants/near.{outputFormat}': { get: {} },
        '/latest/{base_currency}': { get: {} },
        '/latest': { get: {} },
        '/provinces/{provinceId}': { get: { operationId: 'Province' } },
        '/v2/provinces/{provinceId}': { get: { operationId: 'Province' } },
        '/items': { get: { operationId: 'list_items' }, post: { operationId: 'list-items' } },
      },
    }).map(({ name, operation }) => [name, operation]);
    expect(ids).toEqual([
      ['getAddresses', 'GET /addresses.{outputFormat}'],
      ['getOccupantsNear', 'GET /occupants/near.{outputFormat}'],
      ['getLatest', 'GET /latest/{base_currency}'],
      ['getLatest2', 'GET /latest'],
      ['province', 'Province'],
      ['getV2Provinces', 'Province'],
      ['listItems', 'list_items'],
      ['postItems', 'list-items'],
    ]);
  });

  it('joins parameters to a query fixed in the path', () => {
    const [operation] = OpenApi.operations({
      paths: {
        '/alerts?lat={lat}': {
          get: {
            parameters: [
              { name: 'lat', in: 'path' },
              { name: 'key', in: 'query' },
            ],
          },
        },
      },
    });
    const request = OpenApi.toRequest('https://api.example.com', operation, { lat: 1, key: 'k' });
    expect(OpenApi.isProblem(request) ? undefined : request.url.toString()).toEqual(
      'https://api.example.com/alerts?lat=1&key=k',
    );
  });

  it('fills server variables and reads optional security as none', () => {
    const spec = {
      openapi: '3.0.0',
      servers: [{ url: 'https://{region}.example.com/api/', variables: { region: { default: 'eu' } } }],
      components: { securitySchemes: { oauth: { type: 'oauth2' } } },
      security: [{}],
      paths: {},
    };
    expect(OpenApi.baseUrl(spec)).toEqual('https://eu.example.com/api');
    expect(OpenApi.auth(spec)).toEqual('none');
    expect(OpenApi.auth({ ...spec, security: [{ oauth: [] }] })).toEqual('oauth2');
  });
});
