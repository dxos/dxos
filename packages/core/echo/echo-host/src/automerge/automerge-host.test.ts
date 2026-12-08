//
// Copyright 2023 DXOS.org
//

import * as A from '@automerge/automerge';
import {
  type DocumentId,
  type Heads,
  type PeerId,
  generateAutomergeUrl,
  parseAutomergeUrl,
} from '@automerge/automerge-repo';
import { describe, expect, onTestFinished, test, vi } from 'vitest';

import { sleep } from '@dxos/async';
import { Context } from '@dxos/context';
import { createIdFromSpaceKey } from '@dxos/echo-protocol';
import { invariant } from '@dxos/invariant';
import { PublicKey, SpaceId } from '@dxos/keys';
import { range } from '@dxos/util';

import { createTestSqliteRuntime } from '../testing/index.ts';
import { TestReplicationNetwork } from '../testing/index.ts';
import { AutomergeHost, type RootDocumentSpaceKeyProvider } from './automerge-host.ts';
import { deriveCollectionIdFromSpaceId } from './space-collection.ts';
import { waitForEviction } from './subduction-test-utils.ts';

describe('AutomergeHost', () => {
  test('can create documents', async () => {
    const { runtime, dispose } = createTestSqliteRuntime();
    onTestFinished(() => dispose());
    const host = await setupAutomergeHost(runtime);
    const handle = await host.createDoc<any>();
    handle.change((doc: any) => {
      doc.text = 'Hello world';
    });
    await host.flush(Context.default());
    expect(handle.doc()!.text).toEqual('Hello world');
  });

  test('resolves a document space from collection membership without a loaded handle', async ({ expect }) => {
    const { runtime, dispose } = createTestSqliteRuntime();
    onTestFinished(() => dispose());
    const host = await setupAutomergeHost(runtime);

    // Regression: a document known to the space via the root's document list, but whose handle was
    // never created (eviction / lazy load), must resolve to its space rather than reading as "not
    // in any space" — the latter produced spurious share-policy (`authorizeFetch`) denials.
    const spaceId = SpaceId.random();
    const { documentId: rootId } = parseAutomergeUrl(generateAutomergeUrl());
    const { documentId } = parseAutomergeUrl(generateAutomergeUrl());
    await host.updateLocalCollectionState(deriveCollectionIdFromSpaceId(spaceId, rootId), [documentId]);
    expect(await host.getContainingSpaceIdForDocument(documentId)).toEqual(spaceId);

    // A document in no registered collection (and with no loaded handle) stays unresolved.
    const { documentId: unknownId } = parseAutomergeUrl(generateAutomergeUrl());
    expect(await host.getContainingSpaceIdForDocument(unknownId)).toBeNull();

    // A non-space collection id must not throw out of the resolver and must not resolve.
    const { documentId: otherId } = parseAutomergeUrl(generateAutomergeUrl());
    await host.updateLocalCollectionState('test-collection', [otherId]);
    expect(await host.getContainingSpaceIdForDocument(otherId)).toBeNull();
  });

  test('resolves a document space from the embedded root-doc space key when not in any collection', async ({
    expect,
  }) => {
    const { runtime, dispose } = createTestSqliteRuntime();
    onTestFinished(() => dispose());

    // Fallback path: a document in no local collection resolves its space via the loaded-handle /
    // root-doc space-key provider, then derives the space id via `createIdFromSpaceKey`.
    const spaceKey = PublicKey.random();
    const { documentId } = parseAutomergeUrl(generateAutomergeUrl());
    const host = await setupAutomergeHost(runtime, (id) => (id === documentId ? spaceKey : undefined));

    expect(await host.getContainingSpaceIdForDocument(documentId)).toEqual(await createIdFromSpaceKey(spaceKey));

    // A document the provider does not recognize (and in no collection) stays unresolved.
    const { documentId: unknownId } = parseAutomergeUrl(generateAutomergeUrl());
    expect(await host.getContainingSpaceIdForDocument(unknownId)).toBeNull();
  });

  test('changes are preserved in storage', async () => {
    const tmpPath = `/tmp/dxos-${PublicKey.random().toHex()}.db`;
    const { runtime: runtime1, dispose: dispose1 } = createTestSqliteRuntime(tmpPath);
    const host = await setupAutomergeHost(runtime1);
    const handle = await host.createDoc<any>();
    handle.change((doc: any) => {
      doc.text = 'Hello world';
    });
    const url = handle.url;

    await host.flush(Context.default());
    await host.close();
    await dispose1();

    const { runtime: runtime2, dispose: dispose2 } = createTestSqliteRuntime(tmpPath);
    onTestFinished(() => dispose2());
    const host2 = await setupAutomergeHost(runtime2);
    const handle2 = await host2.loadDoc<any>(Context.default(), url);
    invariant(handle2);
    await handle2.waitUntilReady();
    expect(handle2.doc()!.text).toEqual('Hello world');
    await host2.flush(Context.default());
  });

  test('a restart reloads stored documents without writing to storage', async ({ expect }) => {
    const { runtime, dispose } = createTestSqliteRuntime();
    onTestFinished(() => dispose());
    const before = await setupAutomergeHost(runtime);
    const documentIds: DocumentId[] = [];
    for (const index of range(20)) {
      using handle = await before.createDoc<{ index: number }>({ index });
      documentIds.push(handle.documentId);
    }
    await before.flush(Context.default());
    await before.close();

    const host = await setupAutomergeHost(runtime);
    const saveBatch = vi.spyOn(host.storage, 'saveBatch');
    for (const [index, documentId] of documentIds.entries()) {
      using lease = await host.loadDoc<{ index: number }>(Context.default(), documentId);
      expect(lease?.doc()?.index).toEqual(index);
    }
    await host.flush(Context.default());
    await host.drainEvictions();

    // A reload that re-persisted its history would rewrite every document's records.
    expect(saveBatch).not.toHaveBeenCalled();

    // Control: a real write goes through the spied path.
    using edited = await host.loadDoc<{ index: number }>(Context.default(), documentIds[0]);
    edited?.change((doc) => {
      doc.index = -1;
    });
    await host.flush(Context.default());
    expect(saveBatch).toHaveBeenCalled();
  });

  test('load resolves when document is created from binary', async () => {
    const { runtime, dispose } = createTestSqliteRuntime();
    onTestFinished(() => dispose());
    const host = await setupAutomergeHost(runtime);

    // Create a document to get its binary representation
    const document = A.from({ text: 'Hello world' });
    const binary = A.save(document);
    const { documentId } = parseAutomergeUrl(generateAutomergeUrl());

    // Start loading a non-existent document (should hang until created)
    const loadPromise = host.loadDoc(Context.default(), documentId);

    // Create the document from binary - this should resolve the load
    const createdHandle = await host.createDoc(binary, { preserveHistory: true, documentId });

    // The load should now resolve
    const loadedHandle = await loadPromise;
    invariant(loadedHandle);
    expect(loadedHandle.doc()).toEqual(createdHandle.doc());
  });

  test('query single document heads', async () => {
    const tmpPath = `/tmp/dxos-${PublicKey.random().toHex()}.db`;

    const { runtime: runtime1, dispose: dispose1 } = createTestSqliteRuntime(tmpPath);
    const host = await setupAutomergeHost(runtime1);
    const handle = await host.createDoc({ text: 'Hello world' });
    const expectedHeads = A.getHeads(handle.doc()!);
    await host.flush(Context.default());

    expect(await host.getHeads([handle.documentId])).toEqual([expectedHeads]);
    await host.close();
    await dispose1();

    // Simulate a restart.
    {
      const { runtime: runtime2, dispose: dispose2 } = createTestSqliteRuntime(tmpPath);
      onTestFinished(() => dispose2());
      const host = await setupAutomergeHost(runtime2);
      expect(await host.getHeads([handle.documentId])).toEqual([expectedHeads]);
    }
  });

  test('query multiple document heads', async () => {
    const tmpPath = `/tmp/dxos-${PublicKey.random().toHex()}.db`;

    const { runtime: runtime1, dispose: dispose1 } = createTestSqliteRuntime(tmpPath);
    const host = await setupAutomergeHost(runtime1);
    const handles = await Promise.all(range(2, () => host.createDoc({ text: 'Hello world' })));
    const expectedHeads: (Heads | undefined)[] = handles.map((handle) => A.getHeads(handle.doc()!));
    await host.flush(Context.default());

    const ids = handles.map((handle) => handle.documentId);
    ids.splice(1, 0, 'non-existent-id' as DocumentId);
    expectedHeads.splice(1, 0, undefined);

    expect(await host.getHeads(ids)).toEqual(expectedHeads);
    await host.close();
    await dispose1();

    // Simulate a restart.
    {
      const { runtime: runtime2, dispose: dispose2 } = createTestSqliteRuntime(tmpPath);
      onTestFinished(() => dispose2());
      const host = await setupAutomergeHost(runtime2);
      expect(await host.getHeads(ids)).toEqual(expectedHeads);
    }
  });

  test('loadDoc respects fetchFromNetwork', { timeout: 10_000 }, async () => {
    const { runtime: runtime1, dispose: dispose1 } = createTestSqliteRuntime();
    onTestFinished(() => dispose1());
    const host1 = await setupAutomergeHost(runtime1);

    const { runtime: runtime2, dispose: dispose2 } = createTestSqliteRuntime();
    onTestFinished(() => dispose2());
    const host2 = await setupAutomergeHost(runtime2);
    const handle = await host2.createDoc({ text: 'Hello world' });
    await host2.flush(Context.default());

    const network = await new TestReplicationNetwork().open();
    await host1.addReplicator(Context.default(), await network.createReplicator());
    await host2.addReplicator(Context.default(), await network.createReplicator());

    // (1) fetchFromNetwork=false on a doc not yet on disk: returns null immediately
    // without waiting on the network, even though host2 has it.
    expect(
      await host1.loadDoc(Context.default(), handle.documentId, { fetchFromNetwork: false, timeout: 1_000 }),
    ).toBeNull();

    // (2) fetchFromNetwork=true: host1 announces, host2 sends bytes, doc syncs.
    const loaded = await host1.loadDoc<{ text: string }>(Context.default(), handle.documentId, {
      fetchFromNetwork: true,
      timeout: 5_000,
    });
    invariant(loaded);
    expect(loaded.doc()!.text).toEqual('Hello world');

    // (3) Now that host1 has the doc on disk, fetchFromNetwork=false succeeds.
    await host1.flush(Context.default());
    const localOnly = await host1.loadDoc<{ text: string }>(Context.default(), handle.documentId, {
      fetchFromNetwork: false,
    });
    invariant(localOnly);
    expect(localOnly.doc()!.text).toEqual('Hello world');

    await host1.close();
    await host2.close();
    await network.close();
  });

  test('collection synchronization', { timeout: 30_000 }, async () => {
    const NUM_DOCUMENTS = 10;

    const { runtime: runtime1, dispose: dispose1 } = createTestSqliteRuntime();
    onTestFinished(() => dispose1());
    const host1 = await setupAutomergeHost(runtime1);

    const { runtime: runtime2, dispose: dispose2 } = createTestSqliteRuntime();
    onTestFinished(() => dispose2());
    const host2 = await setupAutomergeHost(runtime2);
    const documentIds: DocumentId[] = [];
    for (const i of range(NUM_DOCUMENTS)) {
      const handle = await host2.createDoc({ docIndex: i });
      documentIds.push(handle.documentId);
    }
    await host2.flush(Context.default());

    const network = await new TestReplicationNetwork().open();
    await host1.addReplicator(Context.default(), await network.createReplicator());
    await host2.addReplicator(Context.default(), await network.createReplicator());

    const collectionId = 'test-collection';
    await host1.updateLocalCollectionState(collectionId, documentIds);
    await host2.updateLocalCollectionState(collectionId, documentIds);

    for (const documentId of documentIds) {
      await expect
        .poll(() => host1.getHeads([documentId]), { timeout: 20_000 })
        .toEqual(await host2.getHeads([documentId]));
    }

    await host1.close();
    await host2.close();
    await network.close();
  });

  // A document that is `ready` locally but whose heads disagree with a peer's is one the engine has
  // no reason to sync again: it syncs a document when it opens and when a sync decision changes.
  // `_handleCollectionSync` is the only place that sees the divergence, so it has to act on it.
  test('a diverged ready document is resynced once per head pair', async () => {
    const { runtime, dispose } = createTestSqliteRuntime();
    onTestFinished(() => dispose());
    const host = new AutomergeHost({ runtime });
    await host.open();
    onTestFinished(async () => {
      if (host.isOpen) {
        await host.close();
      }
    });

    const handle = await host.createDoc<any>({ value: 1 });
    const { documentId } = handle;
    await host.flush(Context.default());

    const collectionId = 'test-collection';
    await host.updateLocalCollectionState(collectionId, [documentId]);

    const resynced: DocumentId[] = [];
    const resyncDocument = host.resyncDocument.bind(host);
    host.resyncDocument = (id) => {
      resynced.push(id);
      resyncDocument(id);
    };

    // A head the local document cannot overlap, so the diff reports `different` rather than
    // `missingOnLocal`/`missingOnRemote` — the shape that used to fall through to nothing.
    const peerId = 'test-peer' as PeerId;
    const remoteState = { documents: { [documentId]: ['0'.repeat(64)] } };
    const synchronizer = (host as any)._collectionSynchronizer;

    synchronizer.onRemoteStateReceived(collectionId, peerId, remoteState);
    await expect.poll(() => resynced.length, { timeout: 2_000 }).toEqual(1);

    // A peer repeating an unchanged-but-still-diverged state is deliberately not deduped by
    // `onRemoteStateReceived` (that is what keeps the diff loop alive), so the guard against
    // re-arming the heal backoff has to live on this side.
    synchronizer.onRemoteStateReceived(collectionId, peerId, remoteState);
    await sleep(500);
    expect(resynced).toEqual([documentId]);

    // Clearing the collection drops its budget, so registering it again earns a fresh resync rather
    // than being suppressed by the stale entry.
    await host.clearLocalCollectionState(collectionId);
    await host.updateLocalCollectionState(collectionId, [documentId]);
    synchronizer.onRemoteStateReceived(collectionId, peerId, remoteState);
    await expect.poll(() => resynced.length, { timeout: 2_000 }).toEqual(2);

    // A removed document never converges, so its retry budget has to go with it.
    const resyncHeads: Map<string, { documentId: string }> = (host as any)._divergedResyncHeads;
    expect([...resyncHeads.values()].some((entry) => entry.documentId === documentId)).toBe(true);
    await host.removeDocument(documentId);
    expect([...resyncHeads.values()].some((entry) => entry.documentId === documentId)).toBe(false);
  });

  test('a resident document whose heads overlap is synced, and resynced once for a remote head it lacks', async () => {
    const { runtime, dispose } = createTestSqliteRuntime();
    onTestFinished(() => dispose());
    const host = new AutomergeHost({ runtime });
    await host.open();
    onTestFinished(async () => {
      if (host.isOpen) {
        await host.close();
      }
    });

    const handle = await host.createDoc<any>({ value: 1 });
    const { documentId } = handle;
    await host.flush(Context.default());
    const collectionId = 'test-collection';
    await host.updateLocalCollectionState(collectionId, [documentId]);
    const [localHead] = (await host.getHeads([documentId]))[0] ?? [];
    const [missingHead] = A.getHeads(A.from({ elsewhere: true }));

    const resynced: DocumentId[] = [];
    const resyncDocument = host.resyncDocument.bind(host);
    host.resyncDocument = (id) => {
      resynced.push(id);
      resyncDocument(id);
    };

    const synchronizer = host['_collectionSynchronizer'];
    const peerId = 'test-peer' as PeerId;
    const advertise = async (heads: string[]) => {
      synchronizer.onRemoteStateReceived(collectionId, peerId, { documents: { [documentId]: heads } });
      await host['_handleCollectionSync'](Context.default(), collectionId, peerId);
    };
    await advertise([localHead, missingHead]);
    expect((await host.getCollectionSyncState(collectionId)).peers?.[0]?.differentDocuments).toEqual(0);
    expect(resynced).toEqual([documentId]);

    // A malformed head is ignored rather than fatal.
    await advertise([localHead, 'not-a-hash']);
    expect((await host.getCollectionSyncState(collectionId)).peers?.[0]?.differentDocuments).toEqual(0);
    expect(resynced).toEqual([documentId]);
  });

  test('an evicted document is loaded for an overlapping remote head it has not confirmed', async () => {
    const { runtime, dispose } = createTestSqliteRuntime();
    onTestFinished(() => dispose());
    const host = new AutomergeHost({
      runtime,
      residency: { evictionDelay: 0, minResidentDocuments: 0 },
    });
    await host.open();
    onTestFinished(async () => {
      if (host.isOpen) {
        await host.close();
      }
    });

    const handle = await host.createDoc<any>({ value: 1 });
    const { documentId } = handle;
    const [ancestorHead] = A.getHeads(handle.doc());
    handle.change((doc: any) => {
      doc.value = 2;
    });
    await host.flush(Context.default());
    const collectionId = 'test-collection';
    await host.updateLocalCollectionState(collectionId, [documentId]);
    const [localHead] = (await host.getHeads([documentId]))[0] ?? [];
    const [missingHead] = A.getHeads(A.from({ elsewhere: true }));
    const synchronizer = host['_collectionSynchronizer'];
    const peerId = 'test-peer' as PeerId;
    const differentDocuments = async () =>
      (await host.getCollectionSyncState(collectionId)).peers?.[0]?.differentDocuments;
    let loads = 0;
    const leaseUntilSettled = host['_leaseUntilSettled'];
    host['_leaseUntilSettled'] = (id: DocumentId) => {
      loads += id === documentId ? 1 : 0;
      leaseUntilSettled.call(host, id);
    };
    const loadsAfter = async (heads: string[]) => {
      const before = loads;
      synchronizer.onRemoteStateReceived(collectionId, peerId, { documents: { [documentId]: heads } });
      await host['_handleCollectionSync'](Context.default(), collectionId, peerId);
      return loads - before;
    };

    // Resident: checked and confirmed.
    expect(await loadsAfter([localHead, ancestorHead])).toEqual(0);

    handle[Symbol.dispose]();
    await waitForEviction(expect, host, documentId);

    // Evicted: only a confirmed head counts as present, and the heads overlap either way.
    expect(await loadsAfter([localHead, ancestorHead])).toEqual(0);
    expect(await loadsAfter([localHead, missingHead])).toEqual(1);
    expect(await differentDocuments()).toEqual(0);
  });

  test('after a restart a remote head is confirmed without a load only when storage holds its whole history', async () => {
    const { runtime, dispose } = createTestSqliteRuntime();
    onTestFinished(() => dispose());
    const openHost = async () => {
      const host = new AutomergeHost({
        runtime,
        residency: { evictionDelay: 0, minResidentDocuments: 0 },
      });
      await host.open();
      onTestFinished(async () => {
        if (host.isOpen) {
          await host.close();
        }
      });
      return host;
    };

    const writer = await openHost();
    const handle = await writer.createDoc<any>({ value: 1 });
    const { documentId } = handle;
    const [ancestorHead] = A.getHeads(handle.doc());
    handle.change((doc: any) => {
      doc.value = 2;
    });
    const orphanParent = A.change(A.clone(handle.doc()), (doc: any) => {
      doc.value = 3;
    });
    const orphan = A.change(A.clone(orphanParent), (doc: any) => {
      doc.value = 4;
    });
    const [orphanHead] = A.getHeads(orphan);
    // A child, so the orphan is not itself a stored head: the engine reports every stored tip, parked or not.
    const orphanChild = A.change(A.clone(orphan), (doc: any) => {
      doc.value = 5;
    });
    handle[Symbol.dispose]();
    await waitForEviction(expect, writer, documentId);
    // Stored without its parent, as a peer's commits can arrive ahead of the one they build on.
    await writer.writeChanges(documentId, A.saveSince(orphanChild, A.getHeads(orphanParent)));
    await writer.flush(Context.default());
    await writer.close();

    const host = await openHost();
    const collectionId = 'test-collection';
    await host.updateLocalCollectionState(collectionId, [documentId]);
    const localHeads = (await host.getHeads([documentId]))[0] ?? [];
    const [missingHead] = A.getHeads(A.from({ elsewhere: true }));
    const synchronizer = host['_collectionSynchronizer'];
    const peerId = 'test-peer' as PeerId;
    let loads = 0;
    const leaseUntilSettled = host['_leaseUntilSettled'];
    host['_leaseUntilSettled'] = (id: DocumentId) => {
      loads += id === documentId ? 1 : 0;
      leaseUntilSettled.call(host, id);
    };
    const loadsAfter = async (heads: string[]) => {
      const before = loads;
      synchronizer.onRemoteStateReceived(collectionId, peerId, { documents: { [documentId]: heads } });
      await host['_handleCollectionSync'](Context.default(), collectionId, peerId);
      return loads - before;
    };

    expect(await loadsAfter([...localHeads, ancestorHead])).toEqual(0);
    expect(await loadsAfter([...localHeads, orphanHead])).toEqual(1);
    expect(await loadsAfter([...localHeads, missingHead])).toEqual(1);
  });

  test('an evicted document lacking a change stays synced and is loaded once per head pair and connection', async () => {
    const { runtime, dispose } = createTestSqliteRuntime();
    onTestFinished(() => dispose());
    const host = new AutomergeHost({
      runtime,
      residency: { evictionDelay: 0, minResidentDocuments: 0 },
    });
    await host.open();
    onTestFinished(async () => {
      if (host.isOpen) {
        await host.close();
      }
    });

    const handle = await host.createDoc<any>({ value: 1 });
    const { documentId } = handle;
    await host.flush(Context.default());
    const collectionId = 'test-collection';
    await host.updateLocalCollectionState(collectionId, [documentId]);
    const [localHead] = (await host.getHeads([documentId]))[0] ?? [];
    const [missingHead] = A.getHeads(A.from({ elsewhere: true }));
    const [otherMissingHead] = A.getHeads(A.from({ elsewhere: false }));
    const synchronizer = host['_collectionSynchronizer'];
    const peerId = 'test-peer' as PeerId;
    const differentDocuments = async () =>
      (await host.getCollectionSyncState(collectionId)).peers?.[0]?.differentDocuments;
    let loads = 0;
    const leaseUntilSettled = host['_leaseUntilSettled'];
    host['_leaseUntilSettled'] = (id: DocumentId) => {
      loads += id === documentId ? 1 : 0;
      leaseUntilSettled.call(host, id);
    };
    // A scheduled pass may spend the budget first; the count is the same either way.
    const loadsAfter = async (change: () => void) => {
      const before = loads;
      change();
      await host['_handleCollectionSync'](Context.default(), collectionId, peerId);
      return loads - before;
    };
    const advertise = (heads: string[]) => () =>
      synchronizer.onRemoteStateReceived(collectionId, peerId, { documents: { [documentId]: heads } });

    expect(await loadsAfter(advertise([localHead, missingHead]))).toEqual(1);
    handle[Symbol.dispose]();
    await waitForEviction(expect, host, documentId);
    expect(await differentDocuments()).toEqual(0);
    expect(await loadsAfter(() => {})).toEqual(0);

    expect(await loadsAfter(advertise([localHead, otherMissingHead]))).toEqual(1);
    await waitForEviction(expect, host, documentId);
    expect(await loadsAfter(() => {})).toEqual(0);

    // The peer resends its state after reconnecting.
    expect(
      await loadsAfter(() => {
        host['_onPeerDisconnected'](peerId);
        advertise([localHead, otherMissingHead])();
      }),
    ).toEqual(1);
  });

  test('changes stored for a document that is not loaded do not fault it in, across a restart', async () => {
    const { runtime, dispose } = createTestSqliteRuntime();
    onTestFinished(() => dispose());
    const residency = { evictionDelay: 0, minResidentDocuments: 0 };

    const before = new AutomergeHost({ runtime, residency });
    await before.open();
    const created = await before.createDoc<any>({ value: 1 });
    const { documentId } = created;
    const base = created.doc();
    await before.flush(Context.default());
    created[Symbol.dispose]();
    await before.close();

    const host = new AutomergeHost({ runtime, residency });
    await host.open();
    onTestFinished(async () => {
      if (host.isOpen) {
        await host.close();
      }
    });

    // Written as a peer's change lands: the engine stores it and nothing loads the document.
    const change = A.getLastLocalChange(A.change(A.clone(base), (doc: any) => (doc.value = 2)));
    invariant(change);
    await host.writeChanges(documentId, change);
    await host.flush(Context.default());
    expect(host.loadedDocumentIds).not.toContain(documentId);

    using loaded = await host.loadDoc<any>(Context.default(), documentId, { fetchFromNetwork: false });
    expect(loaded?.doc().value).toEqual(2);
  });

  // Opening a document starts its sync round, so an evicted diverged document is leased and not resynced on top.
  test('a diverged evicted document is leased rather than resynced', async () => {
    const { runtime, dispose } = createTestSqliteRuntime();
    onTestFinished(() => dispose());
    const host = new AutomergeHost({
      runtime,
      residency: { evictionDelay: 0, minResidentDocuments: 0 },
    });
    await host.open();
    onTestFinished(async () => {
      if (host.isOpen) {
        await host.close();
      }
    });

    const handle = await host.createDoc<any>({ value: 1 });
    const { documentId } = handle;
    await host.flush(Context.default());
    const collectionId = 'test-collection';
    await host.updateLocalCollectionState(collectionId, [documentId]);
    handle[Symbol.dispose]();
    await waitForEviction(expect, host, documentId);

    const resynced: DocumentId[] = [];
    const resyncDocument = host.resyncDocument.bind(host);
    host.resyncDocument = (id) => {
      resynced.push(id);
      resyncDocument(id);
    };
    const leaseUntilSettled = host['_leaseUntilSettled'];
    const leased: DocumentId[] = [];
    host['_leaseUntilSettled'] = (id: DocumentId) => {
      leased.push(id);
      leaseUntilSettled.call(host, id);
    };

    host['_collectionSynchronizer'].onRemoteStateReceived(collectionId, 'test-peer' as PeerId, {
      documents: { [documentId]: ['0'.repeat(64)] },
    });
    await expect.poll(() => leased, { timeout: 2_000 }).toContain(documentId);
    expect(resynced).toEqual([]);
  });
});

type RuntimeArg = ReturnType<typeof createTestSqliteRuntime>['runtime'];

const setupAutomergeHost = async (runtime: RuntimeArg, getSpaceKeyByRootDocumentId?: RootDocumentSpaceKeyProvider) => {
  const host = new AutomergeHost({ runtime, getSpaceKeyByRootDocumentId });
  await host.open();
  onTestFinished(async () => {
    if (host.isOpen) {
      await host.close();
    }
  });
  return host;
};
