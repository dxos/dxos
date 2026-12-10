//
// Copyright 2026 DXOS.org
//

import { save } from '@automerge/automerge';
import { type DocumentId } from '@automerge/automerge-repo';
import { type ExpectStatic, onTestFinished } from 'vitest';

import { sleep } from '@dxos/async';
import { Context } from '@dxos/context';
import { invariant } from '@dxos/invariant';

import { createTestSqliteRuntime } from '../testing/index.ts';
import { AutomergeHost, type AutomergeHostProps, type LoadDocOptions } from './automerge-host.ts';
import { type DocumentLease } from './document-lease.ts';
import {
  type AutomergeReplicator,
  type AutomergeReplicatorConnection,
  type AutomergeReplicatorContext,
  type ReplicatorConnectionMessage,
  type ShouldAdvertiseProps,
} from './echo-replicator.ts';
import { SYNC_WINDOW_MS, waitForEviction } from './subduction-test-utils.ts';

type HostRuntime = AutomergeHostProps['runtime'];

/** An in-memory SQLite runtime disposed when the test finishes, so a host can be reopened on the same storage. */
export const createHostRuntime = (): HostRuntime => {
  const { runtime, dispose } = createTestSqliteRuntime(':memory:');
  onTestFinished(() => dispose());
  return runtime;
};

/** Opens a host, closed when the test finishes unless the test closed it first. */
export const openHost = async ({
  runtime = createHostRuntime(),
  ...props
}: Partial<AutomergeHostProps> = {}): Promise<AutomergeHost> => {
  const host = new AutomergeHost({ runtime, ...props });
  await host.open();
  onTestFinished(async () => {
    if (host.isOpen) {
      await host.close();
    }
  });
  return host;
};

/** Leases a document that must load, failing the test rather than returning null. */
export const loadLeased = async <T>(
  host: AutomergeHost,
  documentId: DocumentId,
  options?: LoadDocOptions,
): Promise<DocumentLease<T>> => {
  const lease = await host.loadDoc<T>(Context.default(), documentId, options);
  invariant(lease, `Document ${documentId} did not load.`);
  return lease;
};

/** Stores one document per value on every holder and evicts them, so a peer gets them only by asking. */
export const storeEvicted = async <T>(
  expect: ExpectStatic,
  holders: AutomergeHost[],
  values: T[],
): Promise<DocumentId[]> => {
  const [creator, ...copies] = holders;
  const documentIds: DocumentId[] = [];
  for (const value of values) {
    using created = await creator.createDoc<T>(value);
    for (const copy of copies) {
      using imported = await copy.createDoc<T>(save(created.doc()), {
        documentId: created.documentId,
        preserveHistory: true,
      });
      await imported.waitUntilReady();
    }
    documentIds.push(created.documentId);
  }
  for (const holder of holders) {
    await holder.flush(Context.default());
    for (const documentId of documentIds) {
      await waitForEviction(expect, holder, documentId);
    }
  }
  return documentIds;
};

/** Resolves once `host`'s engine holds an authenticated connection to `count` peers. */
export const waitForConnectedPeers = async (expect: ExpectStatic, host: AutomergeHost, count: number) => {
  await expect
    .poll(async () => (await host.subduction.getConnectedPeerIds()).length, { timeout: SYNC_WINDOW_MS })
    .toBe(count);
};

/** Decides, on one end of a link, whether the other end may exchange a document with it. */
export type LinkPolicy = (props: ShouldAdvertiseProps) => boolean;

export type LinkOptions = {
  /** Delay per frame, applied in order, so the link carries one message per delay like a slow mesh path. */
  frameDelayMs?: number;
};

/**
 * Pairwise links between hosts, each a replicator connection whose frames a test can delay or drop.
 *
 * Unlike `TestReplicationNetwork`, which connects every replicator to every other, a link joins exactly two
 * hosts, so a chain or star topology is spelled out link by link.
 */
export class LinkNetwork {
  readonly #replicators = new Map<AutomergeHost, LinkReplicator>();
  readonly #links = new Set<Link>();

  constructor() {
    onTestFinished(() => this.close());
  }

  /** Joins two hosts with an open link. */
  async link(first: AutomergeHost, second: AutomergeHost, options: LinkOptions = {}): Promise<Link> {
    const link = new Link(await this.#replicator(first), await this.#replicator(second), options);
    this.#links.add(link);
    link.open();
    return link;
  }

  close(): void {
    for (const link of this.#links) {
      if (link.isOpen) {
        link.close();
      }
    }
    this.#links.clear();
  }

  async #replicator(host: AutomergeHost): Promise<LinkReplicator> {
    let replicator = this.#replicators.get(host);
    if (!replicator) {
      replicator = new LinkReplicator(host);
      this.#replicators.set(host, replicator);
      await host.addReplicator(Context.default(), replicator);
    }
    return replicator;
  }
}

/** A connection between two hosts that can be closed and opened again, as a peer that drops off and returns. */
export class Link {
  /** While false, frames are dropped in both directions: the peer stays connected and never answers. */
  deliver = true;

  readonly #ends: [LinkReplicator, LinkReplicator];
  readonly #options: LinkOptions;
  readonly #policies = new Map<AutomergeHost, LinkPolicy>();
  #connections: [AutomergeReplicatorConnection, AutomergeReplicatorConnection] | undefined;

  constructor(first: LinkReplicator, second: LinkReplicator, options: LinkOptions) {
    this.#ends = [first, second];
    this.#options = options;
  }

  get isOpen(): boolean {
    return this.#connections !== undefined;
  }

  /** Sets what `host` lets the other end exchange; read on every decision, so a test can change it later. */
  setPolicy(host: AutomergeHost, policy: LinkPolicy): void {
    this.#policies.set(host, policy);
  }

  /** Tells `host` the other end's access changed, as the mesh replicator does when a device is authorized. */
  authScopeChanged(host: AutomergeHost): void {
    const index = this.#ends.findIndex((end) => end.host === host);
    const connection = this.#connections?.[index];
    if (connection) {
      this.#ends[index].context.onConnectionAuthScopeChanged(connection);
    }
  }

  open(): void {
    if (this.#connections) {
      return;
    }
    const [first, second] = this.#ends;
    const toSecond = this.#pipe();
    const toFirst = this.#pipe();
    const connections: [AutomergeReplicatorConnection, AutomergeReplicatorConnection] = [
      this.#connection(first, second, toFirst.readable, toSecond.writable),
      this.#connection(second, first, toSecond.readable, toFirst.writable),
    ];
    this.#connections = connections;
    first.context.onConnectionOpen(connections[0]);
    second.context.onConnectionOpen(connections[1]);
  }

  close(): void {
    const connections = this.#connections;
    if (!connections) {
      return;
    }
    this.#connections = undefined;
    this.#ends.forEach((end, index) => {
      if (end.connected) {
        end.context.onConnectionClosed(connections[index]);
      }
    });
  }

  #connection(
    local: LinkReplicator,
    remote: LinkReplicator,
    readable: ReadableStream<ReplicatorConnectionMessage>,
    writable: WritableStream<ReplicatorConnectionMessage>,
  ): AutomergeReplicatorConnection {
    return {
      peerId: remote.context.peerId,
      readable,
      writable,
      shouldAdvertise: async (props) => this.#policies.get(local.host)?.(props) ?? true,
      shouldSyncCollection: () => true,
    };
  }

  #pipe(): TransformStream<ReplicatorConnectionMessage, ReplicatorConnectionMessage> {
    const { frameDelayMs } = this.#options;
    return new TransformStream({
      transform: async (message, controller) => {
        if (frameDelayMs !== undefined) {
          await sleep(frameDelayMs);
        }
        if (this.deliver) {
          controller.enqueue(message);
        }
      },
    });
  }
}

class LinkReplicator implements AutomergeReplicator {
  #context: AutomergeReplicatorContext | undefined;

  constructor(readonly host: AutomergeHost) {}

  get connected(): boolean {
    return this.#context !== undefined;
  }

  get context(): AutomergeReplicatorContext {
    if (!this.#context) {
      throw new Error('Link replicator is not connected to its host.');
    }
    return this.#context;
  }

  async connect(_ctx: Context, context: AutomergeReplicatorContext): Promise<void> {
    this.#context = context;
  }

  async disconnect(): Promise<void> {
    this.#context = undefined;
  }
}
