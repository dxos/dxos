//
// Copyright 2026 DXOS.org
//

import { type DocumentId, type Heads } from '@automerge/automerge-repo';
import { type ExpectStatic } from 'vitest';

import { Trigger } from '@dxos/async';

import { type AutomergeHost } from './automerge-host.ts';

/**
 * Window for an assertion that waits on subduction doing its work.
 *
 * Every such wait is event-driven or polled, so this is a ceiling on how long a stuck sync takes to
 * report, never time the suite spends when healthy — a passing wait returns as soon as its condition
 * holds. It was 5 s, which is only ~2x the slowest test in the suite (2.5 s including teardown), and
 * CI blew through it three times in one day on a loaded shard: the failures landed at 5.17-5.22 s,
 * i.e. exactly this budget rather than the thing under test. 15 s restores real headroom while still
 * failing well inside the job.
 */
export const SYNC_WINDOW_MS = 15_000;

/**
 * Window for the handful of negative tests whose subject is that NOTHING happens — no transport at
 * all, or no handshake to observe — so there is no event to wait on and the window IS the
 * assertion. Every other negative assertion waits for the refusal itself; see {@link createDenyGate}.
 */
export const NO_TRAFFIC_WINDOW_MS = 500;

/**
 * Drains until the document is evicted: eviction waits out a sync round still pending on it, so one
 * forced drain can leave it resident.
 */
export const waitForEviction = async (expect: ExpectStatic, host: AutomergeHost, documentId: DocumentId) => {
  await expect
    .poll(
      async () => {
        await host.drainEvictions();
        return host.loadedDocumentIds.includes(documentId);
      },
      { timeout: SYNC_WINDOW_MS },
    )
    .toBe(false);
};

/** Resolves once the document satisfies `predicate`, re-checked on each change event and once it is ready. */
export const waitForDoc = async <T>(
  handle: {
    doc(): T | undefined;
    on(event: 'change', listener: () => void): unknown;
    off(event: 'change', listener: () => void): unknown;
    waitUntilReady?(): Promise<void>;
  },
  predicate: (doc: T | undefined) => boolean,
  { timeout = SYNC_WINDOW_MS }: { timeout?: number } = {},
): Promise<void> => {
  const trigger = new Trigger();
  const check = () => {
    if (predicate(handle.doc())) {
      trigger.wake();
    }
  };
  handle.on('change', check);
  try {
    check();
    // A lease that becomes ready already holding its full content fires no `change`.
    const ready = handle.waitUntilReady?.().then(check);
    await Promise.all([trigger.wait({ timeout }), ready]);
  } finally {
    handle.off('change', check);
  }
};

/** Resolves once `host` holds exactly `expected` heads for the document. */
export const waitForHostHeads = async (
  host: AutomergeHost,
  documentId: DocumentId,
  expected: Heads,
  { timeout = SYNC_WINDOW_MS }: { timeout?: number } = {},
): Promise<void> => {
  const key = (heads: readonly string[]) => [...heads].sort().join(',');
  const matches = (heads: readonly string[] | undefined) => heads !== undefined && key(heads) === key(expected);
  const trigger = new Trigger();
  // Subscribed before reading, so no change is missed.
  const unsubscribe = host.documentHeadsChanged.on((event) => {
    if (event.documentId === documentId && matches(event.heads)) {
      trigger.wake();
    }
  });
  try {
    const [current] = await host.getHeads([documentId]);
    if (!matches(current)) {
      await trigger.wait({ timeout });
    }
  } finally {
    unsubscribe();
  }
};

/**
 * A policy denial that latches when it fires.
 *
 * Lets a negative assertion rest on the refusal having happened — the peer asked and was told no —
 * instead of on a guessed delay that is either too short on a loaded box or wasted time on an idle
 * one. It also fails loudly if the denial never fires, where a sleep would have passed vacuously.
 */
export const createDenyGate = (message = 'denied') => {
  const refused = new Trigger();
  return {
    /** Body for a policy hook: latches the refusal, then refuses. */
    deny: (): never => {
      refused.wake();
      throw new Error(message);
    },
    /** Same, for a predicate that denies by returning `false` rather than throwing. */
    refuse: (): boolean => {
      refused.wake();
      return false;
    },
    /** Resolve as soon as the gate has refused. */
    waitForDenial: (): Promise<void> => refused.wait({ timeout: SYNC_WINDOW_MS }),
  };
};
