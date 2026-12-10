//
// Copyright 2026 DXOS.org
//

import { next as A } from '@automerge/automerge';
import { Repo } from '@automerge/automerge-repo';
import { type SubductionExtensions } from '@automerge/automerge-repo-subduction';
import { DummySubductionStorageAdapter } from '@automerge/automerge-repo-subduction/helpers/DummySubductionStorageAdapter.js';
import { commitId, sedimentreeId } from '@automerge/automerge-repo/sedimentree';
import { createMemorySigner } from '@automerge/subduction';
import { describe, onTestFinished, test, vi } from 'vitest';

import { invariant } from '@dxos/invariant';

import { BatchingSubductionBackend } from './batching-subduction-backend.ts';
import { documentIdToSedimentreeIdHex } from './sedimentree-ids.ts';

const setup = () => {
  const storage = new DummySubductionStorageAdapter();
  const signer = createMemorySigner();
  const backend = new BatchingSubductionBackend({ signer, storage });
  const repo = new Repo<SubductionExtensions>({ backend });
  onTestFinished(() => repo.shutdown());
  return { storage, signer, backend, repo };
};

describe('BatchingSubductionBackend', () => {
  test('a burst of edits is stored as one write', async ({ expect }) => {
    const { storage, signer, backend, repo } = setup();
    const handle = await repo.create<{ count: number }>({ count: 0 });
    await repo.flush();

    const add = vi.spyOn(backend.subduction, 'add');
    for (let count = 1; count <= 100; count++) {
      void handle.change((doc) => {
        doc.count = count;
      });
    }
    await repo.flush();
    expect(add).toHaveBeenCalledTimes(1);
    await repo.shutdown();

    const reader = new Repo<SubductionExtensions>({ backend: new BatchingSubductionBackend({ signer, storage }) });
    onTestFinished(() => reader.shutdown());
    const loaded = await reader.find<{ count: number }>(handle.documentId);
    expect(loaded.doc()?.count).toBe(100);
  });

  test('a flush taken right after an edit includes it', async ({ expect }) => {
    const { backend, repo } = setup();
    const handle = await repo.create<{ count: number }>({ count: 0 });
    const treeId = documentIdToSedimentreeIdHex(handle.documentId);

    void handle.change((doc) => {
      doc.count = 1;
    });
    await backend.flush([sedimentreeId(treeId)]);
    const doc = handle.doc();
    invariant(doc);
    expect(await backend.subduction.getHeads(treeId)).toEqual(A.getHeads(doc));
  });

  test('a write still pending when the tree is deleted does not bring it back', async ({ expect }) => {
    const { backend } = setup();
    const treeId = sedimentreeId(new Uint8Array(32).fill(7));
    const doc = A.change(A.from({ count: 0 }), (doc) => {
      doc.count = 1;
    });
    const [first, second] = A.getAllChanges(doc).map((bytes) => {
      const { hash, deps } = A.decodeChange(bytes);
      return { kind: 'commit' as const, id: commitId(hash), parents: deps.map(commitId), blob: bytes };
    });
    await backend.store(treeId, [first]);
    expect(await backend.subduction.sedimentreeIds()).toHaveLength(1);

    const stored = backend.store(treeId, [second]);
    await backend.deleteLocal(treeId);
    await stored;
    await backend.flush();
    expect(await backend.subduction.sedimentreeIds()).toHaveLength(0);
  });
});
