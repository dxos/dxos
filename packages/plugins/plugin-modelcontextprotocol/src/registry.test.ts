//
// Copyright 2026 DXOS.org
//

import { describe, expect, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';

import { MAX_COUNT_PAGES } from './constants.ts';
import { make, parseEntries } from './registry.ts';
import { readMessages } from './services/mcp-client.ts';
import { type Transport } from './services/transport.ts';
import page from './testing/servers-weather.json';

const json = (body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json', ...headers } });

const sse = (body: unknown) =>
  new Response(`event: message\ndata: ${JSON.stringify(body)}\n\n`, {
    headers: { 'content-type': 'text/event-stream' },
  });

const TOOLS = [
  {
    name: 'geocode_place',
    description: 'Resolve a place name to latitude and longitude.',
    inputSchema: {
      type: 'object',
      properties: { name: { type: 'string' }, count: { type: 'integer' } },
      required: ['name'],
    },
  },
  { name: 'current_weather', inputSchema: { type: 'object', properties: { latitude: {}, longitude: {} } } },
];

/**
 * A server that, like a strict one, lists its tools only after `notifications/initialized` on the session it
 * opened, and answers `tools/list` as an event stream.
 */
const weatherServer = () => {
  const initialized = new Set<string>();
  const calls: unknown[] = [];
  const handle = (body: Record<string, unknown>, session: string | null): Response => {
    switch (body.method) {
      case 'initialize':
        return json(
          { jsonrpc: '2.0', id: body.id, result: { protocolVersion: '2025-06-18' } },
          { 'mcp-session-id': 's-1' },
        );
      case 'notifications/initialized':
        initialized.add(session ?? '');
        return new Response(null, { status: 202 });
      case 'tools/list':
        return sse({ jsonrpc: '2.0', id: body.id, result: initialized.has(session ?? '') ? { tools: TOOLS } : {} });
      case 'tools/call': {
        calls.push(body.params);
        const params = typeof body.params === 'object' && body.params !== null ? body.params : {};
        const name = 'name' in params ? params.name : undefined;
        return name === 'geocode_place'
          ? json({ jsonrpc: '2.0', id: body.id, result: { content: [{ type: 'text', text: '{"latitude":48.4}' }] } })
          : name === 'current_weather'
            ? json({
                jsonrpc: '2.0',
                id: body.id,
                result: { content: [{ type: 'text', text: 'ignored' }], structuredContent: { temperature: 7 } },
              })
            : json({
                jsonrpc: '2.0',
                id: body.id,
                result: { isError: true, content: [{ type: 'text', text: 'no such tool' }] },
              });
      }
      default:
        return json({ jsonrpc: '2.0', id: body.id, error: { code: -32601, message: 'unknown method' } });
    }
  };
  return { calls, handle };
};

const stub = (options: { readonly pages?: (cursor: string | null) => unknown } = {}) => {
  const server = weatherServer();
  const registryRequests: URL[] = [];
  const transport: Transport = async (url, init) => {
    if (url.host === 'registry.modelcontextprotocol.io') {
      registryRequests.push(url);
      return json(options.pages ? options.pages(url.searchParams.get('cursor')) : { ...page, metadata: { count: 6 } });
    }
    if (url.toString() === 'https://demo-weather.sidetrip.ai/mcp' && typeof init.body === 'string') {
      return server.handle(JSON.parse(init.body), new Headers(init.headers).get('mcp-session-id'));
    }
    throw new Error(`unreachable: ${url}`);
  };
  return { server, registryRequests, transport };
};

describe('ModelContextProtocol registry', () => {
  it('keeps the latest, active, keyless entry of each server', () => {
    expect(parseEntries(page.servers).map((entry) => entry.name)).toEqual([
      'ai.precip/weather',
      'ai.sidetrip.connect/weather',
    ]);
  });

  it('reads JSON and event-stream answers', () => {
    expect(readMessages('application/json', '{"id":1}')).toEqual([{ id: 1 }]);
    expect(readMessages('text/event-stream', 'event: message\ndata: {"id":1}\n\ndata: {"id":2}\n\n')).toEqual([
      { id: 1 },
      { id: 2 },
    ]);
    expect(readMessages('application/json', '')).toEqual([]);
  });

  it.effect('lists each hit with its tools after the full handshake, and keeps one that does not answer', () =>
    Effect.gen(function* () {
      const { registryRequests, transport } = stub();
      const registry = make({ transport });
      const hits = yield* registry.search({ text: 'weather' }, {});
      expect(registryRequests[0].searchParams.get('version')).toEqual('latest');
      expect(hits.map((hit) => hit.key)).toEqual([
        'registry.modelcontextprotocol.io/ai.precip/weather',
        'registry.modelcontextprotocol.io/ai.sidetrip.connect/weather',
      ]);
      const [precip, sidetrip] = hits;
      expect(precip.methods).toEqual([]);
      expect(sidetrip.methods).toEqual(['geocode_place', 'current_weather']);
      expect(sidetrip.metadata).toMatchObject({
        title: 'Sidetrip Weather',
        source: 'registry.modelcontextprotocol.io',
        url: 'https://demo-weather.sidetrip.ai/mcp',
        server: 'ai.sidetrip.connect/weather',
        website: 'https://connect.sidetrip.ai/demos?utm_source=mcp-registry',
        trust: 'untrusted',
        tools: { geocode_place: { parameters: ['name', 'count'], required: ['name'] } },
      });
    }),
  );

  it.effect('matches every word, asking the registry for the longest, and finds a server by key', () =>
    Effect.gen(function* () {
      const { registryRequests, transport } = stub();
      const registry = make({ transport });
      expect((yield* registry.search({ text: 'weather sidetrip' }, {})).map((hit) => hit.key)).toEqual([
        'registry.modelcontextprotocol.io/ai.sidetrip.connect/weather',
      ]);
      expect(registryRequests[0].searchParams.get('search')).toEqual('sidetrip');
      const [byKey] = yield* registry.search({ key: 'registry.modelcontextprotocol.io/ai.precip/weather' }, {});
      expect(byKey.key).toEqual('registry.modelcontextprotocol.io/ai.precip/weather');
      expect(yield* registry.search({ text: 'weather', limit: 1 }, {})).toHaveLength(1);
    }),
  );

  it.effect('calls a tool, returning structured content, else the text parsed as JSON', () =>
    Effect.gen(function* () {
      const { server, transport } = stub();
      const registry = make({ transport });
      const [, sidetrip] = yield* registry.search({ text: 'weather' }, {});
      yield* Effect.scoped(
        Effect.gen(function* () {
          const client = yield* registry.resolve(sidetrip, {});
          expect(yield* client.geocode_place({ name: 'Victoria' })).toEqual({ latitude: 48.4 });
          expect(yield* client.current_weather({ latitude: 48.4, longitude: -123.4 })).toEqual({ temperature: 7 });
        }),
      );
      expect(server.calls).toEqual([
        { name: 'geocode_place', arguments: { name: 'Victoria' } },
        { name: 'current_weather', arguments: { latitude: 48.4, longitude: -123.4 } },
      ]);
    }),
  );

  it.effect('fails a call the tool reports as an error', () =>
    Effect.gen(function* () {
      const { transport } = stub();
      const registry = make({ transport });
      const [, sidetrip] = yield* registry.search({ text: 'weather' }, {});
      const client = yield* Effect.scoped(registry.resolve({ ...sidetrip, methods: ['missing_tool'] }, {}));
      const exit = yield* Effect.exit(client.missing_tool({}));
      expect(Exit.isFailure(exit) && String(exit.cause)).toContain('no such tool');
    }),
  );

  it.effect('counts the latest active servers page by page, and caches the count', () =>
    Effect.gen(function* () {
      const { registryRequests, transport } = stub({
        pages: (cursor) => (cursor === null ? page : { servers: page.servers.slice(0, 2), metadata: { count: 2 } }),
      });
      const registry = make({ transport });
      // Four current entries on the first page (the old version and the deleted one are not), two on the last.
      expect(yield* registry.size).toEqual({ count: 6, exact: true });
      expect(yield* registry.size).toEqual({ count: 6, exact: true });
      expect(registryRequests).toHaveLength(2);
    }),
  );

  it.effect('states a lower bound when the count reaches its page cap', () =>
    Effect.gen(function* () {
      const { transport } = stub({ pages: () => page });
      const registry = make({ transport });
      expect(yield* registry.size).toEqual({ count: 4 * MAX_COUNT_PAGES, exact: false });
    }),
  );
});
