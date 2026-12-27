//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import type { Blockstore } from 'interface-blockstore';

import * as Capability from '@dxos/app-framework/Capability';
import { type BlobBackend } from '@dxos/blob';
import { type Client } from '@dxos/client';
import { invariant } from '@dxos/invariant';
import { type SpaceId } from '@dxos/keys';
import { log } from '@dxos/log';
import * as ClientCapabilities from '@dxos/plugin-client/ClientCapabilities';
import * as FileCapabilities from '@dxos/plugin-file/FileCapabilities';

import { getBlobUrl, loadWnfs, readWnfsFile, upload } from '#helpers';
import { WnfsCapabilities } from '#types';

/** {@link BlobBackend} over a space's WNFS private forest. */
export interface WnfsBlobBackend extends BlobBackend {
  /** Revokes the object URLs `getUrl` handed out. */
  close(): void;
}

interface CreateWnfsBlobBackendOptions {
  client: Client;
  blockstore: Blockstore;
  instances?: WnfsCapabilities.Instances;
}

/**
 * Blob backend that stores bytes in a space's WNFS private forest, addressed by `wnfs://…` URIs.
 * The underlying WASM bindings (`directory.read`) don't expose a distinct not-found error type, so
 * `readBytes`/`getUrl` can't tell a missing path from a genuine transport/blockstore failure —
 * both are logged and reported as a miss (`undefined`) rather than risk rethrowing on the common
 * missing-file path.
 *
 * `getUrl` mints one object URL per blob and type and hands it to every caller, who must not revoke it: a `wnfs://`
 * path names a file by its CID, so its bytes never change under the URL.
 */
export const createWnfsBlobBackend = ({
  client,
  blockstore,
  instances,
}: CreateWnfsBlobBackendOptions): WnfsBlobBackend => {
  const objectUrls = new Map<string, Promise<string | undefined>>();

  const readBytes = async (spaceId: SpaceId, uri: string) => {
    const space = client.spaces.get(spaceId);
    if (!space) {
      return undefined;
    }
    try {
      const { directory, forest } = await loadWnfs({ blockstore, instances, space });
      return await readWnfsFile({ wnfsUrl: uri, blockstore, forest, directory });
    } catch (error) {
      log.warn('failed to read wnfs blob', { spaceId, uri, error });
      return undefined;
    }
  };

  return {
    schemes: [WnfsCapabilities.WNFS_SCHEME],

    put: async ({ spaceId, data, contentType, contentHash, name }) => {
      const space = client.spaces.get(spaceId);
      invariant(space, 'Space not found');
      // `Uint8Array` is generic over `ArrayBufferLike` (incl. `SharedArrayBuffer`) while DOM's
      // `BlobPart` only covers `ArrayBuffer`-backed views — a gap between the DOM lib types and
      // the TS standard lib, not fixable by typing `data` differently.
      const file = new File([data as BlobPart], name ?? contentHash, { type: contentType });
      const info = await upload({ file, blockstore, instances, space });
      return { uri: info.url };
    },

    get: async ({ spaceId, uri }) => readBytes(spaceId, uri),

    has: async ({ spaceId, uri }) => (await readBytes(spaceId, uri)) !== undefined,

    getUrl: async ({ spaceId, uri, contentType }) => {
      const space = client.spaces.get(spaceId);
      if (!space) {
        return undefined;
      }
      const cacheKey = `${spaceId}|${uri}|${contentType ?? ''}`;
      const existing = objectUrls.get(cacheKey);
      if (existing) {
        return existing;
      }
      const lookup = (async () => {
        try {
          const { directory, forest } = await loadWnfs({ blockstore, instances, space });
          return await getBlobUrl({ wnfsUrl: uri, blockstore, directory, forest, type: contentType });
        } catch (error) {
          log.warn('failed to resolve wnfs blob url', { spaceId, uri, error });
          return undefined;
        }
      })().then((url) => {
        if (!url) {
          // Not cached: a failed read may succeed later.
          objectUrls.delete(cacheKey);
        }
        return url;
      });
      objectUrls.set(cacheKey, lookup);
      return lookup;
    },

    close: () => {
      for (const lookup of objectUrls.values()) {
        void lookup.then((url) => url && URL.revokeObjectURL(url));
      }
      objectUrls.clear();
    },
  };
};

export default Capability.makeModule(
  Effect.fnUntraced(function* () {
    const client = yield* ClientCapabilities.Client;
    // Declared requires resolve before the body runs, so the blockstore is awaited below instead —
    // otherwise this opt-out could never be reached when EDGE is unconfigured.
    yield* Effect.promise(() => client.waitUntilInitialized());
    if (!client.config.values.runtime?.services?.edge?.url) {
      log('wnfs blob backend disabled: EDGE services not configured');
      return [];
    }
    const blockstore = yield* Capability.waitFor(WnfsCapabilities.Blockstore);
    const instances = yield* Capability.waitFor(WnfsCapabilities.Instances);

    const backend = createWnfsBlobBackend({ client, blockstore, instances });
    const cleanup = client.graph.registerBlobBackend(WnfsCapabilities.WNFS_BACKEND, backend);

    yield* Effect.addFinalizer(() =>
      Effect.sync(() => {
        cleanup();
        backend.close();
      }),
    );
    return Capability.contribute(FileCapabilities.Backend, {
      name: 'WNFS',
      description: 'Decentralized, end-to-end encrypted storage via Web Native File System.',
      storage: WnfsCapabilities.WNFS_BACKEND,
    });
  }),
);
