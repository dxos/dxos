//
// Copyright 2026 DXOS.org
//

import type * as Effect from 'effect/Effect';

import type * as Reducer from '@dxos/compute/Reducer';
import type * as Trajectory from '@dxos/compute/Trajectory';
import { type ContentBlock, type Message } from '@dxos/types';

/** Share of the context window a request may fill before the start of the conversation is summarized. */
export const COMPACT_AT = 0.8;

/** Turns a compaction leaves as they are, the one in progress included, so the agent can build on what it just did. */
export const KEEP_TURNS = 5;

/** Share of the window a request is brought down to when the last {@link KEEP_TURNS} turns are too large to stay. */
export const COMPACT_TO = 0.5;

/** Share of the window whose newest messages stay as they are even then. */
export const KEEP_NEWEST = 0.1;

/** Share of the window a range must hold to be worth a summary; also how much a request grows before a new attempt. */
export const MIN_RANGE = 0.05;

/** Where a request that writes its messages to a conversation keeps the summaries, for the turns and threads after it. */
export type CompactionStore = {
  /** What other threads and turns have summarized by now, and which messages one summary may cover together. */
  readonly load: Effect.Effect<{
    readonly compactions: readonly Reducer.Compaction[];
    /**
     * The part of the conversation (main, a thread) each message stands in, by message id. A summary covers messages of
     * one part, since another thread's work may come to stand between two parts; a message in no part is never covered.
     */
    readonly parts: ReadonlyMap<string, string>;
  }>;
  /** Records a summary; the messages it covers stay in the conversation. */
  readonly write: (compaction: Omit<Reducer.Compaction, 'id'>) => Effect.Effect<Trajectory.EventId>;
  /** Runs one compaction of the conversation at a time, so a thread that waits takes the other's summary. */
  readonly exclusive: <A, E, R>(effect: Effect.Effect<A, E, R>) => Effect.Effect<A, E, R>;
};

/** One message of the conversation a request is about to send. */
export type PlanItem = {
  readonly message: Message.Message;
  readonly tokens: number;
  /** See {@link CompactionStore.load}; none for a message that must stay as it is, such as the prompt being answered. */
  readonly part?: string;
  /** Written by the turn in progress. */
  readonly current?: boolean;
  /** Is itself a summary, so summarizing it alone frees nothing. */
  readonly summary?: boolean;
};

/** Messages to summarize together, by index, both inclusive. */
export type Range = { readonly from: number; readonly to: number };

/**
 * The ranges to summarize when a request of `total` tokens passes `limit`, oldest first: everything before the last
 * {@link KEEP_TURNS} turns. Where that is nothing, or leaves the request over the limit, the older part of those turns
 * goes too, down to about `target` tokens, except the newest `keep` tokens and the step in progress.
 *
 * Each range is a whole stretch of one part, never separates a tool call from its result nor cuts a reply, and holds at
 * least `minimum` tokens that no summary stands for yet.
 */
export const planCompaction = (
  items: readonly PlanItem[],
  {
    total,
    limit,
    target,
    keep,
    minimum,
  }: { total: number; limit: number; target: number; keep: number; minimum: number },
): Range[] => {
  const cuts = cutPoints(items);
  const step = stepFrom(items, cuts);
  // Prompts queued during the step each start a turn, so by turns alone the step could be left out.
  const turns = Math.min(step, keptTurnsFrom(items.map(({ message }) => message)));
  const older = rangesBefore(items, cuts, turns, { minimum });
  if (older.ranges.length > 0 && total - older.freed <= limit) {
    return older.ranges;
  }
  const end = Math.max(turns, Math.min(step, keptFrom(items, cuts, keep)));
  return rangesBefore(items, cuts, end, { minimum, excess: total - target }).ranges;
};

/** The index the last {@link KEEP_TURNS} turns start at; the first message's when there are no more turns than that. */
export const keptTurnsFrom = (messages: readonly Message.Message[]): number =>
  messages.flatMap((message, index) => (startsTurn(message) ? [index] : [])).at(-KEEP_TURNS) ?? 0;

/**
 * Whether a message starts a turn: someone's prompt, in text or not (an image alone is a prompt). A synthetic message
 * (a hook's follow-up, a notice, a summary) continues the turn it is in.
 */
const startsTurn = (message: Message.Message): boolean =>
  message.sender.role === 'user' &&
  message.blocks.some((block) =>
    block._tag === 'text'
      ? block.disposition !== 'synthetic' && block.text.trim() !== ''
      : !NOT_A_PROMPT.has(block._tag),
  );

const NOT_A_PROMPT: ReadonlySet<ContentBlock.Any['_tag']> = new Set(['toolCall', 'toolResult', 'reasoning', 'stats']);

/** The ranges worth a summary before the index `end`, oldest first, until they free `excess` tokens. */
const rangesBefore = (
  items: readonly PlanItem[],
  cuts: readonly number[],
  end: number,
  { minimum, excess = Infinity }: { minimum: number; excess?: number },
): { ranges: Range[]; freed: number } => {
  const ranges: Range[] = [];
  let freed = 0;
  for (let start = 0; start < end && freed < excess;) {
    const part = items[start].part;
    let next = start + 1;
    while (next < end && items[next].part === part) {
      next++;
    }
    if (part !== undefined) {
      const inside = cuts.filter((cut) => cut >= start && cut <= next);
      const [from, to] = [inside[0], inside[inside.length - 1]];
      const tokens = items
        .slice(from, to)
        .reduce((total, item) => total + (item.summary === true ? 0 : item.tokens), 0);
      if (from < to && tokens >= minimum) {
        ranges.push({ from, to: to - 1 });
        freed += tokens;
      }
    }
    start = next;
  }
  return { ranges, freed };
};

/** The indexes a range may start at or end before: every call made so far has its result, and no reply is under way. */
const cutPoints = (items: readonly PlanItem[]): number[] => {
  const cuts: number[] = [];
  const open = new Set<string>();
  for (let index = 0; index <= items.length; index++) {
    const role = items[index]?.message.sender.role;
    if (open.size === 0 && !(role === 'assistant' && items[index - 1]?.message.sender.role === 'assistant')) {
      cuts.push(index);
    }
    for (const block of items[index]?.message.blocks ?? []) {
      if (block._tag === 'toolCall' && !block.providerExecuted) {
        open.add(block.toolCallId);
      } else if (block._tag === 'toolResult') {
        open.delete(block.toolCallId);
      }
    }
    // A prompt after a call means the call was cut short: its result will never come.
    if (role === 'user') {
      open.clear();
    }
  }
  return cuts;
};

/** The index the step in progress starts at, whose results the model has not read yet; the end when there is none. */
const stepFrom = (items: readonly PlanItem[], cuts: readonly number[]): number => {
  const last = items.findLastIndex((item) => item.current === true && item.message.sender.role !== 'user');
  return cuts.findLast((cut) => cut <= (last === -1 ? items.length : last)) ?? 0;
};

/** The index the newest messages, up to `keep` tokens, start at. */
const keptFrom = (items: readonly PlanItem[], cuts: readonly number[], keep: number): number => {
  let tokens = 0;
  let from = items.length;
  // A message no summary can cover stays anyway, so a long prompt does not take the place of the messages before it.
  const cost = ({ part, tokens }: PlanItem) => (part === undefined ? 0 : tokens);
  while (from > 0 && tokens + cost(items[from - 1]) <= keep) {
    tokens += cost(items[--from]);
  }
  return cuts.find((cut) => cut >= from) ?? items.length;
};
