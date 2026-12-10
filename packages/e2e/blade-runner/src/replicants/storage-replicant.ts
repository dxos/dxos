//
// Copyright 2024 DXOS.org
//

import { type SubductionStorageAdapterInterface } from '@automerge/automerge-repo-subduction';
import { IndexedDBStorageAdapter } from '@automerge/automerge-repo-subduction-storage-indexeddb';

import { Context } from '@dxos/context';
import { createTestSqliteStorageAdapter } from '@dxos/echo-host/testing';
import { invariant } from '@dxos/invariant';
import { PublicKey } from '@dxos/keys';
import { log } from '@dxos/log';
import { trace } from '@dxos/tracing';
import { range } from '@dxos/util';

import { type ReplicantEnv, ReplicantRegistry } from '../env/index.ts';

export type AdaptorKind = 'idb' | 'node' | 'sqlite';

export type RunResults = {
  saveDuration: number;
  loadDuration: number;
  sanityDuration: number;
};

export class StorageReplicant {
  private _storageCtx = new Context();

  constructor(private readonly env: ReplicantEnv) {}

  // TODO(mykola): Refactor to smaller methods.
  @trace.span()
  async run({
    batchSize,
    filesAmount,
    fileSize,
    storageAdaptor,
  }: {
    batchSize: number;
    filesAmount: number;
    fileSize: number;
    storageAdaptor: AdaptorKind;
  }): Promise<RunResults> {
    const results = {} as RunResults;
    const batches = Array.from({ length: Math.ceil(filesAmount / batchSize) }).map((_, idx) =>
      PublicKey.random().toHex(),
    );

    const filesToSave = range(filesAmount).map((idx) => {
      const batch = batches[Math.floor(idx / batchSize)];
      const key = `file/${batch}/${idx}`;
      const data = Buffer.from(range(fileSize).map(() => Math.floor(Math.random() * 256)));
      return { key, data, batch };
    });

    {
      // Save.
      performance.mark('save:begin');
      const storageAdapter = await this._createStorage(storageAdaptor);
      for (const batch of batches) {
        await storageAdapter.saveBatch(
          filesToSave.filter((file) => file.batch === batch).map((file): [string, Uint8Array] => [file.key, file.data]),
        );
      }
      performance.mark('save:end');
      results.saveDuration = performance.measure('save', 'save:begin', 'save:end').duration;
      log.info('docs saved', {
        count: filesToSave.length,
        time: results.saveDuration,
      });
    }

    {
      // Dispose storage adaptor.
      await this._storageCtx.dispose();
      this._storageCtx = new Context();
    }

    const loadedFiles: [key: string, data: Uint8Array][] = [];
    {
      // Load.
      performance.mark('load:begin');
      const storageAdapter = await this._createStorage(storageAdaptor);
      for (const batch of batches) {
        loadedFiles.push(...(await storageAdapter.loadPrefix(`file/${batch}/`)));
      }
      performance.mark('load:end');
      results.loadDuration = performance.measure('load', 'load:begin', 'load:end').duration;
      log.info('docs loaded', {
        count: loadedFiles.length,
        time: results.loadDuration,
      });
    }

    {
      // Sanity check
      performance.mark('sanity:begin');
      for (const [key, data] of loadedFiles) {
        invariant(filesToSave.find((file) => file.key === key)?.data.equals(data), `sanity check failed ${key}`);
      }
      performance.mark('sanity:end');
      results.sanityDuration = performance.measure('sanity', 'sanity:begin', 'sanity:end').duration;
      log.info('sanity check', {
        count: loadedFiles.length,
        time: results.sanityDuration,
      });
    }
    return results;
  }

  private async _createStorage(kind: AdaptorKind): Promise<SubductionStorageAdapterInterface> {
    switch (kind) {
      case 'idb': {
        const adapter = new IndexedDBStorageAdapter();
        this._storageCtx.onDispose(() => adapter.close());
        return adapter;
      }
      case 'sqlite': {
        const { adapter, dispose } = await createTestSqliteStorageAdapter(`/tmp/dxos-${this.env.params.testId}.sqlite`);
        this._storageCtx.onDispose(() => dispose());
        return adapter;
      }
      default: {
        throw new Error(`Unsupported storage kind: ${kind}`);
      }
    }
  }
}

ReplicantRegistry.instance.register(StorageReplicant);
