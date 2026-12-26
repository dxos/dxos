//
// Copyright 2026 DXOS.org
//

import * as Clock from 'effect/Clock';
import * as Effect from 'effect/Effect';
import type * as Fiber from 'effect/Fiber';

import { type TextBlock } from '@dxos/pipeline-conversation';

/** A pause this long after an edit means that the writer is done for now. */
export const SETTLE_MS = 5_000;

/** Least time between two runs. */
export const INTERVAL_MS = 30_000;

/** Keys of the blocks that edits on this device made and removed. */
export type Activity = { readonly edited: readonly string[]; readonly removed: readonly string[] };

/** Text that is not changed but replaced, as an editor's is, so the same value is the same text. */
type Snapshot = { readonly toString: () => string };

export type ActivityMonitorOptions = {
  readonly blocksOf: (text: string) => readonly TextBlock[];
  readonly run: (activity: Activity) => Effect.Effect<void>;
};

export type ActivityMonitor = {
  /** Reports an edit made on this device. */
  readonly change: (before: Snapshot, after: Snapshot) => void;
  /** Runs what is pending, now. */
  readonly close: () => void;
};

/** Collects the edits made in one editor, and runs once the writer pauses. */
export const makeActivityMonitor = Effect.fnUntraced(function* ({ blocksOf, run }: ActivityMonitorOptions) {
  const fork = Effect.runForkWith(yield* Effect.context<never>());
  // Kept as texts and compared at the end, so that a keystroke costs nothing.
  let steps: { readonly before: Snapshot; after: Snapshot }[] = [];
  let timer: Fiber.Fiber<void> | undefined;
  let lastRun = Number.NEGATIVE_INFINITY;

  const flush = Effect.gen(function* () {
    const pending = steps;
    steps = [];
    const edited = new Set<string>();
    const removed = new Set<string>();
    for (const { before, after } of pending) {
      const old = new Set(blocksOf(before.toString()).map(({ key }) => key));
      const current = new Set(blocksOf(after.toString()).map(({ key }) => key));
      old.difference(current).forEach((key) => removed.add(key));
      current.difference(old).forEach((key) => edited.add(key));
    }
    if (edited.size > 0 || removed.size > 0) {
      lastRun = yield* Clock.currentTimeMillis;
      // On its own, so that the next edit does not stop it with the timer.
      fork(run({ edited: [...edited], removed: [...removed] }));
    }
  });

  return {
    change: (before, after) => {
      const last = steps.at(-1);
      // A change that arrived from elsewhere in between leaves a gap, and is left out of the comparison.
      if (last && last.after === before) {
        last.after = after;
      } else {
        steps.push({ before, after });
      }
      timer?.interruptUnsafe();
      timer = fork(
        Clock.currentTimeMillis.pipe(
          Effect.flatMap((now) => Effect.sleep(Math.max(SETTLE_MS, lastRun + INTERVAL_MS - now))),
          Effect.andThen(flush),
        ),
      );
    },
    close: () => {
      timer?.interruptUnsafe();
      fork(flush);
    },
  } satisfies ActivityMonitor;
});
