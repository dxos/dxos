//
// Copyright 2026 DXOS.org
//

import { type DocumentId, type PeerId } from '@automerge/automerge-repo';
import { type SyncPolicy, type SyncRuleSignal, syncRule } from '@automerge/automerge-repo-subduction';

import { Trigger } from '@dxos/async';
import { log } from '@dxos/log';

import { sedimentreeHexToDocumentId } from './sedimentree-ids.ts';
import { type SubductionPeerBinding } from './subduction-network.ts';

/** How long a check waits for the replicator peer behind a Subduction peer whose handshake is still settling. */
const BINDING_TIMEOUT_MS = 10_000;

export type DocumentSyncPolicyProps = {
  /** Whether `peerId` may exchange `documentId` with us, in either direction. */
  isAllowed: (documentId: DocumentId, peerId: PeerId) => Promise<boolean>;
};

type Entry = {
  documentId: DocumentId;
  subductionPeerId: string;
  signal: SyncRuleSignal & { set(rule: { access: boolean }): void };
  /** Resolves once the first decision is in the signal. */
  decided: Promise<SyncRuleSignal>;
};

/**
 * The Subduction backend's {@link SyncPolicy}: one settable signal per (document, peer), so the engine sees a
 * decision change instead of having to ask again. A denial stops the document moving in both directions, so a
 * decision that can change — the document joining a collection, the peer gaining access — must be re-run by the
 * host through {@link reevaluate}; the engine then syncs an open document on its own.
 */
export class DocumentSyncPolicy {
  readonly #props: DocumentSyncPolicyProps;
  /** Subduction peer (hex) -> the replicator peer its handshake ran over. */
  readonly #bindings = new Map<string, PeerId>();
  readonly #bindingWaiters = new Map<string, Trigger<PeerId | undefined>>();
  /** Subduction peer -> sedimentree id -> entry. */
  readonly #entries = new Map<string, Map<string, Entry>>();

  constructor(props: DocumentSyncPolicyProps) {
    this.#props = props;
  }

  readonly policy: SyncPolicy = (treeId, subductionPeerId) => {
    const existing = this.#entries.get(subductionPeerId)?.get(treeId);
    if (existing) {
      return existing.decided;
    }
    const signal = syncRule({ access: false });
    const entry: Entry = {
      documentId: sedimentreeHexToDocumentId(treeId),
      subductionPeerId,
      signal,
      decided: Promise.resolve(signal),
    };
    entry.decided = this.#decide(entry).then(() => signal);
    let byTree = this.#entries.get(subductionPeerId);
    if (!byTree) {
      byTree = new Map();
      this.#entries.set(subductionPeerId, byTree);
    }
    byTree.set(treeId, entry);
    return entry.decided;
  };

  /** The replicator peer a Subduction peer authenticated over, once its handshake has completed. */
  getPeerId(subductionPeerId: string): PeerId | undefined {
    return this.#bindings.get(subductionPeerId);
  }

  /** Resolves with the documents the binding granted to checks that had given up waiting for it. */
  bind({ subductionPeerId, peerId }: SubductionPeerBinding): Promise<DocumentId[]> {
    this.#bindings.set(subductionPeerId, peerId);
    this.#bindingWaiters.get(subductionPeerId)?.wake(peerId);
    this.#bindingWaiters.delete(subductionPeerId);
    return this.reevaluate((entry) => entry.subductionPeerId === subductionPeerId && !entry.access);
  }

  /**
   * Drops the binding and keeps the peer's decisions: the engine holds the signal it got for an open document across
   * a reconnect and does not ask again, so {@link bind} must find a denial to re-run. {@link forget} prunes them.
   */
  unbind({ subductionPeerId, peerId }: SubductionPeerBinding): void {
    if (this.#bindings.get(subductionPeerId) === peerId) {
      this.#bindings.delete(subductionPeerId);
    }
  }

  /** Drops the decisions for a document the host no longer holds open. */
  forget(documentId: DocumentId): void {
    for (const byTree of this.#entries.values()) {
      for (const [treeId, entry] of byTree) {
        if (entry.documentId === documentId) {
          byTree.delete(treeId);
        }
      }
    }
  }

  /**
   * Re-runs the decisions `filter` selects, all of them by default. Resolves with the documents whose access was
   * granted by this run.
   */
  async reevaluate(
    filter: (entry: { documentId: DocumentId; subductionPeerId: string; access: boolean }) => boolean = () => true,
  ): Promise<DocumentId[]> {
    const granted: DocumentId[] = [];
    const entries = Array.from(this.#entries.values()).flatMap((byTree) => Array.from(byTree.values()));
    await Promise.all(
      entries
        .filter((entry) =>
          filter({
            documentId: entry.documentId,
            subductionPeerId: entry.subductionPeerId,
            access: entry.signal.value.access,
          }),
        )
        .map(async (entry) => {
          const before = entry.signal.value.access;
          await this.#decide(entry);
          if (!before && entry.signal.value.access) {
            granted.push(entry.documentId);
          }
        }),
    );
    return granted;
  }

  async #decide(entry: Entry): Promise<void> {
    let access = false;
    try {
      const peerId = await this.#waitForBinding(entry.subductionPeerId);
      if (peerId) {
        access = await this.#props.isAllowed(entry.documentId, peerId);
      } else {
        log.warn('subduction sync policy: peer never bound to a replicator connection; denying', {
          documentId: entry.documentId,
          subductionPeerId: entry.subductionPeerId,
        });
      }
    } catch (err) {
      log.catch(err);
    }
    log.verbose('subduction sync policy', {
      documentId: entry.documentId,
      subductionPeerId: entry.subductionPeerId,
      access,
    });
    if (entry.signal.value.access !== access) {
      entry.signal.set({ access });
    }
  }

  async #waitForBinding(subductionPeerId: string): Promise<PeerId | undefined> {
    const bound = this.#bindings.get(subductionPeerId);
    if (bound) {
      return bound;
    }
    let waiter = this.#bindingWaiters.get(subductionPeerId);
    if (!waiter) {
      waiter = new Trigger<PeerId | undefined>();
      this.#bindingWaiters.set(subductionPeerId, waiter);
    }
    try {
      return await waiter.wait({ timeout: BINDING_TIMEOUT_MS });
    } catch {
      return undefined;
    }
  }
}
