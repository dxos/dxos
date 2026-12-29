//
// Copyright 2026 DXOS.org
//

import { Legacy } from '@dxos/assistant';
import type * as Reducer from '@dxos/compute/Reducer';
import type * as Trajectory from '@dxos/compute/Trajectory';
import { type ContentBlock, type Message } from '@dxos/types';

import { type AssistantSurface } from '#types';

/** The messages of one thread, split by the thread's last request. */
export type LastRequest = {
  /** What the last request held, its reply, and what the same turn wrote after it. */
  readonly messages: readonly Message.Message[];
  /** What the thread's next request holds that its last one did not. */
  readonly later: readonly Message.Message[];
};

/**
 * The messages behind the last request of one thread: main, or the thread the chat is opened on. Another thread's work
 * counts only once it has joined this one, and is `later` when it joined after the last request began.
 * Takes a view already cut to the thread (`selectThread`).
 */
export const selectLastRequest = (
  { messages, lanes, laneOf }: AssistantSurface.LaneView,
  thread?: Trajectory.ThreadId,
): LastRequest => {
  const byId = new Map<string, Reducer.Lane>(lanes.map((lane) => [lane.id, lane]));
  const laneOfMessage = (message: Message.Message) => byId.get(laneOf.get(message.id) ?? '');

  const joined = messages.filter((message) => {
    const lane = laneOfMessage(message);
    // A waiting prompt is in no request yet.
    return !Legacy.isQueued(message) && (lane === undefined || lane.id === thread || hasJoined(lane));
  });

  const isOwn = (lane: Reducer.Lane | undefined) =>
    thread === undefined ? lane === undefined || lane.kind === 'turn' : lane?.id === thread;
  const answered = joined.filter(hasUsage);
  const last = answered.findLast((message) => isOwn(laneOfMessage(message))) ?? answered.at(-1);
  const lane = last && laneOfMessage(last);
  if (lane === undefined) {
    return { messages: joined, later: [] };
  }

  // A turn sees what main held when it began: neither the lanes running beside it then, nor those opened since.
  const unseen = new Set<string>([...(lane.beside ?? []), ...lanes.slice(lanes.indexOf(lane) + 1).map(({ id }) => id)]);
  const isLater = (message: Message.Message) => unseen.has(laneOfMessage(message)?.id ?? '');
  return { messages: joined.filter((message) => !isLater(message)), later: joined.filter(isLater) };
};

/** Whether a lane's messages are on main: a subagent's never are, a light thread's once it is done. */
const hasJoined = ({ kind, status, merged }: Reducer.Lane): boolean => {
  switch (kind) {
    case 'turn':
      return true;
    case 'light':
      return status === 'done';
    case 'fork':
      return merged === 'raw';
    case 'fresh':
      return false;
  }
};

const hasUsage = (message: Message.Message): boolean =>
  message.blocks.some((block: ContentBlock.Any) => block._tag === 'stats' && (block.usage?.inputTokens ?? 0) > 0);
