//
// Copyright 2026 DXOS.org
//

import type * as Reducer from '@dxos/compute/Reducer';
import { EntityId } from '@dxos/keys';
import { type LaneLine, type ThreadLane, laneTag } from '@dxos/react-ui-assistant/types';
import { Message } from '@dxos/types';

import { collapseProseRuns, collapseToolRuns } from './thread.ts';

/** Gutter colours, in the order lanes take them; distinct from one another at a glance. */
export const LANE_HUES = ['sky', 'amber', 'emerald', 'fuchsia', 'rose', 'indigo', 'lime', 'orange'] as const;

export type LaneArrangement = {
  readonly messages: Message.Message[];
  /** The lane of each row that belongs to one shown in full, for its gutter. */
  readonly lanes: ReadonlyMap<string, ThreadLane>;
  /** The id of the row of cards for lanes working out of view, which this makes rather than the conversation. */
  readonly laneCards?: string;
};

/** A message as compact lines: its text, and the tools it called. */
const toLines = (message: Message.Message): LaneLine[] => {
  const name = message.sender.name !== undefined ? { name: message.sender.name } : {};
  return message.blocks.flatMap((block): LaneLine[] => {
    switch (block._tag) {
      case 'text':
        return block.text.trim().length > 0 && block.disposition !== 'synthetic'
          ? [{ role: message.sender.role ?? 'assistant', ...name, text: block.text.trim() }]
          : [];
      case 'toolCall':
        return [{ role: 'tool', text: `→ ${block.operationName ?? block.name}` }];
      default:
        return [];
    }
  });
};

const clipTitle = (value: string): string | undefined => {
  const text = value.replace(/\s+/g, ' ').trim();
  return text.length === 0 ? undefined : text.length > 80 ? `${text.slice(0, 79)}…` : text;
};

/** Latest non-empty `status` block written in `messages`. */
const lastStatus = (messages: readonly Message.Message[]): string | undefined => {
  for (let messageIndex = messages.length - 1; messageIndex >= 0; messageIndex--) {
    const { blocks } = messages[messageIndex];
    for (let blockIndex = blocks.length - 1; blockIndex >= 0; blockIndex--) {
      const block = blocks[blockIndex];
      if (block._tag === 'status') {
        const text = clipTitle(block.statusText);
        if (text !== undefined) {
          return text;
        }
      }
    }
  }
  return undefined;
};

/**
 * A lane's title: its latest `status` block once one has arrived, else `purpose` (how the thread opened) or the start
 * of its first user request.
 */
const titleOf = (messages: readonly Message.Message[], purpose?: string): string | undefined => {
  const status = lastStatus(messages);
  if (status !== undefined) {
    return status;
  }
  if (purpose !== undefined) {
    return purpose;
  }
  const request = messages.find(
    (message) =>
      message.sender.role === 'user' &&
      message.blocks.some((block) => block._tag === 'text' && block.disposition !== 'synthetic'),
  );
  const text = request?.blocks
    .flatMap((block) => (block._tag === 'text' && block.disposition !== 'synthetic' ? [block.text] : []))
    .join(' ');
  return text !== undefined ? clipTitle(text) : undefined;
};

/**
 * Lane rows kept between arrangements of one chat: a row is reused while its text is unchanged, so a lane's card keeps
 * its identity until its lane moves, and a row is not an event, so it keeps an id of its own, stable for the lane.
 */
export type LaneRowCache = {
  readonly rows: Map<string, Message.Message>;
  readonly ids: Map<string, string>;
};

export const makeLaneRowCache = (): LaneRowCache => ({ rows: new Map(), ids: new Map() });

const laneRow = (cache: LaneRowCache, key: string, created: string, text: string): Message.Message => {
  const cached = cache.rows.get(key);
  if (cached && cached.blocks[0]?._tag === 'text' && cached.blocks[0].text === text) {
    return cached;
  }
  const id = cache.ids.get(key) ?? EntityId.random();
  cache.ids.set(key, id);
  const row = Message.make({ id, created, sender: { role: 'assistant' }, blocks: [{ _tag: 'text', text }] });
  cache.rows.set(key, row);
  return row;
};

/**
 * Each lane's gutter colour, in the order the lanes opened. Turns on main take none (main is the thread itself, not a
 * lane beside it), so a thread keeps its colour however many turns main runs; a host showing a thread elsewhere (its own
 * column) colours it from here so the two match.
 */
export const laneHues = (lanes: readonly Reducer.Lane[]): ReadonlyMap<string, string> =>
  new Map(
    lanes
      .filter((lane) => lane.kind !== 'turn')
      .map((lane, index) => [lane.id, LANE_HUES[index % LANE_HUES.length]] as const),
  );

const isActive = (lane: Reducer.Lane): boolean => lane.status === 'running' || lane.status === 'waiting';

/**
 * Arranges the thread's rows for a chat that ran several requests at once (light threads). Requests that ran at the same
 * time read as one block each, in the order they were made, however their rows interleave in the feed. The newest of
 * them is the thread the reader is in, so it takes no gutter; every older one takes its lane's colour, a turn on main
 * included. A light thread a newer request moved past keeps its work out of the transcript: while it works it is one
 * row, pinned after the transcript, and once it has finished its final answer is its block.
 *
 * A delegated thread was never asked for by the reader, so it is no block: it is pinned in the same way, and its final
 * answer shows where it landed, in its colour. A chat whose lanes never overlapped is returned as it is.
 *
 * `tail` rows at the end (prompts not taken up yet) stay last.
 */
export const arrangeLanes = ({
  messages,
  tail,
  lanes,
  laneOf: laneOfMessage = new Map(),
  delivery,
  cache = makeLaneRowCache(),
}: {
  messages: readonly Message.Message[];
  tail: number;
  lanes: readonly Reducer.Lane[];
  /** The lane of each message, by id. */
  laneOf?: ReadonlyMap<string, string>;
  /** A prompt's row is keyed by its outbox id; its delivery names the message it became. */
  delivery?: ReadonlyMap<string, { entryId?: string; turnId?: string }>;
  /** Rows kept from the chat's previous arrangement; a fresh cache when absent. */
  cache?: LaneRowCache;
}): LaneArrangement => {
  const laneOf = (id: string): string | undefined => {
    const row = delivery?.get(id);
    return (
      laneOfMessage.get(id) ??
      (row?.turnId !== undefined ? laneOfMessage.get(row.turnId) : undefined) ??
      (row?.entryId !== undefined ? laneOfMessage.get(row.entryId) : undefined)
    );
  };
  const overlapped = lanes.filter((lane) => lane.overlapped);
  if (overlapped.length === 0) {
    return { messages: [...messages], lanes: new Map() };
  }

  const threadHues = laneHues(lanes);
  // Turns take colours from the other end, so a thread that opens later does not take the colour a turn already wears.
  const turnHues = new Map(
    overlapped
      .filter((lane) => lane.kind === 'turn')
      .map((lane, index) => [lane.id, LANE_HUES[LANE_HUES.length - 1 - (index % LANE_HUES.length)]] as const),
  );
  const hueOf = (lane: Reducer.Lane): string => threadHues.get(lane.id) ?? turnHues.get(lane.id) ?? LANE_HUES[0];
  const laneById = new Map<string, Reducer.Lane>(overlapped.map((lane) => [lane.id, lane]));
  // The lanes beside main: the ones that can work out of view.
  const byId = new Map<string, Reducer.Lane>(
    overlapped.filter((lane) => lane.kind !== 'turn').map((lane) => [lane.id, lane]),
  );

  const body = messages.slice(0, messages.length - tail);
  const buckets = new Map<string, Message.Message[]>();
  const spans = new Map<string, { start: number; end: number }>();
  body.forEach((message, index) => {
    const id = laneOf(message.id);
    const lane = id !== undefined ? laneById.get(id) : undefined;
    if (lane) {
      const bucket = buckets.get(lane.id);
      if (bucket) {
        bucket.push(message);
      } else {
        buckets.set(lane.id, [message]);
      }
      // A lane that is still running may have written nothing since a newer one opened.
      const end = isActive(lane) ? Number.POSITIVE_INFINITY : index;
      spans.set(lane.id, { start: spans.get(lane.id)?.start ?? index, end });
    }
  });

  // A finished background lane's answer: its last message from the agent with prose in it.
  const finals = new Map(
    [...byId.values()].flatMap((lane) => {
      const finished = lane.backgrounded && !isActive(lane);
      const final = finished
        ? (buckets.get(lane.id) ?? []).findLast(
            (message) =>
              message.sender.role === 'assistant' && toLines(message).some((line) => line.role === 'assistant'),
          )
        : undefined;
      return final ? [[lane.id, final.id] as const] : [];
    }),
  );

  const titleFor = (lane: Reducer.Lane): string | undefined => titleOf(buckets.get(lane.id) ?? [], lane.purpose);

  const toThreadLane = (lane: Reducer.Lane): ThreadLane => {
    const waitingOn = lane.waitingOn !== undefined ? byId.get(lane.waitingOn) : undefined;
    return {
      id: lane.id,
      hue: hueOf(lane),
      title: titleFor(lane),
      // A delegated lane is a thread of this chat, whoever runs it.
      ...(lane.kind === 'fresh'
        ? { owner: 'thread' }
        : lane.owner.name !== undefined
          ? { owner: lane.owner.name }
          : {}),
      status: lane.status,
      ...(waitingOn ? { waitingOn: { hue: hueOf(waitingOn), title: titleFor(waitingOn) } } : {}),
      started: lane.created,
      // A background lane's header rides on its final answer.
      first: finals.get(lane.id) ?? buckets.get(lane.id)?.[0]?.id,
    };
  };

  /** The rows of a lane the transcript shows. */
  const shownRows = (lane: Reducer.Lane): readonly Message.Message[] => {
    const rows = buckets.get(lane.id) ?? [];
    return lane.kind !== 'turn' && lane.backgrounded ? rows.filter(({ id }) => id === finals.get(lane.id)) : rows;
  };

  const chrome = new Map<string, ThreadLane>();
  const setLane = (lane: Reducer.Lane) => {
    const threadLane = toThreadLane(lane);
    shownRows(lane).forEach(({ id }) => chrome.set(id, threadLane));
  };

  // The requests that ran at the same time, group by group; `lanes` lists them in the order they opened.
  const groups: { lanes: Reducer.Lane[]; end: number }[] = [];
  for (const lane of overlapped) {
    const span = spans.get(lane.id);
    if (lane.kind === 'fresh' || !span) {
      continue;
    }
    const group = groups.at(-1);
    // The rows alone can miss an overlap: a request may end without a row after a newer one's first.
    if (group && (span.start <= group.end || group.lanes.some((other) => lane.beside?.includes(other.id)))) {
      group.lanes.push(lane);
      group.end = Math.max(group.end, span.end);
    } else {
      groups.push({ lanes: [lane], end: span.end });
    }
  }

  const groupOf = new Map<string, Reducer.Lane[]>();
  for (const { lanes: members } of groups) {
    const newest = members.at(-1);
    for (const lane of members) {
      groupOf.set(lane.id, members);
      // A light thread shown by its answer alone keeps its header even as the newest: its request is not in view.
      if (lane !== newest || (lane.kind !== 'turn' && lane.backgrounded)) {
        setLane(lane);
      }
    }
  }
  overlapped.filter((lane) => lane.kind === 'fresh').forEach(setLane);

  const arranged: Message.Message[] = [];
  const placed = new Set<readonly Reducer.Lane[]>();
  for (const message of body) {
    const id = laneOf(message.id);
    const lane = id !== undefined ? laneById.get(id) : undefined;
    const group = lane && groupOf.get(lane.id);
    if (group && group.length > 1) {
      if (!placed.has(group)) {
        placed.add(group);
        // Each run was folded in feed order, where the other requests' rows split it.
        arranged.push(...group.flatMap((member) => collapseProseRuns(collapseToolRuns(shownRows(member)))));
      }
    } else if (!lane || shownRows(lane).includes(message)) {
      arranged.push(message);
    }
  }

  // The lanes still working out of view, one row each, after everything the transcript holds.
  const pinned = [...byId.values()].filter((lane) => lane.backgrounded && isActive(lane));
  const cards =
    pinned.length > 0
      ? laneRow(
          cache,
          'lane:pinned',
          pinned[0].created,
          laneTag(pinned.map((lane) => ({ lane: { ...toThreadLane(lane), first: undefined }, lines: [] }))),
        )
      : undefined;
  if (cards) {
    arranged.push(cards);
  }

  // Only the rows still shown stay cached, so the cache is bounded by the chat rather than growing with every lane.
  for (const key of cache.rows.keys()) {
    if (key !== 'lane:pinned' || pinned.length === 0) {
      cache.rows.delete(key);
      cache.ids.delete(key);
    }
  }
  return {
    messages: [...arranged, ...messages.slice(messages.length - tail)],
    lanes: chrome,
    ...(cards ? { laneCards: cards.id } : {}),
  };
};
