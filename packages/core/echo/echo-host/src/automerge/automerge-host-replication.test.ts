//
// Copyright 2026 DXOS.org
//

import { getHeads } from '@automerge/automerge';
import { describe, test, vi } from 'vitest';

import { asyncTimeout } from '@dxos/async';
import { Context } from '@dxos/context';
import { invariant } from '@dxos/invariant';

import {
  LinkNetwork,
  createHostRuntime,
  loadLeased,
  openHost,
  storeEvicted,
  waitForConnectedPeers,
} from './host-link-test-utils.ts';
import { SYNC_WINDOW_MS, createDenyGate, waitForDoc, waitForHostHeads } from './subduction-test-utils.ts';

/** Well inside the Subduction request deadline, so a round held to it by a silent peer cannot pass. */
const WITHIN_MS = 5_000;

type Text = { text?: string };
type Count = { count: number };
type Value = { value: number };
type Split = { fromFirst?: string; fromSecond?: string };

describe('AutomergeHost replication over links', () => {
  describe('topology', () => {
    test('a document and its later edits reach a host two links away through a relay', async ({ expect }) => {
      const author = await openHost();
      const relay = await openHost();
      const receiver = await openHost();
      const network = new LinkNetwork();
      await network.link(author, relay);
      await network.link(relay, receiver);

      using created = await author.createDoc<Count>({ count: 0 });
      // The relay serves only what its engine holds, so it is asked first.
      using relayed = await loadLeased<Count>(relay, created.documentId);
      await waitForDoc(relayed, (doc) => doc?.count === 0);
      using received = await loadLeased<Count>(receiver, created.documentId);
      await waitForDoc(received, (doc) => doc?.count === 0);

      // A change hash starting with a zero byte is a fragment boundary, shipped as a fragment rather than a commit.
      let count = 0;
      do {
        count++;
        created.change((doc) => {
          doc.count = count;
        });
      } while (!getHeads(created.doc()).some((head) => head.startsWith('00')) && count < 2_000);
      expect(getHeads(created.doc()).some((head) => head.startsWith('00'))).toBe(true);
      await author.flush(Context.default());

      await waitForDoc(received, (doc) => doc?.count === count);
    });

    test('collection sync carries a document down a chain of hosts', async () => {
      const source = await openHost();
      const middle = await openHost();
      const sink = await openHost();
      const network = new LinkNetwork();
      await network.link(source, middle);
      await network.link(middle, sink);

      using created = await source.createDoc<Text>({ text: 'chained' });
      const documentId = created.documentId;
      await source.flush(Context.default());
      const [expected] = await source.getHeads([documentId]);
      invariant(expected);

      await source.updateLocalCollectionState('collection', [documentId]);
      await middle.updateLocalCollectionState('collection', []);
      await sink.updateLocalCollectionState('collection', []);

      await waitForHostHeads(middle, documentId, expected);
      // The middle host lists the document once it holds it, which is what the sink diffs against.
      await middle.updateLocalCollectionState('collection', [documentId]);
      await waitForHostHeads(sink, documentId, expected);
    });

    test('a document stored before a restart replicates to a peer after it', async ({ expect }) => {
      const runtime = createHostRuntime();
      const first = await openHost({ runtime });
      const documentId = await (async () => {
        using created = await first.createDoc<Text>({ text: 'stored' });
        await first.flush(Context.default());
        return created.documentId;
      })();
      await first.close();

      const reopened = await openHost({ runtime });
      const peer = await openHost();
      const network = new LinkNetwork();
      await network.link(reopened, peer);

      using loaded = await loadLeased<Text>(peer, documentId);
      expect(loaded.doc().text).toEqual('stored');
    });

    test('a load waiting with no peer resolves once a holder connects', async ({ expect }) => {
      const holder = await openHost();
      const reader = await openHost();
      using created = await holder.createDoc<Text>({ text: 'late' });
      await holder.flush(Context.default());

      using waiting = reader.acquireDoc<Text>(created.documentId);
      expect(waiting.state).not.toEqual('ready');

      const network = new LinkNetwork();
      await network.link(holder, reader);
      await asyncTimeout(waiting.waitUntilReady(), WITHIN_MS);
      expect(waiting.doc().text).toEqual('late');
    });
  });

  describe('connection loss', () => {
    test('concurrent edits made while two hosts are partitioned converge once they reconnect', async ({ expect }) => {
      const first = await openHost();
      const second = await openHost();
      const network = new LinkNetwork();
      const link = await network.link(first, second);

      using created = await first.createDoc<Split>({ fromFirst: 'initial' });
      using mirrored = await loadLeased<Split>(second, created.documentId);
      await waitForDoc(mirrored, (doc) => doc?.fromFirst === 'initial');

      link.close();
      created.change((doc) => {
        doc.fromFirst = 'first-offline';
      });
      mirrored.change((doc) => {
        doc.fromSecond = 'second-offline';
      });
      expect(getHeads(created.doc()).some((head) => getHeads(mirrored.doc()).includes(head))).toBe(false);

      // Same hosts, so each end authenticates as the Subduction peer the other still remembers.
      link.open();
      await waitForDoc(mirrored, (doc) => doc?.fromFirst === 'first-offline');
      await waitForDoc(created, (doc) => doc?.fromSecond === 'second-offline');
    });

    test('edits made while a link drops frames reach the peer once it reconnects', async () => {
      const writer = await openHost();
      const reader = await openHost();
      const network = new LinkNetwork();
      const link = await network.link(writer, reader);

      using created = await writer.createDoc<Text>({ text: 'first' });
      using observed = await loadLeased<Text>(reader, created.documentId);
      await waitForDoc(observed, (doc) => doc?.text === 'first');

      // The rounds for these edits go out while the link is silent, so they are in flight when it is replaced.
      link.deliver = false;
      created.change((doc) => {
        doc.text = 'second';
      });
      created.change((doc) => {
        doc.text = 'third';
      });
      await writer.flush(Context.default());

      link.deliver = true;
      link.close();
      link.open();
      await waitForDoc(observed, (doc) => doc?.text === 'third', { timeout: WITHIN_MS });
    });

    test('a silent peer does not hold back edits for the others', async () => {
      const writer = await openHost();
      const silent = await openHost();
      const listener = await openHost();
      const network = new LinkNetwork();
      const silentLink = await network.link(writer, silent);
      await network.link(writer, listener);

      using created = await writer.createDoc<Text>({ text: 'first' });
      using silentCopy = await loadLeased<Text>(silent, created.documentId);
      using observed = await loadLeased<Text>(listener, created.documentId);
      await waitForDoc(silentCopy, (doc) => doc?.text === 'first');
      await waitForDoc(observed, (doc) => doc?.text === 'first');

      silentLink.deliver = false;
      created.change((doc) => {
        doc.text = 'second';
      });
      created.change((doc) => {
        doc.text = 'third';
      });

      await waitForDoc(observed, (doc) => doc?.text === 'third', { timeout: WITHIN_MS });
    });

    test('a peer whose handshake never completes does not hold back edits for the others', async () => {
      const writer = await openHost();
      const silent = await openHost();
      const listener = await openHost();
      const network = new LinkNetwork();
      const silentLink = await network.link(writer, silent);
      silentLink.deliver = false;
      await network.link(writer, listener);

      using created = await writer.createDoc<Text>({ text: 'first' });
      using observed = await loadLeased<Text>(listener, created.documentId);
      await waitForDoc(observed, (doc) => doc?.text === 'first');

      created.change((doc) => {
        doc.text = 'second';
      });
      await waitForDoc(observed, (doc) => doc?.text === 'second', { timeout: WITHIN_MS });
    });
  });

  describe('slow and silent peers', () => {
    test('a document loads from the holder while another connected peer never answers', async ({ expect }) => {
      const reader = await openHost();
      const holder = await openHost();
      const silent = await openHost();
      const [documentId] = await storeEvicted(expect, [holder], [{ value: 0 }]);
      const network = new LinkNetwork();
      await network.link(reader, holder);
      const silentLink = await network.link(reader, silent);
      await waitForConnectedPeers(expect, reader, 2);
      silentLink.deliver = false;

      using loaded = await loadLeased<Value>(reader, documentId, { timeout: WITHIN_MS });
      expect(loaded.doc().value).toBe(0);
    });

    test('a document on disk loads while the connected peer never answers', async ({ expect }) => {
      const runtime = createHostRuntime();
      const writer = await openHost({ runtime });
      const documentId = await (async () => {
        using created = await writer.createDoc<Value>({ value: 42 });
        await writer.flush(Context.default());
        return created.documentId;
      })();
      await writer.close();

      const reader = await openHost({ runtime });
      const silent = await openHost();
      const network = new LinkNetwork();
      const link = await network.link(reader, silent);
      await waitForConnectedPeers(expect, reader, 1);
      link.deliver = false;

      using loaded = await loadLeased<Value>(reader, documentId, { timeout: WITHIN_MS });
      expect(loaded.doc().value).toBe(42);
    });

    test('a peer on a slow link does not hold back a bulk load', { timeout: 60_000 }, async ({ expect }) => {
      const reader = await openHost();
      const holder = await openHost();
      const slow = await openHost();
      // Both hold every document, as a mesh peer does next to EDGE.
      const documentIds = await storeEvicted(
        expect,
        [holder, slow],
        Array.from({ length: 150 }, (_, value) => ({ value })),
      );
      const network = new LinkNetwork();
      await network.link(reader, holder);
      await network.link(reader, slow, { frameDelayMs: 100 });
      await waitForConnectedPeers(expect, reader, 2);

      const loaded = await Promise.all(
        documentIds.map((documentId) =>
          reader.loadDoc<Value>(Context.default(), documentId, { timeout: 2 * WITHIN_MS }),
        ),
      );
      try {
        expect(loaded.map((lease) => lease?.doc().value)).toEqual(documentIds.map((_, value) => value));
      } finally {
        loaded.forEach((lease) => lease?.[Symbol.dispose]());
      }
    });

    test('a document loads when a peer without it answers before the holder', async ({ expect }) => {
      const reader = await openHost();
      const holder = await openHost();
      const empty = await openHost();
      const [documentId] = await storeEvicted(expect, [holder], [{ value: 0 }]);
      const network = new LinkNetwork();
      await network.link(reader, holder, { frameDelayMs: 200 });
      await network.link(reader, empty);
      await waitForConnectedPeers(expect, reader, 2);

      using loaded = await loadLeased<Value>(reader, documentId, { timeout: SYNC_WINDOW_MS });
      expect(loaded.doc().value).toBe(0);
    });

    test('a slow peer receives every edit made while its earlier sync was running', async ({ expect }) => {
      const writer = await openHost();
      const slow = await openHost();
      const network = new LinkNetwork();
      await network.link(writer, slow, { frameDelayMs: 200 });
      await waitForConnectedPeers(expect, writer, 1);

      using created = await writer.createDoc<Value>({ value: 0 });
      for (let value = 1; value < 5; value++) {
        created.change((doc) => {
          doc.value = value;
        });
        await writer.flush(Context.default());
      }
      const [expected] = await writer.getHeads([created.documentId]);
      invariant(expected);

      // The slow host never opens the document, so only what the writer sent can reach its store.
      await waitForHostHeads(slow, created.documentId, expected);
    });

    test('pulling documents a host never stored does not list every stored id', async ({ expect }) => {
      const reader = await openHost();
      const holder = await openHost();
      // The reader already stores documents of its own, as a device does for its other spaces.
      for (let value = 0; value < 20; value++) {
        using created = await reader.createDoc<Value>({ value });
      }
      await reader.flush(Context.default());
      const documentIds = await storeEvicted(
        expect,
        [holder],
        Array.from({ length: 20 }, (_, value) => ({ value })),
      );
      const network = new LinkNetwork();
      await network.link(reader, holder);
      await waitForConnectedPeers(expect, reader, 1);

      // Listing the id range is O(stored documents); once per pulled document it made a fresh device's start O(N²).
      const list = vi.spyOn(reader.storage, 'list');
      const loaded = await Promise.all(
        documentIds.map((documentId) => reader.loadDoc<Value>(Context.default(), documentId, { timeout: WITHIN_MS })),
      );
      loaded.forEach((lease) => lease?.[Symbol.dispose]());
      expect(loaded.every((lease) => lease !== null)).toBe(true);
      expect(list.mock.calls.filter(([prefix]) => prefix.startsWith('subduction/ids/'))).toEqual([]);
    });
  });

  describe('sync policy recovery', () => {
    test('a refused document syncs once the holder lists it in a collection', async ({ expect }) => {
      const holder = await openHost();
      const reader = await openHost();
      const network = new LinkNetwork();
      const link = await network.link(holder, reader);
      let listed = false;
      const gate = createDenyGate();
      link.setPolicy(holder, () => listed || gate.refuse());

      using created = await holder.createDoc<Text>({ text: 'gated' });
      using waiting = reader.acquireDoc<Text>(created.documentId);
      await gate.waitForDenial();
      expect(waiting.state).not.toEqual('ready');

      listed = true;
      await holder.updateLocalCollectionState('collection', [created.documentId]);
      await asyncTimeout(waiting.waitUntilReady(), WITHIN_MS);
      expect(waiting.doc().text).toEqual('gated');
    });

    // Fails: a grant re-syncs only documents the holder has open, and the reader's settled lookup never asks again.
    test.fails('a refused document the holder has evicted syncs once the holder lists it', async ({ expect }) => {
      const holder = await openHost();
      const reader = await openHost();
      const network = new LinkNetwork();
      const link = await network.link(holder, reader);
      let listed = false;
      const gate = createDenyGate();
      link.setPolicy(holder, () => listed || gate.refuse());

      const [documentId] = await storeEvicted(expect, [holder], [{ text: 'gated' }]);
      using waiting = reader.acquireDoc<Text>(documentId);
      await gate.waitForDenial();
      expect(waiting.state).not.toEqual('ready');

      listed = true;
      await holder.updateLocalCollectionState('collection', [documentId]);
      await asyncTimeout(waiting.waitUntilReady(), WITHIN_MS);
      expect(waiting.doc().text).toEqual('gated');
    });

    // Fails: unbind drops entries the engine still observes for an open document, so the rebind re-runs none.
    test.fails('a refused document syncs once the peer reconnects', async ({ expect }) => {
      const holder = await openHost();
      const reader = await openHost();
      const network = new LinkNetwork();
      const link = await network.link(holder, reader);
      let allowed = false;
      const gate = createDenyGate();
      link.setPolicy(holder, () => allowed || gate.refuse());

      using created = await holder.createDoc<Text>({ text: 'gated' });
      using waiting = reader.acquireDoc<Text>(created.documentId);
      await gate.waitForDenial();

      // Nothing tells the holder the decision changed; binding the peer again re-runs it.
      allowed = true;
      link.close();
      link.open();
      await asyncTimeout(waiting.waitUntilReady(), WITHIN_MS);
      expect(waiting.doc().text).toEqual('gated');
    });

    test('edits from a peer refused the document are not accepted', async ({ expect }) => {
      const holder = await openHost();
      const peer = await openHost();
      const witness = await openHost();
      using created = await holder.createDoc<Text>({ text: 'initial' });
      await holder.flush(Context.default());
      const [initial] = await holder.getHeads([created.documentId]);
      invariant(initial);

      const network = new LinkNetwork();
      const refused = await network.link(holder, peer);
      const gate = createDenyGate();
      refused.setPolicy(holder, () => gate.refuse());
      // The witness proves the peer's edit left it, so the holder's unchanged heads are not a slow link.
      await network.link(peer, witness);

      using copy = await peer.createDoc<Text>(created.doc(), { documentId: created.documentId, preserveHistory: true });
      await copy.waitUntilReady();
      using witnessed = await loadLeased<Text>(witness, created.documentId);
      copy.change((doc) => {
        doc.text = 'from-peer';
      });
      await waitForDoc(witnessed, (doc) => doc?.text === 'from-peer');
      await gate.waitForDenial();

      const [after] = await holder.getHeads([created.documentId]);
      expect(after).toEqual(initial);
      expect(created.doc().text).toEqual('initial');
    });
  });
});
