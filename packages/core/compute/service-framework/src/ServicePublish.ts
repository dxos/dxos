//
// Copyright 2026 DXOS.org
//

import type * as ServiceBuild from './ServiceBuild.ts';
import type * as ServiceClient from './ServiceClient.ts';
import * as ServiceHttp from './ServiceHttp.ts';
import * as ServiceManifest from './ServiceManifest.ts';

/** Where EDGE's registry takes service uploads, relative to the EDGE base URL. */
export const UPLOAD_PATH = '/registry/services/upload';

/** Where EDGE's registry lists services. */
export const LIST_PATH = '/registry/services';

/** Where compute-service takes calls, followed by `/<contract>/<method>` and an optional `?service=<key>`. */
export const CALL_PATH = '/compute/service';

export type Auth = {
  /** Sent as a bearer token: the admin key in CI, or an API token. Dev-like environments take uploads without one. */
  readonly token?: string;
};

export type PublishOptions = Auth & {
  readonly edgeUrl: string;
  /** A channel EDGE moves to this version; `latest` moves on every version that is not a prerelease. */
  readonly channel?: string;
};

export type PublishResult = {
  readonly key: string;
  readonly version: string;
  readonly hash: string;
  readonly channels: readonly string[];
};

const base = (url: string) => url.replace(/\/+$/, '');

const headers = (auth: Auth): Record<string, string> => ({
  'content-type': 'application/json',
  ...(auth.token ? { authorization: `Bearer ${auth.token}` } : {}),
});

const toBase64 = (bytes: Uint8Array): string => Buffer.from(bytes).toString('base64');

/** Uploads a build to EDGE's registry: the manifest, and the modules of a hosted service. */
export const publish = async (build: ServiceBuild.Build, options: PublishOptions): Promise<PublishResult> => {
  const response = await fetch(`${base(options.edgeUrl)}${UPLOAD_PATH}`, {
    method: 'POST',
    headers: headers(options),
    body: JSON.stringify({
      manifest: build.manifest,
      files: build.files
        .filter((file) => file.path !== ServiceManifest.FILENAME)
        .map((file) => ({ path: file.path, content: toBase64(file.content) })),
      ...(options.channel ? { channel: options.channel } : {}),
    }),
  });
  if (!response.ok) {
    throw new Error(`Publish failed (${response.status}): ${await response.text()}`);
  }
  return response.json();
};

/** The latest manifest of every service in EDGE's registry, or of those that implement `contract`. */
export const list = async (
  edgeUrl: string,
  options: { readonly contract?: string } = {},
): Promise<readonly ServiceManifest.Manifest[]> => {
  const query = options.contract ? `?contract=${encodeURIComponent(options.contract)}` : '';
  const response = await fetch(`${base(edgeUrl)}${LIST_PATH}${query}`);
  if (!response.ok) {
    throw new Error(`List failed (${response.status}): ${await response.text()}`);
  }
  const { services }: { services: unknown[] } = await response.json();
  return services.map((service) => ServiceManifest.decode(service));
};

export type CallOptions = Auth & {
  /** The service that answers; EDGE chooses one that implements the contract when absent. */
  readonly service?: string;
};

/** Calls a contract through compute-service, whatever flavour the service that answers has. */
export const transport = (edgeUrl: string, options: CallOptions = {}): ServiceClient.Transport =>
  ServiceHttp.transport(`${base(edgeUrl)}${CALL_PATH}`, (input, init) => {
    const url = new URL(String(input));
    if (options.service) {
      url.searchParams.set('service', options.service);
    }
    return fetch(url, { ...init, headers: { ...headers(options), ...init?.headers } });
  });
