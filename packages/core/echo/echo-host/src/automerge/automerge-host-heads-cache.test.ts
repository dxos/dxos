//
// Copyright 2026 DXOS.org
//

import { getHeads } from '@automerge/automerge';
import { type DocumentId } from '@automerge/automerge-repo';
import { describe, onTestFinished, test, vi } from 'vitest';

import { Context } from '@dxos/context';

import { TestReplicationNetwork, createTestSqliteRuntime } from '../testing/index.ts';
import { AutomergeHost } from './automerge-host.ts';

type Text = { text: string };

const openHost = async () => {
  const { runtime, dispose } = createTestSqliteRuntime();
  onTestFinished(() => dispose());
  const host = new AutomergeHost({ runtime });
  await host.open();
  onTestFinished(async () => {
    if (host.isOpen) {
      await host.close();
    }
  });
  return host;
};

/** Resolves on the first heads change the host publishes for the document. */
const nextHeadsChange = (host: AutomergeHost, documentId: DocumentId) =>
  new Promise<void>((resolve) => {
    const unsubscribe = host.documentHeadsChanged.on((event) => {
      if (event.documentId === documentId) {
        unsubscribe();
        resolve();
      }
    });
  });

const listHeads = async (host: AutomergeHost) => {
  const heads = new Map<DocumentId, string[]>();
  for await (const { documentId, heads: documentHeads } of host.listDocumentHeads()) {
    heads.set(documentId, documentHeads);
  }
  return heads;
};

describe('AutomergeHost heads cache', () => {
  test('a save fills the cache, so stored heads are answered without the engine', async ({ expect }) => {
    const host = await openHost();
    const engineHeads = vi.spyOn(host.subduction, 'getHeads');

    const lease = await host.createDoc<Text>({ text: 'saved' });
    const changed = nextHeadsChange(host, lease.documentId);
    await host.flush(Context.default());
    await changed;

    // The engine applies a record after its write returns, so the cache fills once the save has settled.
    await expect
      .poll(async () => {
        const calls = engineHeads.mock.calls.length;
        await host.getStoredHeads([lease.documentId]);
        return engineHeads.mock.calls.length === calls;
      })
      .toBe(true);
    const [stored] = await host.getStoredHeads([lease.documentId]);
    expect(stored).toEqual([...getHeads(lease.doc())].sort());
  });

  test('heads read before the engine applies a save are not cached', async ({ expect }) => {
    const host = await openHost();
    const lease = await host.createDoc<Text>({ text: 'one' });
    await host.flush(Context.default());
    await expect.poll(async () => (await listHeads(host)).get(lease.documentId)).toBeDefined();

    // A listing that runs as the edit's write lands reads the engine before it applies the edit.
    const listings: Promise<Map<DocumentId, string[]>>[] = [];
    const unsubscribe = host.documentsSaved.on(() => {
      listings.push(listHeads(host));
    });
    lease.change((doc) => {
      doc.text = 'two';
    });
    await host.flush(Context.default());
    unsubscribe();
    await Promise.all(listings);

    await expect
      .poll(async () => (await listHeads(host)).get(lease.documentId))
      .toEqual([...getHeads(lease.doc())].sort());
  });

  test('a removal drops the cached heads', async ({ expect }) => {
    const host = await openHost();
    const lease = await host.createDoc<Text>({ text: 'removed' });
    await host.flush(Context.default());
    const [before] = await host.getStoredHeads([lease.documentId]);
    expect(before).toBeDefined();
    lease[Symbol.dispose]();

    await host.removeDocument(lease.documentId);
    expect(await host.getStoredHeads([lease.documentId])).toEqual([undefined]);
    expect((await listHeads(host)).has(lease.documentId)).toBe(false);
  });

  test('a listing after the first serves the cache and still sees documents stored since', async ({ expect }) => {
    const host = await openHost();
    const first = await host.createDoc<Text>({ text: 'first' });
    await host.flush(Context.default());
    const engineAllHeads = vi.spyOn(host.subduction, 'getAllHeads');

    expect((await listHeads(host)).get(first.documentId)).toEqual([...getHeads(first.doc())].sort());
    const second = await host.createDoc<Text>({ text: 'second' });
    await host.flush(Context.default());
    const listed = await listHeads(host);

    expect(listed.get(second.documentId)).toEqual([...getHeads(second.doc())].sort());
    expect(listed.get(first.documentId)).toEqual([...getHeads(first.doc())].sort());
    expect(engineAllHeads).toHaveBeenCalledTimes(1);
  });

  test('replicated changes replace the cached heads', async ({ expect }) => {
    const writer = await openHost();
    const reader = await openHost();
    const network = await new TestReplicationNetwork().open();
    await writer.addReplicator(Context.default(), await network.createReplicator());
    await reader.addReplicator(Context.default(), await network.createReplicator());

    const source = await writer.createDoc<Text>({ text: 'one' });
    await writer.flush(Context.default());
    const replica = await reader.loadDoc<Text>(Context.default(), source.documentId, { timeout: 5_000 });
    expect(replica?.doc()?.text).toEqual('one');
    await expect
      .poll(async () => (await reader.getStoredHeads([source.documentId]))[0])
      .toEqual([...getHeads(source.doc())].sort());

    source.change((doc) => {
      doc.text = 'two';
    });
    await writer.flush(Context.default());
    const expected = [...getHeads(source.doc())].sort();
    await expect.poll(async () => (await reader.getStoredHeads([source.documentId]))[0]).toEqual(expected);
  });
});
