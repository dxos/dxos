//
// Copyright 2026 DXOS.org
//

import { access, readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { type BundleResult, bundleFunction } from '@dxos/edge-compute/bundler';
import { invariant } from '@dxos/invariant';

const VENDOR_DIR = fileURLToPath(new URL('../../out/vendor/', import.meta.url));

export type ScriptRuntime = AsyncDisposable & { url: string };

/**
 * The script runtime a test bundles against.
 * `SCRIPT_RUNTIME_URL` selects a published one (an R2 prefix, to check what an environment serves);
 * otherwise this package's `out/vendor` from `moon run plugin-script:build-runtime` is served on a loopback port.
 */
export const openScriptRuntime = async (): Promise<ScriptRuntime> => {
  const published = process.env.SCRIPT_RUNTIME_URL;
  if (published) {
    return { url: published.endsWith('/') ? published : `${published}/`, [Symbol.asyncDispose]: async () => {} };
  }

  await access(path.join(VENDOR_DIR, '@dxos/compute-runtime.js')).catch(() => {
    throw new Error('Script runtime is not built: run `moon run plugin-script:build-runtime`.');
  });

  const server = createServer((request, response) => {
    const file = path.join(VENDOR_DIR, decodeURIComponent(new URL(request.url ?? '/', 'http://localhost').pathname));
    if (!file.startsWith(VENDOR_DIR)) {
      response.writeHead(403).end();
      return;
    }
    readFile(file).then(
      (body) => response.writeHead(200).end(body),
      () => response.writeHead(404).end(),
    );
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  invariant(address !== null && typeof address === 'object');

  return {
    url: `http://127.0.0.1:${address.port}/`,
    [Symbol.asyncDispose]: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
};

/** Bundles a script against the runtime, failing on a build error. */
export const bundleScript = async (
  runtime: ScriptRuntime,
  source: string,
): Promise<Extract<BundleResult, { entryPoint: string }>> => {
  const result = await bundleFunction({ source, runtimeUrl: runtime.url });
  if ('error' in result) {
    throw result.error ?? new Error('Bundle creation failed');
  }
  return result;
};
