//
// Copyright 2026 DXOS.org
//

import * as ServiceRegistry from '@dxos/compute/ServiceRegistry';

import { isRecord, stringOf } from './transport.ts';

/** How an API asks to be authenticated, from its security schemes; `none` when it declares no requirement. */
export type Auth = 'none' | 'apiKey' | 'http' | 'oauth2' | 'openIdConnect' | 'mixed';

const METHODS = ['get', 'put', 'post', 'delete', 'options', 'head', 'patch', 'trace'] as const;

export type ParameterLocation = 'path' | 'query' | 'header' | 'cookie' | 'body';

export type Parameter = {
  readonly name: string;
  readonly in: ParameterLocation;
  readonly required: boolean;
};

/** One operation of a definition, as a method of its listing. */
export type Operation = {
  /** The method's name in lowerCamelCase (see {@link methodCandidates}), which a script calls it by. */
  readonly name: string;
  /** The definition's own name for it: the `operationId`, or `METHOD path` when there is none. */
  readonly operation: string;
  readonly method: string;
  readonly path: string;
  readonly summary?: string;
  readonly parameters: readonly Parameter[];
  /** Whether it takes a JSON body, read from the payload's `body` field. */
  readonly body: boolean;
};

/** The value a local `$ref` points at; anything else is returned as it is. */
const deref = (spec: Readonly<Record<string, unknown>>, value: unknown, depth = 0): unknown => {
  const ref = isRecord(value) ? stringOf(value.$ref) : undefined;
  if (!ref || !ref.startsWith('#/') || depth > 8) {
    return value;
  }
  let target: unknown = spec;
  for (const segment of ref.slice(2).split('/')) {
    const key = segment.replaceAll('~1', '/').replaceAll('~0', '~');
    target = isRecord(target) ? target[key] : undefined;
  }
  return deref(spec, target, depth + 1);
};

const LOCATIONS: readonly ParameterLocation[] = ['path', 'query', 'header', 'cookie', 'body'];

const toParameter = (spec: Readonly<Record<string, unknown>>, raw: unknown): Parameter | undefined => {
  const value = deref(spec, raw);
  if (!isRecord(value)) {
    return undefined;
  }
  const name = stringOf(value.name);
  const location = LOCATIONS.find((candidate) => candidate === value.in);
  if (!name || !location) {
    return undefined;
  }
  return {
    name: location === 'body' ? 'body' : name,
    in: location,
    required: value.required === true || location === 'path',
  };
};

/** A path segment without its `{parameters}` and its format suffix (`near.{outputFormat}` → `near`). */
const literal = (segment: string): string => segment.replace(/\{[^}]*\}/g, '').replace(/\.[A-Za-z0-9]*$/, '');

/**
 * The names an operation may take, best first: its `operationId`, then its method and the literal segments of its
 * path (`GET /occupants/near.{outputFormat}` → `getOccupantsNear`), then those with its path parameters appended
 * (`getLatestByBaseCurrency`), so operations that share a name are told apart the same way on every read.
 */
export const methodCandidates = (method: string, path: string, operationId?: string): string[] => {
  const segments = (path.split('?')[0] ?? path).split('/').filter(Boolean);
  const words = [method, ...segments.map(literal)].join(' ');
  const parameters = [...path.matchAll(/\{([^}]+)\}/g)].map(([, name]) => name).filter((name) => !/format/i.test(name));
  return [
    ...(operationId ? [operationId] : []),
    words,
    ...(parameters.length > 0 ? [`${words} by ${parameters.join(' and ')}`] : []),
  ];
};

/** Every operation a definition declares, in the order of its paths, each under a distinct lowerCamelCase name. */
export const operations = (spec: Readonly<Record<string, unknown>>): Operation[] => {
  const paths = isRecord(spec.paths) ? spec.paths : {};
  const found = Object.entries(paths).flatMap(([path, rawItem]) => {
    const item = deref(spec, rawItem);
    if (!isRecord(item)) {
      return [];
    }
    const shared = Array.isArray(item.parameters) ? item.parameters : [];
    return METHODS.flatMap((method) => {
      const operation = item[method];
      if (!isRecord(operation)) {
        return [];
      }
      const own = Array.isArray(operation.parameters) ? operation.parameters : [];
      // An operation's own parameter replaces a path-level one of the same name and location.
      const byKey = new Map<string, Parameter>();
      for (const parameter of [...shared, ...own].map((raw) => toParameter(spec, raw))) {
        if (parameter) {
          byKey.set(`${parameter.in}:${parameter.name}`, parameter);
        }
      }
      const parameters = [...byKey.values()];
      const operationId = stringOf(operation.operationId);
      const summary = stringOf(operation.summary) ?? stringOf(operation.description);
      return [
        {
          candidates: methodCandidates(method, path, operationId),
          operation: operationId ?? `${method.toUpperCase()} ${path}`,
          method,
          path,
          ...(summary ? { summary: summary.slice(0, 160) } : {}),
          parameters: parameters.filter((parameter) => parameter.in !== 'body'),
          body: isRecord(operation.requestBody) || parameters.some((parameter) => parameter.in === 'body'),
        },
      ];
    });
  });
  const names = ServiceRegistry.methodNames(found.map(({ candidates }) => candidates));
  return found.map(({ candidates: _candidates, ...operation }, index) => ({ name: names[index], ...operation }));
};

/** Fills `{name}` variables of an OpenAPI 3 server URL with their defaults. */
const expandServer = (server: Readonly<Record<string, unknown>>): string | undefined => {
  const url = stringOf(server.url);
  const variables = isRecord(server.variables) ? server.variables : {};
  return url?.replace(/\{([^}]+)\}/g, (match, name: string) => {
    const variable = variables[name];
    return (isRecord(variable) && stringOf(variable.default)) || match;
  });
};

/**
 * Where the API answers: the first server of an OpenAPI 3 definition, or the scheme, host and base path of a
 * Swagger 2 one. A relative server is read against the URL the definition was converted from.
 */
export const baseUrl = (spec: Readonly<Record<string, unknown>>): string | undefined => {
  if (Array.isArray(spec.servers)) {
    const [first] = spec.servers;
    const url = isRecord(first) ? expandServer(first) : undefined;
    if (!url || url.includes('{')) {
      return undefined;
    }
    if (/^https?:\/\//.test(url)) {
      return url.replace(/\/+$/, '');
    }
    const info = isRecord(spec.info) ? spec.info : {};
    const [origin] = Array.isArray(info['x-origin']) ? info['x-origin'] : [];
    const originUrl = isRecord(origin) ? stringOf(origin.url) : undefined;
    return originUrl ? new URL(url, originUrl).toString().replace(/\/+$/, '') : undefined;
  }
  const host = stringOf(spec.host);
  if (!host) {
    return undefined;
  }
  const schemes = Array.isArray(spec.schemes) ? spec.schemes.filter((scheme) => typeof scheme === 'string') : [];
  const scheme = schemes.includes('https') || schemes.length === 0 ? 'https' : schemes[0];
  return `${scheme}://${host}${stringOf(spec.basePath) ?? ''}`.replace(/\/+$/, '');
};

/** How the definition asks to be authenticated, from the schemes its top-level and operation requirements name. */
export const auth = (spec: Readonly<Record<string, unknown>>): Auth => {
  const components = isRecord(spec.components) ? spec.components : {};
  const schemes = isRecord(components.securitySchemes)
    ? components.securitySchemes
    : isRecord(spec.securityDefinitions)
      ? spec.securityDefinitions
      : {};
  const required = new Set<string>();
  const collect = (security: unknown) => {
    if (!Array.isArray(security)) {
      return;
    }
    // An empty requirement object makes authentication optional, so it adds no scheme.
    for (const requirement of security) {
      if (isRecord(requirement)) {
        Object.keys(requirement).forEach((name) => required.add(name));
      }
    }
  };
  collect(spec.security);
  const paths = isRecord(spec.paths) ? spec.paths : {};
  for (const item of Object.values(paths)) {
    if (isRecord(item)) {
      for (const method of METHODS) {
        const operation = item[method];
        if (isRecord(operation)) {
          collect(operation.security);
        }
      }
    }
  }
  const kinds = new Set<Auth>();
  for (const name of required) {
    const scheme = deref(spec, schemes[name]);
    const type = isRecord(scheme) ? stringOf(scheme.type) : undefined;
    // Swagger 2 names HTTP basic `basic`, which OpenAPI 3 folds into `http`.
    const kind = type === 'basic' ? 'http' : type;
    if (kind === 'apiKey' || kind === 'http' || kind === 'oauth2' || kind === 'openIdConnect') {
      kinds.add(kind);
    }
  }
  const [only] = kinds;
  return kinds.size === 0 ? 'none' : kinds.size === 1 ? only : 'mixed';
};

/** The request an operation makes for a flat payload: path, query and header parameters by name, the body from `body`. */
export type Request = { readonly url: URL; readonly init: RequestInit };

export type RequestProblem = { readonly missing: readonly string[]; readonly unknown: readonly string[] };

export const toRequest = (
  base: string,
  operation: Operation,
  payload: Readonly<Record<string, unknown>>,
): Request | RequestProblem => {
  const known = new Set([
    ...operation.parameters.map((parameter) => parameter.name),
    ...(operation.body ? ['body'] : []),
  ]);
  const unknown = Object.keys(payload).filter((name) => !known.has(name));
  const missing = operation.parameters
    .filter((parameter) => parameter.required && payload[parameter.name] === undefined)
    .map((parameter) => parameter.name);
  if (unknown.length > 0 || missing.length > 0) {
    return { missing, unknown };
  }
  const text = (value: unknown) => (typeof value === 'string' ? value : JSON.stringify(value));
  let path = operation.path;
  const query = new URLSearchParams();
  const headers = new Headers({ accept: 'application/json, text/plain;q=0.9, */*;q=0.5' });
  for (const parameter of operation.parameters) {
    const value = payload[parameter.name];
    if (value === undefined) {
      continue;
    }
    switch (parameter.in) {
      case 'path':
        path = path.replaceAll(`{${parameter.name}}`, encodeURIComponent(text(value)));
        break;
      case 'query':
        for (const item of Array.isArray(value) ? value : [value]) {
          query.append(parameter.name, text(item));
        }
        break;
      case 'header':
        headers.set(parameter.name, text(value));
        break;
      case 'cookie':
        headers.append('cookie', `${parameter.name}=${encodeURIComponent(text(value))}`);
        break;
    }
  }
  const search = query.toString();
  // Some definitions put a fixed query in the path itself, so the parameters join it rather than start a new one.
  const url = new URL(`${base}${path}${search ? `${path.includes('?') ? '&' : '?'}${search}` : ''}`);
  const body = payload.body;
  if (body !== undefined) {
    headers.set('content-type', 'application/json');
  }
  return {
    url,
    init: {
      method: operation.method.toUpperCase(),
      headers,
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    },
  };
};

export const isProblem = (request: Request | RequestProblem): request is RequestProblem => 'missing' in request;
