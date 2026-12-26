//
// Copyright 2026 DXOS.org
//

import * as Tool from 'effect/ai/Tool';
import * as Toolkit from 'effect/ai/Toolkit';
import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';
import * as Schema from 'effect/Schema';
import * as Semaphore from 'effect/Semaphore';

import { OpaqueToolkit } from '@dxos/ai';
import type * as Reducer from '@dxos/compute/Reducer';
import * as Trajectory from '@dxos/compute/Trajectory';
import { Database, type Feed } from '@dxos/echo';
import { log } from '@dxos/log';

import { TrajectoryStore } from '../session/index.ts';
import { type Extension } from './Extension.ts';

/** The trajectory event a goal is written as: one event per goal, the latest for an id being the goal. */
export const EVENT_TYPE = 'org.dxos.harness.goal';

export const GOAL_ADD = 'goal_add';
export const GOAL_UPDATE = 'goal_update';
export const GOAL_LIST = 'goal_list';

/** The names of the goal tools, for a mode that allows only them. */
export const TOOLS: readonly string[] = [GOAL_ADD, GOAL_UPDATE, GOAL_LIST];

export const State = Schema.Literals(['backlog', 'todo', 'active', 'blocked', 'completed', 'cancelled', 'failed']);
export type State = Schema.Schema.Type<typeof State>;

/** A light task of one conversation: not an ECHO object, though it may point at some. */
export const Goal = Schema.Struct({
  id: Schema.String,
  title: Schema.String,
  state: State,
  /** ECHO objects the goal is about, as DXNs; printed and never opened. */
  refs: Schema.Array(Schema.String),
  /** Why it is blocked or cancelled, or what completed it. */
  note: Schema.optional(Schema.String),
});
export type Goal = Schema.Schema.Type<typeof Goal>;

const View = Schema.Struct({ goals: Schema.Array(Goal) });
type View = Schema.Schema.Type<typeof View>;

const decodeGoal = Schema.decodeUnknownOption(Goal);

/** The goals of a conversation, folded from its trajectory. */
export const reducer: Reducer.Durable<View> = {
  id: 'goals@1',
  schema: View,
  initial: { goals: [] },
  step: (view, event) => {
    const payload = event.payload;
    if (payload._tag !== 'custom' || payload.type !== EVENT_TYPE) {
      return view;
    }
    return Option.match(decodeGoal(payload.data), {
      onNone: () => view,
      onSome: (goal) => ({
        goals: view.goals.some((other) => other.id === goal.id)
          ? view.goals.map((other) => (other.id === goal.id ? goal : other))
          : [...view.goals, goal],
      }),
    });
  },
};

/** A goal the agent still has to act on: it keeps the agent running. */
export const isOwed = (goal: Goal): boolean => goal.state === 'todo' || goal.state === 'active';

/** A goal that is not finished: it is said again after a compaction. */
export const isOpen = (goal: Goal): boolean => isOwed(goal) || goal.state === 'backlog' || goal.state === 'blocked';

/** Every goal of the conversation, in the order they were added. */
export const list = (feed: Feed.Feed): Effect.Effect<readonly Goal[], never, Database.Service> =>
  Effect.map(TrajectoryStore.load(feed, reducer), ({ state }) => state.goals);

const write = (feed: Feed.Feed, goal: Goal): Effect.Effect<void, never, Database.Service> =>
  TrajectoryStore.append(feed, [
    Trajectory.make({
      payload: { _tag: 'custom', type: EVENT_TYPE, visible: false, data: goal },
      sender: { role: 'assistant' },
    }),
  ]);

/** The goals as the model reads them, one a line. */
export const format = (goals: readonly Goal[]): string =>
  goals.length === 0
    ? 'There are no goals.'
    : goals
        .map(
          (goal) =>
            `- [${goal.state}] ${goal.id}: ${goal.title}` +
            (goal.refs.length > 0 ? ` (${goal.refs.join(', ')})` : '') +
            (goal.note ? ` — ${goal.note}` : ''),
        )
        .join('\n');

const StateParameter = State.annotate({
  description:
    'backlog: stated, not to be done unless told. todo: will be done, not started. active: being worked on now. ' +
    'blocked: waiting on a person or something outside. completed, cancelled, failed: finished.',
});

const GoalAdd = Tool.make(GOAL_ADD, {
  description:
    'Records a goal of this conversation and returns every goal. Goals stay in front of you until they are ' +
    'finished, and an open `todo` or `active` goal keeps you working after your reply.',
  parameters: Schema.Struct({
    title: Schema.String.annotate({ description: 'What is to be achieved, in one line.' }),
    state: Schema.optional(StateParameter),
    refs: Schema.optional(
      Schema.Array(Schema.String).annotate({ description: 'DXNs of the objects the goal is about.' }),
    ),
    note: Schema.optional(
      Schema.String.annotate({ description: 'Why it starts blocked or in the backlog, if it does.' }),
    ),
  }),
  success: Schema.String,
});

const GoalUpdate = Tool.make(GOAL_UPDATE, {
  description: 'Changes a goal (its state, title or note) and returns every goal.',
  parameters: Schema.Struct({
    id: Schema.String.annotate({ description: 'The id of the goal, as listed.' }),
    state: Schema.optional(StateParameter),
    title: Schema.optional(Schema.String),
    note: Schema.optional(
      Schema.String.annotate({ description: 'Why it is blocked or cancelled, or what completed it.' }),
    ),
  }),
  success: Schema.String,
});

const GoalList = Tool.make(GOAL_LIST, {
  description: 'Returns every goal of this conversation with its state.',
  parameters: Tool.EmptyParams,
  success: Schema.String,
});

const GoalToolkit = Toolkit.make(GoalAdd, GoalUpdate, GoalList);

export type Options = {
  /**
   * Follow-ups in a row that may end with no goal changing before the extension stops asking for more.
   * @default 2
   */
  readonly maxIdle?: number;
};

/**
 * The goals extension: every turn gets the goal tools, an open `todo` or `active` goal continues the request, and
 * the unfinished goals are said again after a compaction.
 */
export const extension = (feed: Feed.Feed, db: Database.Database, { maxIdle = 2 }: Options = {}): Extension => {
  const withDb = <A>(effect: Effect.Effect<A, never, Database.Service>): Effect.Effect<A> =>
    Effect.provideService(effect, Database.Service, { db });
  // The goals as this harness last wrote them: a read straight after a write may not show it yet.
  let latest: readonly Goal[] | undefined;
  const current = Effect.map(list(feed), (stored) => {
    const known = new Map((latest ?? []).map((goal) => [goal.id, goal]));
    const merged = stored.map((goal) => known.get(goal.id) ?? goal);
    const unseen = (latest ?? []).filter((goal) => !stored.some((other) => other.id === goal.id));
    return [...merged, ...unseen];
  });
  // Lanes run turns side by side, so a read, an id allocation and its write must not interleave with another's.
  const lock = Semaphore.makeUnsafe(1);
  const put = Effect.fnUntraced(function* (goal: Goal) {
    yield* write(feed, goal);
    const goals = yield* current;
    latest = goals.some((other) => other.id === goal.id)
      ? goals.map((other) => (other.id === goal.id ? goal : other))
      : [...goals, goal];
    return format(latest);
  });

  // What the owed goals looked like at the last follow-up, and how many follow-ups since have left them so.
  let asked: string | undefined;
  let idle = 0;

  return {
    name: 'goals',
    tools: OpaqueToolkit.make(
      GoalToolkit,
      GoalToolkit.toLayer({
        [GOAL_ADD]: ({ title, state, refs, note }) =>
          withDb(
            Effect.gen(function* () {
              const goals = yield* current;
              return yield* put({
                id: `g${goals.length + 1}`,
                title,
                state: state ?? 'todo',
                refs: refs ?? [],
                ...(note ? { note } : {}),
              });
            }).pipe(lock.withPermits(1)),
          ),
        [GOAL_UPDATE]: ({ id, state, title, note }) =>
          withDb(
            Effect.gen(function* () {
              const goals = yield* current;
              const goal = goals.find((other) => other.id === id);
              if (goal === undefined) {
                return `There is no goal ${id}.\n${format(goals)}`;
              }
              return yield* put({
                ...goal,
                ...(state !== undefined ? { state } : {}),
                ...(title !== undefined ? { title } : {}),
                ...(note !== undefined ? { note } : {}),
              });
            }).pipe(lock.withPermits(1)),
          ),
        [GOAL_LIST]: () => withDb(Effect.map(current, format)),
      }),
    ),
    route: (entry) => {
      // A person spoke, so the agent may try again on goals it had stopped making progress on.
      if (entry.external) {
        asked = undefined;
        idle = 0;
      }
      return undefined;
    },
    // Every goal tool answers with the whole list, so the goals are out of view only after a compaction.
    restate: (reason) =>
      reason === 'began'
        ? Effect.succeed([])
        : Effect.map(current, (goals) => {
            const open = goals.filter(isOpen);
            return open.length > 0 ? [`The goals of this conversation that are not finished:\n${format(open)}`] : [];
          }),
    requestEnded: Effect.map(current, (goals) => {
      const owed = goals.filter(isOwed);
      if (owed.length === 0) {
        asked = undefined;
        idle = 0;
        return undefined;
      }
      // Only a goal changing state is progress: a reworded note alone must not keep the follow-ups coming.
      const signature = JSON.stringify(goals.map((goal) => [goal.id, goal.state]));
      idle = asked === signature ? idle + 1 : 0;
      asked = signature;
      if (idle >= maxIdle) {
        log.info('goals unchanged after follow-ups, leaving them open', { owed: owed.length, idle });
        return undefined;
      }
      return (
        `These goals are still open:\n${format(owed)}\n` +
        `Work on them now. Mark each with ${GOAL_UPDATE} as you go: active when you start it, then completed, ` +
        'blocked (waiting on a person or something outside), failed or cancelled.'
      );
    }),
  };
};
