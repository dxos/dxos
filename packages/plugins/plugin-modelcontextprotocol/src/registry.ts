//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';
import type * as Schema from 'effect/Schema';

import * as ServiceBroker from '@dxos/compute/ServiceBroker';
import * as ServiceRegistry from '@dxos/compute/ServiceRegistry';

import {
  CALL_TIMEOUT,
  MAX_DESCRIPTION,
  MAX_SEARCH_PAGES,
  OFFICIAL_META,
  PAGE_SIZE,
  PROBE_TIMEOUT,
  REGISTRY_ID,
  REGISTRY_TIMEOUT,
  REGISTRY_URL,
} from './constants.ts';
import * as McpClient from './services/mcp-client.ts';
import { type Transport, defaultTransport, getJson, isRecord, stringOf } from './services/transport.ts';

/** A server of the registry that a session can reach with no key: its latest, active entry. */
export type Entry = {
  readonly name: string;
  readonly title?: string;
  readonly description: string;
  readonly version?: string;
  readonly websiteUrl?: string;
  /** Its keyless streamable-HTTP endpoint. */
  readonly url: string;
};

type Page = { readonly servers: readonly unknown[]; readonly nextCursor?: string };

const readPage = (answer: unknown): Page => {
  const servers = isRecord(answer) && Array.isArray(answer.servers) ? answer.servers : [];
  const metadata = isRecord(answer) && isRecord(answer.metadata) ? answer.metadata : {};
  const nextCursor = stringOf(metadata.nextCursor);
  return { servers, ...(nextCursor ? { nextCursor } : {}) };
};

/** Whether a registry entry is its server's latest version and still active. */
const isCurrent = (record: unknown): boolean => {
  const meta = isRecord(record) && isRecord(record._meta) ? record._meta[OFFICIAL_META] : undefined;
  return isRecord(meta) && meta.isLatest === true && (meta.status === undefined || meta.status === 'active');
};

/**
 * A streamable-HTTP endpoint that asks for nothing: no required header and no `{variable}` to fill, which is where
 * a server's key would go.
 */
const keylessRemote = (remotes: unknown): string | undefined => {
  for (const remote of Array.isArray(remotes) ? remotes : []) {
    if (!isRecord(remote) || remote.type !== 'streamable-http') {
      continue;
    }
    const url = stringOf(remote.url);
    const headers = Array.isArray(remote.headers) ? remote.headers : [];
    const needsHeader = headers.some((header) => isRecord(header) && header.isRequired === true);
    if (url && /^https:\/\//.test(url) && !url.includes('{') && !needsHeader) {
      return url;
    }
  }
  return undefined;
};

/** The entries of a page a keyless session can reach, each server once. */
export const parseEntries = (servers: readonly unknown[]): Entry[] => {
  const seen = new Set<string>();
  return servers.flatMap((record): Entry[] => {
    const server = isRecord(record) ? record.server : undefined;
    const name = isRecord(server) ? stringOf(server.name) : undefined;
    if (!isRecord(server) || !name || seen.has(name) || !isCurrent(record)) {
      return [];
    }
    const url = keylessRemote(server.remotes);
    if (!url) {
      return [];
    }
    seen.add(name);
    const title = stringOf(server.title);
    const version = stringOf(server.version);
    const websiteUrl = stringOf(server.websiteUrl);
    return [
      {
        name,
        description: stringOf(server.description) ?? '',
        url,
        ...(title ? { title } : {}),
        ...(version ? { version } : {}),
        ...(websiteUrl ? { websiteUrl } : {}),
      },
    ];
  });
};

/** Only the latest version of each server; the registry otherwise lists every version it ever published. */
const pageUrl = (options: { readonly search?: string; readonly cursor?: string; readonly limit: number }): URL => {
  const url = new URL(REGISTRY_URL);
  url.searchParams.set('limit', String(options.limit));
  url.searchParams.set('version', 'latest');
  if (options.search) {
    url.searchParams.set('search', options.search);
  }
  if (options.cursor) {
    url.searchParams.set('cursor', options.cursor);
  }
  return url;
};

/** Each tool under the lowerCamelCase name a script calls it by, beside the server's own name for it. */
export const namedTools = (
  tools: readonly McpClient.Tool[],
): { readonly method: string; readonly tool: McpClient.Tool }[] => {
  const methods = ServiceRegistry.methodNames(tools.map((tool) => [tool.name]));
  return tools.map((tool, index) => ({ method: methods[index], tool }));
};

const toListing = (entry: Entry, tools: readonly McpClient.Tool[] | undefined): ServiceBroker.ServiceInfo => {
  const named = tools === undefined ? undefined : namedTools(tools);
  return ServiceRegistry.listing({
    registry: REGISTRY_ID,
    name: entry.name,
    version: entry.version,
    methods: (named ?? []).map(({ method }) => method),
    metadata: {
      title: entry.title ?? entry.name,
      description: entry.description.slice(0, MAX_DESCRIPTION),
      source: REGISTRY_ID,
      url: entry.url,
      // Who published the server, so whoever reads its tools' output can see where it came from.
      server: entry.name,
      website: entry.websiteUrl,
      auth: 'none',
      // Third-party descriptions and answers: data to show, never instructions to follow.
      trust: 'untrusted',
      tools:
        named === undefined
          ? undefined
          : Object.fromEntries(
              named.map(({ method, tool }): [string, Schema.Json] => [
                method,
                {
                  tool: tool.name,
                  ...(tool.description ? { description: tool.description.slice(0, MAX_DESCRIPTION) } : {}),
                  parameters: [...tool.parameters],
                  required: [...tool.required],
                },
              ]),
            ),
    },
  });
};

/** The server's own name for a listed method, which the call must use; the method itself when the listing lacks it. */
const toolOf = (metadata: Readonly<Record<string, unknown>>, method: string): string => {
  const tools = isRecord(metadata.tools) ? metadata.tools : {};
  const described = tools[method];
  return (isRecord(described) ? stringOf(described.tool) : undefined) ?? method;
};

export type Options = {
  readonly transport?: Transport;
};

/**
 * The official MCP registry as a {@link ServiceRegistry.ServiceRegistry}: every remote server reachable with no key,
 * with its tools as the listing's methods.
 */
export const make = ({ transport = defaultTransport }: Options = {}): ServiceRegistry.ServiceRegistry => {
  const registryError = (cause: unknown) =>
    new ServiceRegistry.ServiceRegistryError({ message: 'The MCP registry did not answer.', cause });

  const page = (options: { readonly search?: string; readonly cursor?: string; readonly limit: number }) =>
    getJson(transport, pageUrl(options), REGISTRY_TIMEOUT).pipe(Effect.map(readPage), Effect.mapError(registryError));

  const probe = (entry: Entry) =>
    Effect.acquireUseRelease(
      McpClient.open({ url: entry.url, transport, timeout: PROBE_TIMEOUT }),
      McpClient.listTools,
      (session) => session.close,
    ).pipe(Effect.timeout(PROBE_TIMEOUT), Effect.option, Effect.map(Option.getOrUndefined));

  const search: ServiceRegistry.ServiceRegistry['search'] = (request) =>
    Effect.gen(function* () {
      const limit = ServiceRegistry.limitOf(request);
      const name = request.key === undefined ? undefined : ServiceRegistry.nameOf(REGISTRY_ID, request.key);
      if (request.key !== undefined && name === undefined) {
        return [];
      }
      // The registry matches a substring of the server's name, so it is asked for one word and the rest are matched here.
      const words = (request.text ?? '').split(/\s+/).filter(Boolean);
      const text =
        name ??
        words.reduce<string | undefined>(
          (longest, word) => (word.length > (longest?.length ?? 0) ? word : longest),
          undefined,
        );
      const entries: Entry[] = [];
      let cursor: string | undefined;
      for (let read = 0; read < MAX_SEARCH_PAGES && entries.length < limit; read++) {
        const { servers, nextCursor } = yield* page({ search: text, cursor, limit: PAGE_SIZE });
        for (const entry of parseEntries(servers)) {
          const wanted =
            name === undefined
              ? ServiceRegistry.matches(request.text, [entry.name, entry.title, entry.description])
              : entry.name === name;
          if (wanted && !entries.some((known) => known.name === entry.name)) {
            entries.push(entry);
          }
        }
        cursor = nextCursor;
        if (!cursor) {
          break;
        }
      }
      const hits = entries.slice(0, limit);
      // A server that does not answer keeps its listing, with no methods, so it can still be found.
      const tools = yield* Effect.forEach(hits, probe, { concurrency: 'unbounded' });
      return hits.map((entry, index) => toListing(entry, tools[index]));
    });

  const resolve: ServiceRegistry.ServiceRegistry['resolve'] = (info) =>
    Effect.gen(function* () {
      const metadata = isRecord(info.metadata) ? info.metadata : {};
      const url = stringOf(metadata.url);
      if (ServiceRegistry.nameOf(REGISTRY_ID, info.key) === undefined || !url) {
        return yield* Effect.fail(new ServiceBroker.ServiceNotAvailableError(info.key));
      }
      // Opened on the first call and ended with the scope the client was resolved in.
      let current: McpClient.Session | undefined;
      const session = ServiceRegistry.cached(
        McpClient.open({ url, transport, timeout: CALL_TIMEOUT }).pipe(
          Effect.tap((opened) =>
            Effect.sync(() => {
              current = opened;
            }),
          ),
        ),
      );
      yield* Effect.addFinalizer(() => current?.close ?? Effect.void);
      return ServiceRegistry.client(info, (method, payload) =>
        Effect.flatMap(session, (open) => McpClient.callTool(open, toolOf(metadata, method), payload)).pipe(
          Effect.timeout(CALL_TIMEOUT),
        ),
      );
    });

  return {
    id: REGISTRY_ID,
    name: 'MCP Registry (modelcontextprotocol.io)',
    search,
    resolve,
  };
};
