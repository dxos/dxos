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
  Pick<PullRequest.PullRequest, 'state' | 'headSha' | 'verdicts'>;

/** Follows a pull request the space does not store until the returned function is called. */
export type PullRequestLookup = (
  reference: PullRequestReference,
  onChange: (found: LookedUpPullRequest) => void,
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
  listeners: Set<(found: LookedUpPullRequest) => void>;
  readAt?: number;
  found?: LookedUpPullRequest;
};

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
  let running: Fiber.Fiber<void> | undefined;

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
    for (const found of answers) {
      const entry = entries.get(keyOf(found));
      if (entry) {
        entry.found = found;
        entry.listeners.forEach((listener) => listener(found));
      }
    }
  });

  const isWatched = () => [...entries.values()].some(({ listeners }) => listeners.size > 0);
  const start = () => {
    running ??= Effect.runFork(
      Effect.gen(function* () {
        while (isWatched()) {
          yield* Effect.sleep(Duration.millis(collectMs));
          yield* readStale;
        }
      }).pipe(Effect.ensuring(Effect.sync(() => (running = undefined)))),
    );
  };

  return (reference, onChange) => {
    const key = keyOf(reference);
    const entry: Entry = entries.get(key) ?? { reference, listeners: new Set() };
    entries.set(key, entry);
    entry.listeners.add(onChange);
    if (entry.found) {
      onChange(entry.found);
    }
    start();
    return () => {
      entry.listeners.delete(onChange);
    };
  };
};
