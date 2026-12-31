//
// Copyright 2026 DXOS.org
//

import { Miniflare } from 'miniflare';

import type * as Service from '@dxos/compute/Service';

import * as ServiceBuild from './ServiceBuild.ts';
import * as ServiceClient from './ServiceClient.ts';
import * as ServiceHttp from './ServiceHttp.ts';
import type * as ServiceManifest from './ServiceManifest.ts';

/** The date and flags a hosted service runs with, as compute-service loads it. */
export const COMPATIBILITY_DATE = '2026-03-17';
export const COMPATIBILITY_FLAGS = ['nodejs_compat'];

/**
 * The host worker: it loads the service through Worker Loader and answers the external wire by calling the entrypoint
 * the manifest names for the contract, which is how compute-service calls a hosted service.
 */
const hostScript = (modules: Record<string, string>, manifest: ServiceManifest.Manifest): string => `
// Worker Loader takes a module's type from its name unless it is given: \`.mjs\` needs the explicit form.
const MODULES = Object.fromEntries(Object.entries(${JSON.stringify(modules)}).map(([path, js]) => [path, { js }]));
const MANIFEST = ${JSON.stringify(manifest)};

const fail = (status, message) => Response.json({ error: { message } }, { status });

export default {
  async fetch(request, env) {
    if (request.method !== 'POST') {
      return fail(405, 'Calls are POST requests.');
    }
    const [contract, method] = new URL(request.url).pathname.split('/').filter(Boolean).map(decodeURIComponent);
    const name = MANIFEST.runtime.entrypoints[contract];
    if (!name || !MANIFEST.contracts.find((ref) => ref.key === contract)?.methods.includes(method)) {
      return fail(404, 'No method ' + contract + '/' + method + '.');
    }
    const worker = env.LOADER.get(MANIFEST.service.key + '@' + MANIFEST.version, async () => ({
      compatibilityDate: ${JSON.stringify(COMPATIBILITY_DATE)},
      compatibilityFlags: ${JSON.stringify(COMPATIBILITY_FLAGS)},
      mainModule: MANIFEST.runtime.main,
      modules: MODULES,
    }));
    try {
      const payload = await request.json();
      return Response.json((await worker.getEntrypoint(name)[method](payload)) ?? null);
    } catch (error) {
      return fail(500, error?.message ?? String(error));
    }
  },
};
`;

export type Simulator = AsyncDisposable & {
  readonly manifest: ServiceManifest.Manifest;
  /** Where the service answers the external wire: the local host for a hosted service, the author's URL otherwise. */
  readonly url: string;
  /** Calls a method with its payload as JSON. */
  readonly transport: ServiceClient.Transport;
  /** The typed client of a contract the service implements. */
  readonly client: <Key extends string, S extends Service.Shape>(
    contract: Service.Contract<Key, S>,
  ) => Service.Client<S>;
};

export type Options = {
  /** A port to serve the external wire on, for `dx-service dev`; a free one is picked when absent. */
  readonly port?: number;
};

const decoder = new TextDecoder();

/**
 * Hosts a built service as EDGE would. A `dxos` or `worker` service runs in Miniflare under Worker Loader; an `external`
 * one is called at its URL, so a deployed worker can be checked against its contracts.
 */
export const start = async (build: ServiceBuild.Build, options: Options = {}): Promise<Simulator> => {
  const { manifest } = build;
  const make = (url: string, transport: ServiceClient.Transport, dispose: () => Promise<void>): Simulator => ({
    manifest,
    url,
    transport,
    client: (contract) => ServiceClient.make(contract, transport),
    [Symbol.asyncDispose]: dispose,
  });

  if (manifest.runtime.kind === 'external') {
    return make(manifest.runtime.url, ServiceHttp.transport(manifest.runtime.url), async () => {});
  }

  const modules = Object.fromEntries(
    build.files
      .filter((file) => /\.m?js$/.test(file.path) && file.path !== 'manifest.json')
      .map((file) => [file.path, decoder.decode(file.content)]),
  );
  const miniflare = new Miniflare({
    name: 'service-simulator',
    modules: true,
    script: hostScript(modules, manifest),
    compatibilityDate: COMPATIBILITY_DATE,
    workerLoaders: { LOADER: {} },
    host: '127.0.0.1',
    port: options.port ?? 0,
  });
  const url = (await miniflare.ready).href;
  return make(url, ServiceHttp.transport(url), () => miniflare.dispose());
};

/** Builds a project and hosts it. */
export const run = async (dir: string, options: Options & ServiceBuild.BuildOptions = {}): Promise<Simulator> =>
  start(await ServiceBuild.build(dir, options), options);
