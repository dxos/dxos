//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';

/** Route a vite dev server answers with where its local sandbox helper listens (`SandboxVitePlugin`). */
export const DEV_HOST_PATH = '/api/sandbox/host';

export const Endpoint = Schema.Struct({ port: Schema.Number, token: Schema.String });
export type Endpoint = Schema.Schema.Type<typeof Endpoint>;

/** Asks the dev server serving this page where its sandbox helper listens, starting it on the first request. */
export const requestEndpoint = async (url: string = DEV_HOST_PATH): Promise<Endpoint> => {
  const response = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
  if (!response.ok) {
    throw new Error(
      response.status === 404
        ? 'the dev server runs no local sandboxes; mount the sandbox vite plugin'
        : `the dev server's sandbox host answered ${response.status}: ${await response.text()}`,
    );
  }
  return Schema.decodeUnknownSync(Endpoint)(await response.json());
};
