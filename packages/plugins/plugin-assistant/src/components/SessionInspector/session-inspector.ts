//
// Copyright 2026 DXOS.org
//

import type * as Reducer from '@dxos/compute/Reducer';
import * as Trajectory from '@dxos/compute/Trajectory';
import { type ContentBlock, type Message } from '@dxos/types';

//
// Tree
//

/** What a row of the inspector's tree stands for. */
export type InspectorSelection =
  | { readonly kind: 'agent'; readonly agent: string }
  | { readonly kind: 'session'; readonly session: string }
  /** A thread of a session; the main one has no `thread`. */
  | { readonly kind: 'thread'; readonly session: string; readonly thread?: Trajectory.ThreadId };

/** How a thread is doing; `idle` is the main thread between turns, unless the last of them failed. */
export type ThreadRowStatus = Reducer.LaneStatus | 'idle';

/** One thread of a session, as the tree lists it. */
export type ThreadRow = {
  /** Absent for the main thread. */
  readonly id?: Trajectory.ThreadId;
  /** The main thread, or how the thread was opened. */
  readonly kind: 'main' | Trajectory.ThreadMode;
  /** How the thread is doing. */
  readonly status: ThreadRowStatus;
  /** What the thread was opened for, when its opener said so. */
  readonly purpose?: string;
};

/** An agent as the tree lists it. */
export type InspectorAgent = {
  /** Entity id of the agent. */
  readonly id: string;
  /** The agent's name. */
  readonly label: string;
};

/** A session as the tree lists it; one with no `agent` goes in the group of sessions no agent owns. */
export type InspectorSession = {
  /** Entity id of the session. */
  readonly id: string;
  /** The session's name. */
  readonly label: string;
  /** Entity id of the agent that owns the session. */
  readonly agent?: string;
};

/** A row of the inspector's tree. */
export type InspectorNode = {
  /** Unique in the whole tree. */
  readonly id: string;
  /** What the row stands for. */
  readonly kind: 'root' | 'group' | 'agent' | 'session' | 'thread';
  /** Text of the row. */
  readonly label: string;
  /** What selecting the row shows; absent on rows that only group others. */
  readonly selection?: InspectorSelection;
  /** The thread a thread row stands for. */
  readonly thread?: ThreadRow;
  /** Absent on a session whose trajectory has not been read. */
  readonly children?: readonly InspectorNode[];
};

/** Id of the group that holds the sessions no agent owns. */
export const UNOWNED_GROUP_ID = 'group:unowned';

/** The tree row a selection stands for. */
export const selectionNodeId = (selection: InspectorSelection): string => {
  switch (selection.kind) {
    case 'agent':
      return `agent:${selection.agent}`;
    case 'session':
      return `session:${selection.session}`;
    case 'thread':
      // Encoded because the tree joins ids with `+`, which a branch id may hold.
      return `thread:${selection.session}:${encodeURIComponent(selection.thread ?? 'main')}`;
  }
};

/** The text of the rows that no object names. */
export type InspectorLabels = {
  /** The group of sessions no agent owns. */
  readonly unowned: string;
  /** The main thread. */
  readonly main: string;
  /** A thread whose opener gave no purpose, by its kind. */
  readonly thread: (kind: ThreadRow['kind']) => string;
};

/**
 * The inspector's tree: agents with their sessions, then the sessions no agent owns in a group of their own, newest
 * first. A session whose threads are not in `threads` has not been read, and its row has no `children`.
 */
export const buildInspectorTree = ({
  agents,
  sessions,
  threads,
  labels,
}: {
  readonly agents: readonly InspectorAgent[];
  readonly sessions: readonly InspectorSession[];
  /** The threads of each session read so far, by session id. */
  readonly threads: ReadonlyMap<string, readonly ThreadRow[]>;
  readonly labels: InspectorLabels;
}): InspectorNode => {
  const agentIds = new Set(agents.map(({ id }) => id));
  const byAgent = Map.groupBy(
    // Ids are ULIDs, so id order is creation order.
    [...sessions].sort((left, right) => right.id.localeCompare(left.id)),
    ({ agent }) => (agent !== undefined && agentIds.has(agent) ? agent : undefined),
  );

  const sessionNode = ({ id, label }: InspectorSession): InspectorNode => {
    const selection = { kind: 'session', session: id } as const;
    return {
      id: selectionNodeId(selection),
      kind: 'session',
      label,
      selection,
      children: threads.get(id)?.map((thread) => threadNode(id, thread)),
    };
  };
  const threadNode = (session: string, thread: ThreadRow): InspectorNode => {
    const selection = { kind: 'thread', session, thread: thread.id } as const;
    return {
      id: selectionNodeId(selection),
      kind: 'thread',
      label: thread.kind === 'main' ? labels.main : (thread.purpose ?? labels.thread(thread.kind)),
      selection,
      thread,
      children: [],
    };
  };

  const unowned = byAgent.get(undefined) ?? [];
  return {
    id: 'root',
    kind: 'root',
    label: '',
    children: [
      ...[...agents]
        .sort((left, right) => left.label.localeCompare(right.label))
        .map(({ id, label }): InspectorNode => {
          const selection = { kind: 'agent', agent: id } as const;
          return {
            id: selectionNodeId(selection),
            kind: 'agent',
            label,
            selection,
            children: (byAgent.get(id) ?? []).map(sessionNode),
          };
        }),
      ...(unowned.length > 0
        ? [
            {
              id: UNOWNED_GROUP_ID,
              kind: 'group',
              label: labels.unowned,
              children: unowned.map(sessionNode),
            } satisfies InspectorNode,
          ]
        : []),
    ],
  };
};

//
// Threads
//

/**
 * The threads of a session, main first and the rest in the order they opened. Turns on main are part of it; a thread
 * opened inside another belongs to the outer one, as in the chat.
 */
export const listThreads = (lanes: readonly Reducer.Lane[]): readonly ThreadRow[] => {
  const turns = lanes.filter(({ kind }) => kind === 'turn');
  const active = turns.findLast(({ status }) => status === 'running' || status === 'waiting');
  const ended = turns.at(-1)?.status === 'failed' ? 'failed' : 'idle';
  return [
    { kind: 'main', status: active?.status ?? ended },
    ...lanes.flatMap(({ id, kind, status, purpose }): ThreadRow[] =>
      kind === 'turn' ? [] : [{ id, kind, status, ...(purpose !== undefined ? { purpose } : {}) }],
    ),
  ];
};

/** Whether a lane (absent: none) belongs to `thread` (absent: main), which owns the turns run on it. */
const makeBelongsTo = (lanes: readonly Reducer.Lane[], thread: Trajectory.ThreadId | undefined) => {
  const turns = new Set<string>(lanes.flatMap((lane) => (lane.kind === 'turn' ? [lane.id] : [])));
  return (lane: string | undefined): boolean =>
    thread === undefined ? lane === undefined || turns.has(lane) : lane === thread;
};

/** The messages written in one thread (absent: main), so each message of a session shows in exactly one of them. */
export const selectThreadMessages = (
  messages: readonly Message.Message[],
  { lanes, laneOf }: { readonly lanes: readonly Reducer.Lane[]; readonly laneOf: ReadonlyMap<string, string> },
  thread?: Trajectory.ThreadId,
): readonly Message.Message[] => {
  const belongs = makeBelongsTo(lanes, thread);
  return messages.filter((message) => belongs(laneOf.get(message.id)));
};

/** The events written in one thread (absent: main), those of its turns and of the threads inside it included. */
export const selectThreadEvents = (
  events: readonly Trajectory.Event[],
  { lanes, laneOf }: Pick<Reducer.ThreadView, 'lanes' | 'laneOf'>,
  thread?: Trajectory.ThreadId,
): readonly Trajectory.Event[] => {
  const belongs = makeBelongsTo(lanes, thread);
  return events.filter((event) => {
    const written = Trajectory.threadOf(event);
    return belongs(written === undefined ? undefined : laneOf[written]);
  });
};

//
// Usage
//

/** Tokens a provider counted; `cacheRead` and `cacheWrite` are parts of `input`. */
export type TokenUsage = {
  /** Input tokens, those read from the cache included. */
  readonly input: number;
  /** Output tokens. */
  readonly output: number;
  /** Input tokens read from the prompt cache. */
  readonly cacheRead: number;
  /** Input tokens written to the prompt cache. */
  readonly cacheWrite: number;
  /** Model calls that reported usage. */
  readonly calls: number;
};

/** What one turn used. */
export type TurnUsage = TokenUsage & {
  /** The turn's thread; absent for calls recorded outside any turn. */
  readonly turn?: Trajectory.ThreadId;
  /** The model that answered, or the one the turn was started on. */
  readonly model?: string;
  /** When the turn began, as an ISO timestamp. */
  readonly started?: string;
  /** How the turn ended; absent while it runs. */
  readonly finishReason?: string;
  /** Why the turn failed. */
  readonly error?: string;
};

const NO_USAGE: TokenUsage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, calls: 0 };

const addUsage = (left: TokenUsage, right: TokenUsage): TokenUsage => ({
  input: left.input + right.input,
  output: left.output + right.output,
  cacheRead: left.cacheRead + right.cacheRead,
  cacheWrite: left.cacheWrite + right.cacheWrite,
  calls: left.calls + right.calls,
});

const toUsage = ({
  inputTokens = 0,
  outputTokens = 0,
  cacheReadTokens = 0,
  cacheWriteTokens = 0,
}: Trajectory.Usage): TokenUsage => ({
  input: inputTokens,
  output: outputTokens,
  cacheRead: cacheReadTokens,
  cacheWrite: cacheWriteTokens,
  calls: 1,
});

/**
 * What each turn among `events` used, in the order they began, and all of them together. A turn's calls are in the
 * `stats` blocks of its messages; the usage on its end is read only when it has none, since it would count them twice.
 */
export const computeUsage = (
  events: readonly Trajectory.Event[],
): { readonly turns: readonly TurnUsage[]; readonly total: TokenUsage } => {
  const turns = new Map<Trajectory.ThreadId | undefined, TurnUsage>();
  const update = (turn: Trajectory.ThreadId | undefined, change: (usage: TurnUsage) => TurnUsage) =>
    turns.set(turn, change(turns.get(turn) ?? { ...NO_USAGE, ...(turn !== undefined ? { turn } : {}) }));

  for (const event of events) {
    const thread = Trajectory.threadOf(event);
    if (Trajectory.is(event, 'turnBegin')) {
      update(thread, (usage) => ({ ...usage, model: event.payload.model, started: event.created }));
    } else if (Trajectory.is(event, 'message')) {
      const turn = turns.has(thread) ? thread : undefined;
      for (const stats of event.payload.blocks.filter(isStats)) {
        if (stats.usage) {
          const added = toUsage(stats.usage);
          update(turn, (usage) => ({ ...usage, ...addUsage(usage, added), model: stats.model ?? usage.model }));
        }
      }
    } else if (Trajectory.is(event, 'turnEnd') && turns.has(thread)) {
      const { usage: ended, finishReason, error } = event.payload;
      update(thread, (usage) => ({
        ...usage,
        ...(usage.calls === 0 && ended ? toUsage(ended) : {}),
        finishReason,
        ...(error !== undefined ? { error } : {}),
      }));
    }
  }

  const list = [...turns.values()];
  return { turns: list, total: list.reduce<TokenUsage>(addUsage, NO_USAGE) };
};

const isStats = (block: ContentBlock.Any): block is ContentBlock.Stats => block._tag === 'stats';
