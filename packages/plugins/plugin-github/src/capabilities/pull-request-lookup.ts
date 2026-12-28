//
// Copyright 2026 DXOS.org
//

import * as Duration from 'effect/Duration';
import * as Effect from 'effect/Effect';
import * as Fiber from 'effect/Fiber';

import { log } from '@dxos/log';
import { type PullRequest } from '@dxos/types';

import { type PullRequestReference } from '../github-link.ts';
import { REFRESH_INTERVAL_MS } from '../operations/refresh.ts';

/** What a lookup tells of a pull request the space does not store. */
export type LookedUpPullRequest = PullRequestReference &
  Pick<PullRequest.PullRequest, 'state' | 'headSha' | 'updatedAt' | 'reviews'>;

/** Follows a pull request the space does not store until the returned function is called. */
export type PullRequestLookup = (
  reference: PullRequestReference,
  /** Called with undefined when a later read no longer answers for it, so nothing old stays on screen. */
  onChange: (found: LookedUpPullRequest | undefined) => void,
) => () => void;

export type PullRequestLookupOptions = {
  /** Reads several pull requests at once, leaving out the ones it cannot reach. */
  read: (references: readonly PullRequestReference[]) => Promise<readonly LookedUpPullRequest[]>;
  /** Whether to skip a repeat read, e.g. while nobody can see the page. */
  paused?: () => boolean;
  /** Wait for a page's other links, so they share one read. */
  collectMs?: number;
  /** How long an answer stands. */
  intervalMs?: number;
};

type Entry = {
  reference: PullRequestReference;
  listeners: Set<(found: LookedUpPullRequest | undefined) => void>;
  readAt?: number;
  found?: LookedUpPullRequest;
};

/** How long a hidden page waits before it checks again whether it is seen. */
const HIDDEN_RETRY_MS = 5_000;

const keyOf = ({ owner, repo, number }: PullRequestReference) => `${owner}/${repo}#${number}`.toLowerCase();

/**
 * Reads the pull requests that mounted links name, all in one batch, and reads them again on the refresh
 * interval while a link is mounted. An answer outlives its link for that long, so a page that re-renders
 * does not read it again.
 */
export const createPullRequestLookup = ({
  read,
  paused = () => false,
  collectMs = 500,
  intervalMs = REFRESH_INTERVAL_MS,
}: PullRequestLookupOptions): PullRequestLookup => {
  const entries = new Map<string, Entry>();
  let next: { at: number; fiber: Fiber.Fiber<void> } | undefined;
  let reading = false;

  const isStale = ({ readAt }: Entry) => readAt === undefined || Date.now() - readAt >= intervalMs;

  const readStale = Effect.gen(function* () {
    for (const [key, entry] of entries) {
      if (entry.listeners.size === 0 && isStale(entry)) {
        entries.delete(key);
      }
    }
    const due = [...entries.values()].filter((entry) => entry.listeners.size > 0 && isStale(entry));
    if (due.length === 0 || paused()) {
      return;
    }
    due.forEach((entry) => (entry.readAt = Date.now()));
    const answers = yield* Effect.tryPromise(() => read(due.map(({ reference }) => reference))).pipe(
      Effect.catch((error) =>
        Effect.sync((): readonly LookedUpPullRequest[] => {
          log.info('pull request lookup failed', { error });
          return [];
        }),
      ),
    );
    const found = new Map(answers.map((answer) => [keyOf(answer), answer]));
    for (const entry of due) {
      const answer = found.get(keyOf(entry.reference));
      if (answer || entry.found) {
        entry.found = answer;
        entry.listeners.forEach((listener) => listener(answer));
      }
    }
  });

  /** When the next read is due: once an answer of a mounted link expires, or later while the page is hidden. */
  const nextDelay = (): number | undefined => {
    const watched = [...entries.values()].filter(({ listeners }) => listeners.size > 0);
    if (watched.length === 0) {
      return undefined;
    }
    const expiry = Math.min(...watched.map(({ readAt = 0 }) => readAt + intervalMs - Date.now()));
    return Math.max(expiry, paused() ? HIDDEN_RETRY_MS : collectMs);
  };

  const schedule = (delay: number) => {
    const at = Date.now() + delay;
    if (reading || (next && next.at <= at)) {
      return;
    }
    if (next) {
      Effect.runFork(Fiber.interrupt(next.fiber));
    }
    next = { at, fiber: Effect.runFork(Effect.sleep(Duration.millis(delay)).pipe(Effect.andThen(run))) };
  };

  const run = Effect.suspend(() => {
    next = undefined;
    reading = true;
    return readStale;
  }).pipe(
    Effect.ensuring(
      Effect.sync(() => {
        reading = false;
        const delay = nextDelay();
        if (delay !== undefined) {
          schedule(delay);
        }
      }),
    ),
  );

  return (reference, onChange) => {
    const key = keyOf(reference);
    const entry: Entry = entries.get(key) ?? { reference, listeners: new Set() };
    entries.set(key, entry);
    entry.listeners.add(onChange);
    if (entry.found) {
      onChange(entry.found);
    }
    // A fresh answer still expires, and the last read may have ended while nothing was mounted.
    schedule(isStale(entry) ? collectMs : (entry.readAt ?? 0) + intervalMs - Date.now());
    return () => {
      entry.listeners.delete(onChange);
    };
  };
};
