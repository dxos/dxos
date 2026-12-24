//
// Copyright 2024 DXOS.org
//

import { create } from '@bufbuild/protobuf';
import * as Effect from 'effect/Effect';

import { type defs } from '@dxos/config';
import { log } from '@dxos/log';
import { Runtime_Client_StorageSchema } from '@dxos/protocols/buf/dxos/config_pb';
import { clearCaches, clearIndexedDB, clearOPFS, clearServiceWorkers } from '@dxos/util';

// Danger: Deleting this localStorage key will cause all storage (including identity) to be
// wiped on the next page load. Do not clear it unless you intend to trigger a full reset.
const DANGEROUSLY_RESET_STORAGE_KEY = 'org.dxos.composer.dangerouslyResetStorage';
const DANGEROUSLY_RESET_STORAGE_VERSION = 'v1';

/**
 * Returns true if the one-time full storage reset migration should run for the given environment.
 */
export const shouldRunStorageResetMigration = (environment?: string): boolean => {
  const isProductionOrStaging = ['production', 'staging'].includes(environment ?? '');
  return (
    isProductionOrStaging && localStorage.getItem(DANGEROUSLY_RESET_STORAGE_KEY) !== DANGEROUSLY_RESET_STORAGE_VERSION
  );
};

/**
 * Performs the one-time full storage reset: clears IndexedDB, OPFS, service workers, caches,
 * localStorage, and sessionStorage, then records the version flag so the migration does not re-run.
 * Only sets the flag when all cleanup steps succeed; failed runs can be retried on next load.
 * Caller should redirect and halt boot after this resolves.
 */
export const runStorageResetMigration = async (): Promise<void> => {
  log.info('Performing one-time storage reset.');

  const errors: Array<{ label: string; error: unknown }> = [];
  const run = async (label: string, fn: () => Promise<void> | void): Promise<void> => {
    try {
      await fn();
    } catch (error) {
      log.catch(error, { label });
      errors.push({ label, error });
    }
  };

  await run('clearIndexedDB', clearIndexedDB);
  await run('clearOPFS', clearOPFS);
  await run('clearServiceWorkers', clearServiceWorkers);
  await run('clearCaches', clearCaches);
  await run('clearLocalStorage', () => localStorage.clear());
  await run('clearSessionStorage', () => sessionStorage.clear());

  if (errors.length > 0) {
    throw new Error(`Storage reset migration failed: ${errors.map(({ label }) => label).join(', ')}`);
  }

  // Set flag AFTER clearing localStorage so this migration does not re-run.
  localStorage.setItem(DANGEROUSLY_RESET_STORAGE_KEY, DANGEROUSLY_RESET_STORAGE_VERSION);
};

export const defaultStorageIsEmpty = async (config?: defs.Runtime_Client_Storage): Promise<boolean> => {
  try {
    const { Storage } = await import('@dxos/client-services');
    const storage = Storage.createStorageObjects(config ?? create(Runtime_Client_StorageSchema, {})).storage;
    const metadataDir = storage.createDirectory('metadata');
    const echoMetadata = metadataDir.getOrCreateFile('EchoMetadata');
    const { size } = await echoMetadata.stat();
    return !(size > 0);
  } catch (err) {
    log.warn('Checking for empty default storage.', { err });
    return true;
  }
};

/**
 * Asks the browser to exempt this origin's storage (OPFS, IndexedDB, caches) from eviction.
 * Returns whether storage is persistent; never fails, since the app still works on best-effort storage.
 */
export const requestPersistentStorage = (
  storage: Pick<StorageManager, 'persist' | 'persisted'> | undefined = globalThis.navigator?.storage,
): Effect.Effect<boolean> =>
  Effect.gen(function* () {
    // Absent outside secure contexts.
    if (!storage) {
      log.warn('persistent storage is not supported');
      return false;
    }

    if (yield* Effect.tryPromise(() => storage.persisted())) {
      return true;
    }

    const granted = yield* Effect.tryPromise(() => storage.persist());
    if (granted) {
      log.info('persistent storage granted');
    } else {
      log.warn('persistent storage denied; the browser may evict local data');
    }
    return granted;
  }).pipe(
    Effect.catch((error) =>
      Effect.sync(() => {
        log.warn('persistent storage request failed', { error });
        return false;
      }),
    ),
  );
