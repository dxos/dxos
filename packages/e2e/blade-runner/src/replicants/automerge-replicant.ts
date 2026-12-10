//
// Copyright 2025 DXOS.org
//

// `SubductionBackend` needs the subduction wasm initialized before construction, which this entry does on import.
import '@automerge/subduction';

import * as A from '@automerge/automerge';
import { type DocumentId, Repo } from '@automerge/automerge-repo';
import { SubductionBackend, type SubductionStorageAdapterInterface } from '@automerge/automerge-repo-subduction';
import { IndexedDBStorageAdapter } from '@automerge/automerge-repo-subduction-storage-indexeddb';

import { Context } from '@dxos/context';
import { createTestSqliteStorageAdapter } from '@dxos/echo-host/testing';
import { invariant } from '@dxos/invariant';
import { log } from '@dxos/log';
import { random } from '@dxos/random';
import { trace } from '@dxos/tracing';
import { range } from '@dxos/util';

import { type ReplicantEnv, ReplicantRegistry } from '../env/index.ts';

export type StorageAdaptorKind = 'idb' | 'node' | 'sqlite';

export type RunResults = {
  saveDuration: number;
  loadDuration: number;
  sanityDuration: number;
};

export type DocumentsResult = {
  docsCount: number;
  /**
   * [ms]
   */
  duration: number;
  docsCreated: Record<DocumentId, { mutations?: number; length: number }>;
};

type DocStruct = {
  text: string;
};

export class AutomergeReplicant {
  private _repoCtx = new Context();
  private _repo: Repo | undefined = undefined;

  constructor(private readonly env: ReplicantEnv) {}

  @trace.span()
  async openRepo({ storageAdaptor }: { storageAdaptor: StorageAdaptorKind }): Promise<void> {
    await this._repoCtx.dispose();
    this._repoCtx = new Context();
    const storage = await this._createStorage(this._repoCtx, storageAdaptor);
    this._repo = new Repo({ backend: new SubductionBackend({ storage }) });
    this._repoCtx.onDispose(() => this._repo?.shutdown());
  }

  @trace.span()
  async closeRepo(): Promise<void> {
    await this._repoCtx.dispose();
    this._repoCtx = new Context();
    this._repo = undefined;
  }

  @trace.span()
  async createDocument({
    docsCount,
    mutationAmount,
    mutationSize,
    maximumDocSize,
  }: {
    docsCount: number;
    mutationAmount: number;
    /**
     * Mutation size in [bytes]
     */
    mutationSize: number;
    /**
     * Maximum size of text in [bytes]
     */
    maximumDocSize: number;
  }): Promise<DocumentsResult> {
    invariant(this._repo, 'Repo is not open.');
    const repo = this._repo;
    performance.mark('create:begin');
    const handles = await Promise.all(
      range(docsCount).map(() => repo.create<DocStruct>({ text: random.string.hexadecimal({ length: mutationSize }) })),
    );
    const docsCreated: DocumentsResult['docsCreated'] = {};
    for (const handle of handles) {
      for (let i = 0; i < mutationAmount; i++) {
        await handle.change((doc) => {
          const mutation = random.string.hexadecimal({ length: mutationSize });
          let newText: string;
          if (doc.text.length < maximumDocSize) {
            newText = doc.text + mutation;
          } else {
            newText = doc.text.slice(0, maximumDocSize - mutation.length) + mutation;
          }
          A.updateText(doc, ['text'], newText);
        });
      }
      docsCreated[handle.documentId] = { mutations: mutationAmount, length: handle.doc()?.text.length ?? 0 };
    }
    await repo.flush();
    performance.mark('create:end');
    return {
      docsCount,
      duration: performance.measure('create', 'create:begin', 'create:end').duration,
      docsCreated,
    };
  }

  @trace.span()
  async loadDocuments({ docIds }: { docIds: DocumentId[] }): Promise<DocumentsResult> {
    invariant(this._repo, 'Repo is not open.');
    const repo = this._repo;
    performance.mark('load:begin');
    const docsLoaded: DocumentsResult['docsCreated'] = {};
    await Promise.all(
      docIds.map(async (id) => {
        try {
          const handle = await repo.find<DocStruct>(id);
          docsLoaded[id] = { length: handle.doc()?.text.length ?? 0 };
          return handle;
        } catch (error) {
          log.error('error loading document', { error });
        }
      }),
    );
    performance.mark('load:end');
    return {
      docsCount: docIds.length,
      duration: performance.measure('load', 'load:begin', 'load:end').duration,
      docsCreated: docsLoaded,
    };
  }

  private async _createStorage(ctx: Context, kind: StorageAdaptorKind): Promise<SubductionStorageAdapterInterface> {
    switch (kind) {
      case 'idb': {
        const adapter = new IndexedDBStorageAdapter();
        ctx.onDispose(() => adapter.close());
        return adapter;
      }
      case 'sqlite': {
        const { adapter, dispose } = await createTestSqliteStorageAdapter(`/tmp/dxos-${this.env.params.testId}.sqlite`);
        ctx.onDispose(() => dispose());
        return adapter;
      }
      default: {
        throw new Error(`Unsupported storage kind: ${kind}`);
      }
    }
  }
}

ReplicantRegistry.instance.register(AutomergeReplicant);
