//
// Copyright 2026 DXOS.org
//

import { FeedProtocol } from '@dxos/protocols';
import { type BlockInfo, type BlockOrigin, type TurnInfo } from '@dxos/react-ui-assistant/types';
import { type Message } from '@dxos/types';

/**
 * What the chat knows about the messages its rows came from. Kept beside the rows rather than on them: a block key in a
 * row's meta would join the lineage `Feed.history` reads.
 */
const origins = new WeakMap<Message.Message, BlockOrigin>();
const starts = new WeakMap<Message.Message, number>();
const turns = new WeakMap<Message.Message, TurnInfo>();
const sources = new WeakMap<Message.Message, readonly Message.Message[]>();

/** Which side wrote a feed block; `undefined` when there is no block id to tell from. */
export const originOfBlock = (block: string | undefined): BlockOrigin | undefined => {
  const parsed = block === undefined ? undefined : FeedProtocol.parseBlockId(block);
  return parsed && (parsed.actorId === FeedProtocol.EDGE_ACTOR_ID ? 'edge' : 'local');
};

/** Records the feed block `message` was read from. */
export const recordBlock = (message: Message.Message, block: string | undefined): void => {
  const origin = originOfBlock(block);
  if (origin !== undefined) {
    origins.set(message, origin);
  }
};

/** Records the turn `message` belongs to, replacing what was known of it before. */
export const recordTurn = (message: Message.Message, turn: TurnInfo): void => {
  turns.set(message, turn);
};

/** The turn a row belongs to, as the agent recorded it. */
export const getTurn = (row: Message.Message): TurnInfo | undefined => {
  const [source = row] = sources.get(row) ?? [];
  return turns.get(source);
};

/** Records the messages a row stands for, whose blocks in order are the row's. A row folded again stands for the same ones. */
export const recordSources = (row: Message.Message, messages: readonly Message.Message[]): void => {
  sources.set(
    row,
    messages.flatMap((message) => sources.get(message) ?? [message]),
  );
};

/**
 * Records when the work on each message began: when the latest message before it in its lane was written. The latest
 * rather than the preceding one, because a prompt keeps the time it was typed and may sit after newer messages.
 */
export const recordStarts = (
  history: readonly Message.Message[],
  laneOf: ReadonlyMap<string, string> | undefined,
): void => {
  const latest = new Map<string | undefined, number>();
  for (const message of history) {
    const lane = laneOf?.get(message.id);
    const start = latest.get(lane);
    if (start !== undefined) {
      starts.set(message, start);
    }
    latest.set(lane, Math.max(start ?? 0, Date.parse(message.created)));
  }
};

const isTimed = (message: Message.Message): boolean => {
  // Results of a batch of calls land in one message, so its time is the slowest call's rather than any one's.
  const [block, ...rest] = message.blocks;
  return block !== undefined && rest.length === 0 && (message.sender.role !== 'user' || block._tag === 'toolResult');
};

const infoOf = (message: Message.Message): BlockInfo => {
  const origin = origins.get(message);
  const start = isTimed(message) ? starts.get(message) : undefined;
  return {
    created: message.created,
    ...(start !== undefined ? { duration: Math.max(0, Date.parse(message.created) - start) } : {}),
    ...(origin !== undefined ? { origin } : {}),
  };
};

/**
 * When, for how long and where each block of a row was produced, in the order of the row's blocks. A module function,
 * so its identity never rebuilds the renderer it is handed to.
 */
export const getBlockInfo = (row: Message.Message): readonly BlockInfo[] =>
  (sources.get(row) ?? [row]).flatMap((message) => {
    const info = infoOf(message);
    return message.blocks.map(() => info);
  });
