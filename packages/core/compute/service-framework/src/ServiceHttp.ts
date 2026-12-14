//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import type * as ServiceClient from './ServiceClient.ts';

/** A method of a contract as it is served over HTTP: JSON in, JSON out. */
export type Method = (payload: any) => unknown;

/** Contract key to the methods that implement it; a `worker` entrypoint instance fits. */
export type Implementations = Readonly<Record<string, Readonly<Record<string, unknown>>>>;

/** The path a method is served at, relative to the service's base URL. */
export const path = (contract: string, method: string): string =>
  `/${encodeURIComponent(contract)}/${encodeURIComponent(method)}`;

const errorResponse = (status: number, message: string): Response => Response.json({ error: { message } }, { status });

/**
 * A `fetch` handler that answers the external wire: `POST /<contract key>/<method>` with the payload as the JSON body.
 * An author of an `external` service routes their worker's `fetch` to it.
 */
export const handler =
  (implementations: Implementations) =>
  async (request: Request): Promise<Response> => {
    if (request.method !== 'POST') {
      return errorResponse(405, 'Calls are POST requests.');
    }
    const [contract, method, ...rest] = new URL(request.url).pathname
      .split('/')
      .filter(Boolean)
      .map(decodeURIComponent);
    const member = contract && method && rest.length === 0 ? implementations[contract]?.[method] : undefined;
    if (typeof member !== 'function') {
      return errorResponse(404, `No method ${contract}/${method}.`);
    }
    let payload: unknown;
    try {
      payload = await request.json();
    } catch {
      return errorResponse(400, 'The body is not JSON.');
    }
    try {
      return Response.json((await member.call(implementations[contract], payload)) ?? null);
    } catch (error) {
      return errorResponse(500, error instanceof Error ? error.message : String(error));
    }
  };

/** Why a call over the external wire failed. */
export class CallError extends Error {
  override readonly name = 'ServiceHttpCallError';
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

/** Calls a service at `url` over the external wire. */
export const transport =
  (url: string, fetcher: typeof fetch = fetch): ServiceClient.Transport =>
  async ({ contract, method, payload }) => {
    const response = await fetcher(`${url.replace(/\/+$/, '')}${path(contract, method)}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload ?? null),
    });
    const body: unknown = await response.json().catch(() => undefined);
    if (!response.ok) {
      const message =
        typeof body === 'object' &&
        body !== null &&
        'error' in body &&
        typeof body.error === 'object' &&
        body.error !== null &&
        'message' in body.error
          ? String(body.error.message)
          : `HTTP ${response.status}`;
      throw new CallError(message, response.status);
    }
    return body;
  };
