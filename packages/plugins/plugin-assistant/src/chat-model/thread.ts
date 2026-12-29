//
// Copyright 2026 DXOS.org
//

import * as Array from 'effect/Array';
import * as Order from 'effect/Order';

import { Legacy } from '@dxos/assistant';
import { Annotation, Feed, Obj } from '@dxos/echo';
import { DeliveryAnnotation, type DeliveryStatus, type ThreadLane } from '@dxos/react-ui-assistant/types';
import { type Actor, type ContentBlock, Message } from '@dxos/types';

import { recordSources, recordStarts } from './block-info.ts';
import { type OutboxEntry } from './outbox.ts';
import { type TrajectoryView } from './trajectory-view.ts';

/**
 * Append order for {@link Feed.history}, which walks lineage positionally rather than by time.
 *
 * Position is authoritative but server-assigned: locally-written blocks — and every block until a
 * position authority acknowledges them — report `+Infinity`, and a query returns an unordered set, so
 * position alone leaves them in arbitrary order. `created` breaks those ties: sound locally, where one
 * conversation's messages come off one clock, and consulted only when position cannot decide.
 */
export const byAppendOrder: Order.Order<Message.Message> = (a, b) => {
  const positionA = Feed.getPosition(a);
  const positionB = Feed.getPosition(b);
  if (positionA !== positionB) {
    return positionA < positionB ? -1 : 1;
  }
  return a.created < b.created ? -1 : a.created > b.created ? 1 : 0;
};

/** What the thread knows about a row standing for a prompt on its way to the agent. */
export type DeliveryRow = {
  status: DeliveryStatus;
  /** The client's outbox entry, for a prompt sent from this chat. */
  outboxId?: string;
  /** The agent's queue entry in the feed, once it has landed. */
  entryId?: string;
  /** The user message of the turn the agent ran from it, once that has landed. */
  turnId?: string;
};

export type ThreadProjection = {
  /**
   * The rows to render, in order: the turns, then the prompts the agent has not taken up yet.
   * A prompt is ONE row from submit to its turn — keyed by its outbox id, or its queue entry's id
   * after a reload — so it never shows twice and never remounts as the copies of it land.
   */
  messages: Message.Message[];
  /** Delivery state of the rows standing for prompts, by row id. */
  delivery: ReadonlyMap<string, DeliveryRow>;
  /** Prompts still waiting for the agent (sent or delivered, not yet read). */
  queued: number;
  /** How many rows at the end of {@link messages} are prompts not yet in the history. */
  tail: number;
  /** The lane of each message, with those the feed has not recorded yet in the lane they continue. */
  laneOf?: ReadonlyMap<string, string>;
  /** The lane of each row shown in a lane's gutter, when the chat ran several requests at once. */
  lanes?: ReadonlyMap<string, ThreadLane>;
  /** The id of the row of cards for lanes working out of view: a row of the view, not a message. */
  laneCards?: string;
};

/** A chat with nothing in it yet. */
export const EMPTY_THREAD: ThreadProjection = { messages: [], delivery: new Map(), queued: 0, tail: 0 };

/**
 * The turns a thread should render: those reachable from the feed's head, so a rewind's abandoned turns
 * disappear from the view exactly as they disappear from the model's history — followed by the prompts
 * still on their way to the agent, each with its delivery status.
 *
 * A pending `rewindFrom` truncates the view to what precedes it — the rewound-to prompt and everything
 * after it, since the point of rewinding to a prompt is to re-ask it. The pointer is cleared by the next
 * append (which turns the fork into lineage), so a rewind that is never followed through stays visible
 * as a truncated thread with the prompt restored in the composer.
 *
 * A prompt sent from this chat ({@link OutboxEntry}) is reconciled against the feed in three steps:
 * the client holds it (`sent`), the agent's queue entry lands (`delivered`), and the agent takes it
 * up, marking the entry in flight and appending the turn's own user message (`read`). Each copy is
 * matched to the earliest unclaimed feed message carrying the prompt's blocks that did not exist at
 * submit, so identical prompts pair up in order.
 */
export const projectThread = ({
  feedMessages,
  pendingMessages = [],
  rewindFrom,
  outbox = [],
  discarded = [],
  sender,
  laneOf,
  streamedLanes,
}: {
  feedMessages: readonly Message.Message[];
  /** Messages a rewind discarded: neither they nor a prompt that became one come back as rows. */
  discarded?: readonly Message.Message[];
  /** Messages produced by the current turn that are not in the feed yet. */
  pendingMessages?: readonly Message.Message[];
  /** Earliest message a pending rewind discards. */
  rewindFrom?: string;
  /** Prompts sent from this chat, in submit order. */
  outbox?: readonly OutboxEntry[];
  /** Who this chat's prompts are from, for an outbox row no feed copy attributes yet. */
  sender?: Actor.Actor;
  /** The lane of each message, when the chat runs several requests at once: a folded tool run stays in its lane. */
  laneOf?: ReadonlyMap<string, string>;
  /** The lane of each streamed message whose stream named it, for one the feed has not recorded yet. */
  streamedLanes?: ReadonlyMap<string, string>;
}): ThreadProjection => {
  const all = dedupeById([...feedMessages, ...pendingMessages]);
  // A turn's messages that the feed has not caught up with yet continue from the thread's head, so
  // they follow the lineage rather than join it: with no parent of their own, lineage would chain them
  // to whatever sorts before them, which after a rewind is the abandoned reply.
  const feedIds = new Set([...feedMessages, ...discarded].map((message) => message.id));
  const unrecorded = Array.sort(
    dedupeById(pendingMessages.filter((message) => !feedIds.has(message.id) && !Legacy.isQueued(message))),
    byAppendOrder,
  );
  // Feed messages arrive in thread order (a consumed prompt already sits where the agent took it up), so they keep
  // it. A prompt still waiting is not part of the history yet: until the agent takes it up, it is a row after it.
  const sorted = feedMessages.filter((message) => !Legacy.isQueued(message));
  const entries = all.filter((message) => Legacy.isQueued(message));

  const { messages: history, lanes } = projectHistory(sorted, unrecorded, rewindFrom, laneOf, streamedLanes);
  // The turn's own user message may still be only in the streaming turn, ahead of the feed.
  const turnCandidates = [...sorted, ...unrecorded];
  const claimed = new Set<string>();
  const claim = (candidates: readonly Message.Message[], entry: OutboxEntry): Message.Message | undefined => {
    const match = candidates.find(
      (message) => !claimed.has(message.id) && !entry.known.has(message.id) && carries(message, entry.blocks),
    );
    if (match) {
      claimed.add(match.id);
    }
    return match;
  };

  const delivery = new Map<string, DeliveryRow>();
  // Turns that are this chat's own prompts, swapped for the prompt's row so the row keeps its identity.
  const turns = new Map<string, Message.Message>();
  const tail: Message.Message[] = [];
  const sent: Message.Message[] = [];
  for (const entry of outbox) {
    const queueEntry = claim(entries, entry);
    const turn = claim(turnCandidates, entry);
    if (!queueEntry && !turn && claim(discarded, entry)) {
      continue;
    }
    const status: DeliveryStatus =
      turn || (queueEntry && (Legacy.isInFlight(queueEntry) || Legacy.isConsumed(queueEntry)))
        ? 'read'
        : queueEntry
          ? 'delivered'
          : entry.state === 'failed'
            ? 'failed'
            : 'sent';

    const copy = turn ?? queueEntry;
    const row = deliveryRow(entry.id, copy ?? entry, entry.created, status, sender);
    if (copy) {
      recordSources(row, [copy]);
    }
    delivery.set(entry.id, { status, outboxId: entry.id, entryId: queueEntry?.id, turnId: turn?.id });
    if (turn) {
      turns.set(turn.id, row);
    } else {
      // Read but with no turn yet: the turn's message replicates separately and can trail the mark.
      sent.push(row);
    }
  }

  // Waiting entries this chat did not send (another device, or a reload) — they predate the outbox.
  for (const entry of entries) {
    if (!claimed.has(entry.id) && !Legacy.isConsumed(entry) && !Legacy.isInFlight(entry)) {
      const row = deliveryRow(entry.id, entry, entry.created, 'delivered', undefined);
      recordSources(row, [entry]);
      tail.push(row);
      delivery.set(entry.id, { status: 'delivered', entryId: entry.id });
    }
  }
  tail.push(...sent);

  const messages = [...history.map((message) => turns.get(message.id) ?? message), ...tail];
  const queued = tail.filter((row) => {
    const status = delivery.get(row.id)?.status;
    return status === 'sent' || status === 'delivered';
  }).length;

  return { messages, delivery, queued, tail: tail.length, ...(lanes ? { laneOf: lanes } : {}) };
};

/** The first message of each id; a chat's thousands of messages are too many to compare in pairs. */
const dedupeById = (messages: readonly Message.Message[]): Message.Message[] => {
  const seen = new Set<string>();
  return messages.filter(({ id }) => !seen.has(id) && seen.add(id));
};

const projectHistory = (
  sorted: readonly Message.Message[],
  unrecorded: readonly Message.Message[],
  rewindFrom: string | undefined,
  recordedLanes?: ReadonlyMap<string, string>,
  streamedLanes?: ReadonlyMap<string, string>,
): { messages: Message.Message[]; lanes?: ReadonlyMap<string, string> } => {
  const collapse = (history: readonly Message.Message[]) => {
    const lanes = withUnrecordedLanes(history, unrecorded, recordedLanes, streamedLanes);
    recordStarts(history, lanes);
    return { messages: collapseProseRuns(collapseToolRuns(history, lanes), lanes), lanes };
  };
  if (rewindFrom !== undefined) {
    const index = sorted.findIndex((message) => message.id === rewindFrom);
    if (index === 0) {
      // Rewound to the first turn: nothing precedes it.
      return collapse(unrecorded);
    }
    // Once a recorded message continues from the rewind head the fork is lineage, whether or not the
    // pointer has been cleared yet.
    if (index > 0 && !sorted.slice(index + 1).some((message) => Feed.getParent(message) === sorted[index - 1].id)) {
      return collapse(interleave(Feed.history(sorted, { head: sorted[index - 1].id }).items, unrecorded));
    }
    // Not present — a stale pointer (e.g. the message never replicated) — or already continued; fall
    // through to the feed's own lineage rather than blanking the thread.
  }

  return collapse(interleave(Feed.history(sorted).items, unrecorded));
};

/**
 * `history` with each message the feed has not recorded before the first agent message written after it. An interrupted
 * request leaves blocks the feed never records, which at the end would sit below every later turn. Prompts are passed
 * over: they carry the time they were typed, on another clock, not the time the agent took them up.
 */
const interleave = (
  history: readonly Message.Message[],
  unrecorded: readonly Message.Message[],
): readonly Message.Message[] => {
  const merged = [...history];
  for (const message of unrecorded) {
    const index = merged.findIndex((other) => other.sender.role !== 'user' && other.created > message.created);
    merged.splice(index === -1 ? merged.length : index, 0, message);
  }
  return merged;
};

/**
 * The lanes, with each message the feed has not recorded yet in the lane its stream named, or else in the lane of the
 * message before it. The trajectory
 * names a message's lane only once the feed records it, and without one the turn's newest call, still only in the
 * stream, would render as a row of its own below the run it belongs to.
 */
const withUnrecordedLanes = (
  history: readonly Message.Message[],
  unrecorded: readonly Message.Message[],
  laneOf: ReadonlyMap<string, string> | undefined,
  streamedLanes: ReadonlyMap<string, string> | undefined,
): ReadonlyMap<string, string> | undefined => {
  if (laneOf === undefined || unrecorded.length === 0) {
    return laneOf;
  }

  const pending = new Set(unrecorded.map((message) => message.id));
  const lanes = new Map(laneOf);
  let previous: string | undefined;
  for (const message of history) {
    const lane =
      lanes.get(message.id) ?? (pending.has(message.id) ? (streamedLanes?.get(message.id) ?? previous) : undefined);
    if (lane !== undefined) {
      lanes.set(message.id, lane);
    }
    previous = lane;
  }
  return lanes;
};

/**
 * The lane of each streamed message, from the thread its stream named: a lane, or the prompt a turn on main answers,
 * whose lane the feed records when the turn takes it up.
 */
export const streamedLanes = (
  threads: ReadonlyMap<string, string>,
  { lanes, laneOf }: Pick<TrajectoryView, 'lanes' | 'laneOf'>,
): ReadonlyMap<string, string> => {
  const ids = new Set<string>(lanes.map((lane) => lane.id));
  return new Map(
    [...threads].flatMap(([message, thread]) => {
      const lane = ids.has(thread) ? thread : laneOf.get(thread);
      return lane !== undefined ? [[message, lane] as const] : [];
    }),
  );
};

/**
 * Whether a feed message is a copy of the prompt `blocks`: the queue entry carries them as they are,
 * and the turn's user message carries them after whatever the agent prepends (object versions).
 */
const carries = (message: Message.Message, blocks: readonly ContentBlock.Any[]): boolean => {
  if (message.sender.role !== 'user') {
    return false;
  }

  const texts = message.blocks.flatMap((block) => (block._tag === 'text' ? [textKey(block)] : []));
  const wanted = blocks.flatMap((block) => (block._tag === 'text' ? [textKey(block)] : []));
  return wanted.length > 0 && wanted.every((key, index) => texts[texts.length - wanted.length + index] === key);
};

const textKey = (block: ContentBlock.Text): string => `${block.disposition ?? ''}:${block.text}`;

/** The row last built for a source, reused while its status holds so an unchanged row is not re-rendered. */
const deliveryRows = new WeakMap<
  object,
  { id: string; status: DeliveryStatus; sender: Actor.Actor; row: Message.Message }
>();

/**
 * The row a prompt renders as: its content from the latest copy of it, under the row's own id, marked
 * with its delivery status for the renderer's ticks.
 */
const deliveryRow = (
  id: string,
  source: Pick<Message.Message, 'blocks'> & Partial<Pick<Message.Message, 'sender'>>,
  created: string,
  status: DeliveryStatus,
  fallbackSender: Actor.Actor | undefined,
): Message.Message => {
  // The author's DID must survive the swap: the thread shows who wrote each prompt from it.
  const sender: Actor.Actor = { ...(source.sender ?? fallbackSender), role: 'user' };
  const cached = deliveryRows.get(source);
  if (cached && cached.id === id && cached.status === status && cached.sender.identityDid === sender.identityDid) {
    return cached.row;
  }

  const row = Message.make({ id, created, sender, blocks: [...source.blocks] });
  Obj.update(row, (row) => Annotation.set(row, DeliveryAnnotation, status));
  deliveryRows.set(source, { id, status, sender, row });
  return row;
};

/**
 * Blocks that are the machinery of a turn rather than anything the reader wrote or read.
 *
 * `reasoning` and `status` are machinery too: the model explains itself and narrates what it is
 * about to do between calls, so a run of calls is interleaved with both and treating either as prose
 * would split every run into one panel per call. A tool result recovered across a reload arrives as
 * a synthetic text block rather than a tool result (its call id can no longer be answered), which is
 * machinery on the same grounds.
 */
const TOOL_BLOCKS = new Set(['toolCall', 'toolResult', 'stats', 'reasoning', 'status']);

const isMachinery = (block: Message.Message['blocks'][number]): boolean =>
  TOOL_BLOCKS.has(block._tag) ||
  (block._tag === 'text' && (block as { disposition?: string }).disposition === 'synthetic');

const isToolOnly = (message: Message.Message): boolean =>
  message.blocks.length > 0 && message.blocks.every(isMachinery);

/** A folded run and the messages it was folded from, keyed by the run's first message. */
const foldedRuns = new WeakMap<Message.Message, { run: readonly Message.Message[]; folded: Message.Message }>();

/**
 * The run folded into one message, reusing the previous fold while the run holds the same messages:
 * the thread re-projects on every streamed block, and a fresh object per pass made every tool panel
 * in the thread look changed, re-rendering all of them for each block of the current turn.
 */
const foldRun = (run: readonly Message.Message[]): Message.Message => {
  const [first] = run;
  const cached = foldedRuns.get(first);
  if (cached && cached.run.length === run.length && cached.run.every((message, index) => message === run[index])) {
    return cached.folded;
  }

  const folded = { ...first, blocks: run.flatMap((entry) => entry.blocks) } as Message.Message;
  foldedRuns.set(first, { run, folded });
  recordSources(folded, run);
  return folded;
};

/**
 * Folds each run of tool-only messages into one, so a multi-step turn renders as a single panel.
 *
 * The runtime delivers one block per message, so without this a turn is one row per call and the
 * panel's summary cannot count the run it belongs to. The run's first message supplies the identity,
 * keeping the row stable as the run grows and leaving `data-object-id` pointing at a real object.
 */
export const collapseToolRuns = (
  messages: readonly Message.Message[],
  /** The lane of each message: in a chat running several requests at once, a run never spans two lanes. */
  laneOf?: ReadonlyMap<string, string>,
): Message.Message[] => {
  const sameLane = (left: Message.Message, right: Message.Message) =>
    laneOf === undefined || laneOf.get(left.id) === laneOf.get(right.id);
  const collapsed: Message.Message[] = [];
  // The messages each entry was folded from, so a later result can join the fold that holds its call.
  const sources: (readonly Message.Message[])[] = [];
  for (let index = 0; index < messages.length; index++) {
    const message = messages[index];
    if (!isToolOnly(message)) {
      collapsed.push(message);
      sources.push([message]);
      continue;
    }

    let end = index;
    while (end + 1 < messages.length && isToolOnly(messages[end + 1]) && sameLane(message, messages[end + 1])) {
      end++;
    }
    const run = messages.slice(index, end + 1);
    index = end;

    // A result held apart from its call by the request card that asked about it joins the call's panel; on its
    // own it renders as an empty row.
    const results = run.flatMap((entry) => entry.blocks);
    const callIds = new Set(results.map((block) => (block._tag === 'toolResult' ? block.toolCallId : undefined)));
    const caller = results.every((block) => block._tag === 'toolResult')
      ? collapsed.findLastIndex(
          (earlier) =>
            sameLane(earlier, message) &&
            earlier.blocks.some((block) => block._tag === 'toolCall' && callIds.has(block.toolCallId)),
        )
      : -1;
    if (caller >= 0) {
      sources[caller] = [...sources[caller], ...run];
      collapsed[caller] = foldRun(sources[caller]);
    } else {
      collapsed.push(run.length === 1 ? message : foldRun(run));
      sources.push(run);
    }
  }

  return collapsed;
};

const isProseOnly = (message: Message.Message): boolean =>
  message.sender.role === 'assistant' &&
  message.blocks.length > 0 &&
  message.blocks.every((block) => block._tag === 'text' && block.disposition === undefined);

/**
 * Folds each run of an assistant's text-only messages into one, so an answer renders as a single row.
 *
 * A provider ends a text block at each cited span and the runtime delivers one block per message, so without this a
 * list that carries citations breaks into a row per span, mid-item.
 */
export const collapseProseRuns = (
  messages: readonly Message.Message[],
  /** The lane of each message: an answer never spans two lanes. */
  laneOf?: ReadonlyMap<string, string>,
): Message.Message[] => {
  const collapsed: Message.Message[] = [];
  for (let index = 0; index < messages.length; index++) {
    const message = messages[index];
    let end = index;
    while (
      isProseOnly(message) &&
      end + 1 < messages.length &&
      isProseOnly(messages[end + 1]) &&
      (laneOf === undefined || laneOf.get(message.id) === laneOf.get(messages[end + 1].id))
    ) {
      end++;
    }
    collapsed.push(end === index ? message : foldRun(messages.slice(index, end + 1)));
    index = end;
  }

  return collapsed;
};

/**
 * What a rewind to `messageId` implies: the messages to discard from, and the prompt text to restore so
 * the user can edit and resend it.
 *
 * Returns `undefined` when the message is absent, so a stale click is a no-op rather than a truncation.
 */
export const resolveRewind = (
  messages: readonly Message.Message[],
  messageId: string,
): { rewindFrom: string; text: string } | undefined => {
  const message = messages.find((candidate) => candidate.id === messageId);
  if (!message) {
    return undefined;
  }
  return { rewindFrom: messageId, text: Message.extractText(message) };
};
