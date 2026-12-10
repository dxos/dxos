//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import { normalizeEmail } from '@dxos/extractor-lib';
import { Stage } from '@dxos/pipeline';
import { type Message } from '@dxos/types';

/** Messages per sender, keyed by the sender's normalized email. */
export type Counts = Record<string, number>;

/** The header row of a sender-count table. */
export const COUNTS_HEADER = ['Sender', 'Messages'] as const;

/**
 * Reads a sender-count table, as a sheet's Get range operation answers it (rows of `[sender, count]`), into counts.
 * Skips the header and any row whose count is not a number, so a table the user started by hand still adds up.
 */
export const parseCounts = (values: ReadonlyArray<ReadonlyArray<unknown>>): Counts => {
  const counts: Counts = {};
  for (const [sender, count] of values) {
    const email = typeof sender === 'string' ? normalizeEmail(sender) : undefined;
    const value = typeof count === 'number' ? count : typeof count === 'string' ? Number(count) : Number.NaN;
    if (email !== undefined && Number.isFinite(value)) {
      counts[email] = (counts[email] ?? 0) + value;
    }
  }
  return counts;
};

/** The table as A1-addressed cells for a sheet's Set range operation: the header, then the busiest sender first. */
export const countCells = (counts: Counts): Record<string, string | number> => {
  const rows = Object.entries(counts).toSorted(
    ([leftSender, left], [rightSender, right]) => right - left || leftSender.localeCompare(rightSender),
  );
  return Object.fromEntries([
    ['A1', COUNTS_HEADER[0]],
    ['B1', COUNTS_HEADER[1]],
    ...rows.flatMap(([sender, count], index) => [
      [`A${index + 2}`, sender],
      [`B${index + 2}`, count],
    ]),
  ]);
};

/** Large enough that the batch below closes only when the run's messages end. */
const WHOLE_RUN = Number.MAX_SAFE_INTEGER;

/**
 * Adds each new message to its sender's count in `counts` (the totals the last run wrote, which the script reads
 * first), then hands the new totals to `save` once, when the run's messages end. Reports a created artifact for each
 * sender seen for the first time. Calls no model.
 *
 * It counts only what `Source.feed` hands it, so each message is counted once however often the pipeline runs. It
 * writes once per run, after every stage before it has seen every message: in a pipeline whose other stages can
 * fail, put it last, so a failed run (which `Source.feed` reads again) has written no counts.
 */
export const senderCounts = <E, R>({
  counts,
  save,
}: {
  readonly counts: Counts;
  readonly save: (counts: Counts) => Effect.Effect<void, E, R>;
}): Stage.Stage<Message.Message, Message.Message, E, R> =>
  Stage.batch('count-senders', { size: WHOLE_RUN }, (messages: readonly Message.Message[]) =>
    Effect.gen(function* () {
      let added = 0;
      for (const message of messages) {
        const sender = normalizeEmail(message.sender?.email);
        if (sender === undefined) {
          continue;
        }
        if (counts[sender] === undefined) {
          added++;
        }
        counts[sender] = (counts[sender] ?? 0) + 1;
      }
      yield* save(counts);
      if (added > 0) {
        yield* Stage.created(added);
      }
      return messages;
    }),
  );
