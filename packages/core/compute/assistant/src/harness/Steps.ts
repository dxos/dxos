//
// Copyright 2026 DXOS.org
//

import * as Tool from 'effect/ai/Tool';
import * as Toolkit from 'effect/ai/Toolkit';
import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';
import * as Queue from 'effect/Queue';
import * as Schema from 'effect/Schema';
import * as Semaphore from 'effect/Semaphore';

import { OpaqueToolkit } from '@dxos/ai';
import * as Agent from '@dxos/compute/Agent';
import type * as Reducer from '@dxos/compute/Reducer';
import * as Trajectory from '@dxos/compute/Trajectory';
import { Database, type Feed, Obj } from '@dxos/echo';
import { EID, EntityId } from '@dxos/keys';
import { log } from '@dxos/log';
import { Task } from '@dxos/types';

import { TrajectoryStore } from '../session/index.ts';
import { type Extension } from './Extension.ts';

/** The trajectory event a step is written as: one event per change, the latest for an id being the step. */
export const EVENT_TYPE = 'org.dxos.harness.step';

/** The event a change of status of one of the session's tasks is written as, which its time is counted from. */
export const TASK_EVENT_TYPE = 'org.dxos.harness.taskStatus';

/** What a step was written as when it was called a goal; read, and never written. */
export const LEGACY_EVENT_TYPE = 'org.dxos.harness.goal';

export const STEP_ADD = 'step_add';
export const STEP_UPDATE = 'step_update';
export const STEP_LIST = 'step_list';

/** The names of the step tools, for a mode that allows only them. */
export const TOOLS: readonly string[] = [STEP_ADD, STEP_UPDATE, STEP_LIST];

/** The statuses of a task a step can have, so the two read alike. */
export const Status = Schema.Literals(['backlog', 'todo', 'started', 'blocked', 'done', 'cancelled', 'failed']);
export type Status = Schema.Schema.Type<typeof Status>;

/** A light task of one session, with a subset of a task's contract: not an ECHO object, though it may point at some. */
export const Step = Schema.Struct({
  id: Schema.String,
  title: Schema.String,
  status: Status,
  /** The step (by id) or the session's task (by entity id) it is part of; absent for a step of the session itself. */
  parent: Schema.optional(Schema.String),
  /** ECHO objects the step is about, as DXNs; printed and never opened. */
  refs: Schema.Array(Schema.String),
  /** Why it is blocked or cancelled, or what completed it. */
  note: Schema.optional(Schema.String),
});
export type Step = Schema.Schema.Type<typeof Step>;

/** A task of the session as its events last recorded it; `status` is absent once the task left the session. */
export const TaskRecord = Schema.Struct({ id: Schema.String, status: Schema.optional(Task.Status) });
export type TaskRecord = Schema.Schema.Type<typeof TaskRecord>;

/** Time spent on a step or a task. */
export const Timing = Schema.Struct({
  /** Milliseconds of the finished stretches of work. */
  spent: Schema.Number,
  /** When the stretch now running began, in epoch milliseconds; absent while nothing runs. */
  since: Schema.optional(Schema.Number),
});
export type Timing = Schema.Schema.Type<typeof Timing>;

export const View = Schema.Struct({
  /** In the order they were added. */
  steps: Schema.Array(Step),
  tasks: Schema.Array(TaskRecord),
  /** By the id of the step or task; an item never worked on has none. */
  timings: Schema.Record(Schema.String, Timing),
  /** When the status last changed, in epoch milliseconds, by the id of the step or task; none where it is not known. */
  changed: Schema.Record(Schema.String, Schema.Number),
});
export type View = Schema.Schema.Type<typeof View>;

export const EMPTY: View = { steps: [], tasks: [], timings: {}, changed: {} };

const LegacyGoal = Schema.Struct({
  id: Schema.String,
  title: Schema.String,
  state: Schema.Literals(['backlog', 'todo', 'active', 'blocked', 'completed', 'cancelled', 'failed']),
  refs: Schema.Array(Schema.String),
  note: Schema.optional(Schema.String),
});

const fromLegacy = ({ state, ...goal }: Schema.Schema.Type<typeof LegacyGoal>): Step => ({
  ...goal,
  status: state === 'active' ? 'started' : state === 'completed' ? 'done' : state,
});

const TaskChange = Schema.Struct({
  ...TaskRecord.fields,
  /** When the task's log last says its status changed, if that is not when the event was written. */
  at: Schema.optional(Schema.Number),
  /** False when `at` is of an earlier status: clocks stop there, but this one was set later. */
  dated: Schema.optional(Schema.Boolean),
});

const decodeStep = Schema.decodeUnknownOption(Step);
const decodeGoal = Schema.decodeUnknownOption(LegacyGoal);
const decodeTaskChange = Schema.decodeUnknownOption(TaskChange);

const upsert = <T extends { readonly id: string }>(items: readonly T[], item: T): readonly T[] =>
  items.some(({ id }) => id === item.id)
    ? items.map((other) => (other.id === item.id ? item : other))
    : [...items, item];

/** Statuses no more time is spent in, whatever is still open beneath the item. */
const STOPPED: ReadonlySet<Task.Status> = new Set<Task.Status>(['done', 'review', 'duplicate', 'cancelled', 'failed']);

/** The items being worked on: started, or with a child that is, until they stop. */
const running = ({ steps, tasks }: Pick<View, 'steps' | 'tasks'>): ReadonlySet<string> => {
  const status = new Map<string, Task.Status | undefined>(
    [...tasks, ...steps].map((item) => [item.id, item.status] as const),
  );
  const started = steps.filter((step) => step.status === 'started').map((step) => step.id);
  const parents = new Map(steps.map((step) => [step.id, step.parent]));
  const ids = new Set<string>(tasks.filter((task) => task.status === 'started').map((task) => task.id));
  for (const id of started) {
    let current: string | undefined = id;
    // A malformed cycle ends at an item already counted.
    while (current !== undefined && !ids.has(current) && !STOPPED.has(status.get(current) ?? 'todo')) {
      ids.add(current);
      current = parents.get(current);
    }
  }
  return ids;
};

/** `view` with its clocks started and stopped, at `at`, for what is now being worked on. */
const retime = (view: View, at: number): View => {
  const ids = running(view);
  const timings: Record<string, Timing> = { ...view.timings };
  for (const [id, { spent, since }] of Object.entries(view.timings)) {
    if (since !== undefined && !ids.has(id)) {
      // Events of two devices can disagree about the time, and no work takes less than none.
      timings[id] = { spent: spent + Math.max(0, at - since) };
    }
  }
  for (const id of ids) {
    const timing = timings[id];
    if (timing?.since === undefined) {
      timings[id] = { spent: timing?.spent ?? 0, since: at };
    }
  }
  return { ...view, timings };
};

const omitChanged = (id: string, { [id]: _, ...changed }: View['changed']): View['changed'] => changed;

/** The times of `view` with `item`'s set to `at`, or to none, when its status is not the one it had among `items`. */
const markChanged = (
  view: View,
  items: readonly TaskRecord[],
  item: TaskRecord,
  at: number | undefined,
): View['changed'] => {
  const previous = items.find(({ id }) => id === item.id);
  if (previous && previous.status === item.status) {
    return view.changed;
  }
  return at === undefined ? omitChanged(item.id, view.changed) : { ...view.changed, [item.id]: at };
};

/** `date`, unless the recorded change is as late: it is then of an earlier status, or already recorded. */
const datedAfter = (view: View, id: string, date: number | undefined): number | undefined =>
  date !== undefined && date > (view.changed[id] ?? -Infinity) ? date : undefined;

const putStep = (view: View, step: Step, at: number): View =>
  retime({ ...view, steps: upsert(view.steps, step), changed: markChanged(view, view.steps, step, at) }, at);

/** `view` with a later change of a task to the status it already had: it left that status and came back unseen. */
const changeAgain = (view: View, id: string, date: number | undefined): View => {
  const at = view.changed[id] === undefined ? undefined : datedAfter(view, id, date);
  return at === undefined ? view : { ...view, changed: { ...view.changed, [id]: at } };
};

const isRecorded = (view: View, task: TaskRecord): boolean =>
  view.tasks.some(({ id, status }) => id === task.id && status === task.status);

/** Clocks move at `at`; the status changed at `changedAt`, if that is known. */
const putTask = (view: View, { id, status }: TaskRecord, at: number, changedAt: number | undefined): View => {
  const task: TaskRecord = { id, ...(status ? { status } : {}) };
  return retime(
    { ...view, tasks: upsert(view.tasks, task), changed: markChanged(view, view.tasks, task, changedAt) },
    at,
  );
};

/** The steps of a session, and the time spent on them and on its tasks, folded from its trajectory. */
export const reducer: Reducer.Durable<View> = {
  id: 'steps@2',
  schema: View,
  initial: EMPTY,
  step: (view, event) => {
    const payload = event.payload;
    if (payload._tag !== 'custom') {
      return view;
    }
    const written = Date.parse(event.created);
    switch (payload.type) {
      case EVENT_TYPE:
        return Option.match(decodeStep(payload.data), {
          onNone: () => view,
          onSome: (step) => putStep(view, step, written),
        });
      case LEGACY_EVENT_TYPE:
        return Option.match(decodeGoal(payload.data), {
          onNone: () => view,
          onSome: (goal) => putStep(view, fromLegacy(goal), written),
        });
      case TASK_EVENT_TYPE:
        return Option.match(decodeTaskChange(payload.data), {
          onNone: () => view,
          onSome: ({ at, dated = true, ...task }) => {
            const date = dated ? at : undefined;
            // A change with no date of its own counts from when it was found, never from an earlier one.
            return isRecorded(view, task)
              ? changeAgain(view, task.id, date)
              : putTask(view, task, at ?? written, datedAfter(view, task.id, date) ?? written);
          },
        });
      default:
        return view;
    }
  },
};

const parseDate = (date: string | undefined): number | undefined => (date === undefined ? undefined : Date.parse(date));

/**
 * `view` brought up to date with the tasks as they are now. A task can change while no agent of the session runs to
 * record it (a person marks it done), and its log then says when.
 */
export const withTasks = (view: View, tasks: readonly Task.Task[]): View =>
  tasks.reduce((current, task) => {
    const dated = parseDate(Task.statusDatedAt(task));
    const recorded = current.tasks.find(({ id }) => id === task.id);
    if (recorded?.status === task.status) {
      return changeAgain(current, task.id, dated);
    }
    const at = parseDate(Task.statusChangedAt(task)) ?? current.timings[task.id]?.since;
    return at === undefined
      ? { ...current, changed: omitChanged(task.id, current.changed) }
      : putTask(current, { id: task.id, status: task.status }, at, datedAfter(current, task.id, dated));
  }, view);

/** Milliseconds spent by `now`. */
export const elapsed = ({ spent, since }: Timing, now: number): number =>
  spent + (since === undefined ? 0 : Math.max(0, now - since));

/** A step the agent still has to act on: it keeps the agent running. */
export const isOwed = (step: Step): boolean => step.status === 'todo' || step.status === 'started';

/** A step that is not finished: it is said again after a compaction. */
export const isOpen = (step: Step): boolean => isOwed(step) || step.status === 'backlog' || step.status === 'blocked';

/** The session's steps, and the time spent on them and on its tasks. */
export const load = (feed: Feed.Feed): Effect.Effect<View, never, Database.Service> =>
  Effect.map(TrajectoryStore.load(feed, reducer), ({ state }) => state);

/** Every step of the session, in the order they were added. */
export const list = (feed: Feed.Feed): Effect.Effect<readonly Step[], never, Database.Service> =>
  Effect.map(load(feed), ({ steps }) => steps);

const write = (feed: Feed.Feed, type: string, data: unknown): Effect.Effect<void, never, Database.Service> =>
  TrajectoryStore.append(feed, [
    Trajectory.make({ payload: { _tag: 'custom', type, visible: false, data }, sender: { role: 'assistant' } }),
  ]);

/**
 * Records each change of status of the session's tasks as an event of the session, for as long as it runs. Watched
 * rather than written where a status is set, since a tool, a person and another device can each set one.
 */
export const recordTasks = Effect.fnUntraced(function* (
  chat: Agent.Session,
  feed: Feed.Feed,
): Effect.fn.Return<never, never, Database.Service> {
  const changed = yield* Queue.sliding<void>(1);
  const notify = () => {
    Queue.offerUnsafe(changed, undefined);
  };
  const watched = new Map<string, () => void>();
  const unwatch = Obj.subscribe(chat, notify);
  const view = yield* load(feed);
  const recorded = new Map(view.tasks.map(({ id, status }) => [id, status]));
  const changedAt = new Map(Object.entries(view.changed));

  // The date each task's log gave when it was last read, by task.
  const logged = new Map<string, number | undefined>();

  const record = Effect.fnUntraced(function* (options: { catchUp: boolean }) {
    const tasks = yield* Agent.loadTasks(chat);
    for (const task of tasks) {
      if (!watched.has(task.id)) {
        watched.set(task.id, Obj.subscribe(task, notify));
      }
      const status = task.status ?? 'todo';
      const date = parseDate(Task.statusChangedAt(task));
      const dated = parseDate(Task.statusDatedAt(task));
      // A status can be set with no entry in the log, whose last date is then of an earlier one.
      const isLogged = options.catchUp || (logged.has(task.id) && logged.get(task.id) !== date);
      logged.set(task.id, date);
      const known = changedAt.get(task.id);
      // One that left its status and came back unseen has only a later date to show for it.
      const isAgain = recorded.get(task.id) === status && known !== undefined && dated !== undefined && dated > known;
      // A task nobody has worked on has no time to count.
      if ((recorded.get(task.id) === status && !isAgain) || (!recorded.has(task.id) && status !== 'started')) {
        continue;
      }
      recorded.set(task.id, status);
      // Dated by the task's own log, as in `withTasks`: with the later time of the write, a stopped clock would move.
      const at = isLogged || isAgain ? date : undefined;
      changedAt.set(task.id, (at !== undefined ? dated : undefined) ?? Date.now());
      yield* write(feed, TASK_EVENT_TYPE, {
        id: task.id,
        status,
        ...(at !== undefined ? { at, ...(dated === undefined ? { dated: false } : {}) } : {}),
      });
    }
    const held = new Set(chat.tasks.map((ref) => Task.refEntityId(ref)));
    for (const [id, status] of recorded) {
      // Compared with the refs, so a task that has not loaded is not taken for one that left.
      if (status !== undefined && !held.has(EntityId.make(id))) {
        recorded.set(id, undefined);
        yield* write(feed, TASK_EVENT_TYPE, { id });
      }
    }
  });

  return yield* record({ catchUp: true }).pipe(
    Effect.andThen(Queue.take(changed).pipe(Effect.andThen(record({ catchUp: false })), Effect.forever)),
    Effect.ensuring(
      Effect.sync(() => {
        unwatch();
        watched.forEach((unsubscribe) => unsubscribe());
      }),
    ),
  );
});

const stepLine = ({ id, title, status, refs, note }: Step): string =>
  `- [${status}] ${id}: ${title}` + (refs.length > 0 ? ` (${refs.join(', ')})` : '') + (note ? ` — ${note}` : '');

/** The steps as the model reads them, one a line, each under the step or the task it is part of. */
export const format = (steps: readonly Step[], tasks: readonly Task.Task[] = []): string => {
  const shown = new Set([...tasks, ...steps].map(({ id }) => id));
  const seen = new Set<string>();
  const lines = (candidates: readonly Step[], depth: number): string[] =>
    candidates.flatMap((step) => {
      if (seen.has(step.id)) {
        return [];
      }
      seen.add(step.id);
      return ['  '.repeat(depth) + stepLine(step), ...lines(childrenOf(step.id), depth + 1)];
    });
  const childrenOf = (id: string) => steps.filter((step) => step.parent === id);
  const all = [
    ...tasks.flatMap((task) => [
      `- task [${task.status ?? 'todo'}] ${Obj.getURI(task)}: ${task.title}`,
      ...lines(childrenOf(task.id), 1),
    ]),
    ...lines(
      steps.filter((step) => step.parent === undefined || !shown.has(step.parent)),
      0,
    ),
  ];
  return all.length === 0 ? 'There are no steps.' : all.join('\n');
};

const StatusParameter = Status.annotate({
  description:
    'backlog: stated, not to be done unless told. todo: will be done, not started. started: being worked on now. ' +
    'blocked: waiting on a person or something outside. done, cancelled, failed: finished.',
});

/** What {@link STEP_UPDATE} takes as the parent to make a step one of the session itself. */
const SESSION_PARENT = 'session';

const StepAdd = Tool.make(STEP_ADD, {
  description:
    'Records a step of your own work in this session and returns every step. A step is lighter than a task: it lives ' +
    'only in this session and is not in the database, so no other tool finds or changes it. Steps stay in front of ' +
    'you until they are finished, and an open `todo` or `started` step keeps you working after your reply.',
  parameters: Schema.Struct({
    title: Schema.String.annotate({ description: 'What is to be done, in one line.' }),
    parent: Schema.optional(
      Schema.String.annotate({
        description:
          'What the step is part of: the id of another step, or the URI of a task of this session. Leave it out for ' +
          'a step that serves neither, such as answering a question.',
      }),
    ),
    status: Schema.optional(StatusParameter),
    refs: Schema.optional(
      Schema.Array(Schema.String).annotate({ description: 'DXNs of the objects the step is about.' }),
    ),
    note: Schema.optional(
      Schema.String.annotate({ description: 'Why it starts blocked or in the backlog, if it does.' }),
    ),
  }),
  success: Schema.String,
});

const StepUpdate = Tool.make(STEP_UPDATE, {
  description:
    'Changes a step of this session (its status, title, note or parent) and returns every step. Only steps: a task ' +
    'is changed with the task tools.',
  parameters: Schema.Struct({
    id: Schema.String.annotate({ description: 'The id of the step, as listed.' }),
    status: Schema.optional(StatusParameter),
    title: Schema.optional(Schema.String),
    parent: Schema.optional(
      Schema.String.annotate({
        description: `The id of the step, or the URI of the task, to move it under; \`${SESSION_PARENT}\` for neither.`,
      }),
    ),
    note: Schema.optional(
      Schema.String.annotate({ description: 'Why it is blocked or cancelled, or what completed it.' }),
    ),
  }),
  success: Schema.String,
});

const StepList = Tool.make(STEP_LIST, {
  description: 'Returns every step of this session with its status, under the task or step it is part of.',
  parameters: Tool.EmptyParams,
  success: Schema.String,
});

/** The tools the steps extension gives every turn. */
export const StepToolkit = Toolkit.make(StepAdd, StepUpdate, StepList);

/** The task `reference` names, by URI or by entity id. */
const findTask = (tasks: readonly Task.Task[], reference: string): Task.Task | undefined => {
  const eid = EID.tryParse(reference);
  const id = eid ? EID.getEntityId(eid) : reference;
  return tasks.find((task) => task.id === id);
};

/** Whether `parent` is `id` or lies beneath it, so putting `id` under it would make a loop. */
const isWithin = (steps: readonly Step[], parent: string, id: string): boolean => {
  const seen = new Set<string>();
  let current: string | undefined = parent;
  while (current !== undefined && !seen.has(current)) {
    if (current === id) {
      return true;
    }
    seen.add(current);
    current = steps.find((step) => step.id === current)?.parent;
  }
  return false;
};

export type Options = {
  /**
   * Follow-ups in a row that may end with no step changing before the extension stops asking for more.
   * @default 2
   */
  readonly maxIdle?: number;
};

/** The session whose steps an extension keeps. */
export type Session = { readonly chat: Agent.Session; readonly feed: Feed.Feed; readonly db: Database.Database };

/**
 * The steps extension: every turn gets the step tools, an open `todo` or `started` step continues the request, and
 * the unfinished steps are said again after a compaction.
 */
export const extension = ({ chat, feed, db }: Session, { maxIdle = 2 }: Options = {}): Extension => {
  const withDb = <A>(effect: Effect.Effect<A, never, Database.Service>): Effect.Effect<A> =>
    Effect.provideService(effect, Database.Service, { db });
  // The steps as this harness last wrote them: a read straight after a write may not show it yet.
  let latest: readonly Step[] | undefined;
  const current = Effect.map(list(feed), (stored) => {
    const known = new Map((latest ?? []).map((step) => [step.id, step]));
    const merged = stored.map((step) => known.get(step.id) ?? step);
    const unseen = (latest ?? []).filter((step) => !stored.some((other) => other.id === step.id));
    return [...merged, ...unseen];
  });
  const tasks = Agent.loadTasks(chat);
  // The steps under the tasks they serve; a finished task with none adds nothing.
  const print = (steps: readonly Step[]) =>
    Effect.map(tasks, (tasks) =>
      format(
        steps,
        tasks.filter((task) => Task.isOpen(task) || steps.some((step) => step.parent === task.id)),
      ),
    );
  // Of some of the steps: only the tasks they serve.
  const printSome = (steps: readonly Step[]) =>
    Effect.map(tasks, (tasks) =>
      format(
        steps,
        tasks.filter((task) => steps.some((step) => step.parent === task.id)),
      ),
    );
  // Lanes run turns side by side, so a read, an id allocation and its write must not interleave with another's.
  const lock = Semaphore.makeUnsafe(1);
  const put = Effect.fnUntraced(function* (step: Step) {
    yield* write(feed, EVENT_TYPE, step);
    latest = upsert(yield* current, step);
    return yield* print(latest);
  });
  /** The id a step keeps for the parent the model named; undefined when it names nothing of this session. */
  const resolveParent = (steps: readonly Step[], reference: string) =>
    Effect.map(tasks, (tasks) => steps.find((step) => step.id === reference)?.id ?? findTask(tasks, reference)?.id);
  const refuse = (steps: readonly Step[], reason: string) =>
    Effect.map(print(steps), (listed) => `${reason} Nothing was changed.\n${listed}`);
  const noParent = (reference: string) => `${reference} is neither a step nor a task of this session.`;

  // What the owed steps looked like at the last follow-up, and how many follow-ups since have left them so.
  let asked: string | undefined;
  let idle = 0;

  return {
    name: 'steps',
    tools: OpaqueToolkit.make(
      StepToolkit,
      StepToolkit.toLayer({
        [STEP_ADD]: ({ title, parent, status, refs, note }) =>
          withDb(
            Effect.gen(function* () {
              const steps = yield* current;
              const under = parent === undefined ? undefined : yield* resolveParent(steps, parent);
              if (parent !== undefined && under === undefined) {
                return yield* refuse(steps, noParent(parent));
              }
              return yield* put({
                id: `s${steps.length + 1}`,
                title,
                status: status ?? 'todo',
                ...(under !== undefined ? { parent: under } : {}),
                refs: refs ?? [],
                ...(note ? { note } : {}),
              });
            }).pipe(lock.withPermits(1)),
          ),
        [STEP_UPDATE]: ({ id, status, title, parent, note }) =>
          withDb(
            Effect.gen(function* () {
              const steps = yield* current;
              const step = steps.find((other) => other.id === id);
              if (step === undefined) {
                const task = findTask(yield* tasks, id);
                return yield* refuse(
                  steps,
                  task ? `${id} is a task, not a step: change it with the task tools.` : `There is no step ${id}.`,
                );
              }
              const { parent: previous, ...rest } = step;
              let under = previous;
              if (parent === SESSION_PARENT) {
                under = undefined;
              } else if (parent !== undefined) {
                under = yield* resolveParent(steps, parent);
                if (under === undefined) {
                  return yield* refuse(steps, noParent(parent));
                }
                if (isWithin(steps, under, id)) {
                  return yield* refuse(steps, `${parent} is part of ${id}, so ${id} cannot go under it.`);
                }
              }
              return yield* put({
                ...rest,
                ...(under !== undefined ? { parent: under } : {}),
                ...(status !== undefined ? { status } : {}),
                ...(title !== undefined ? { title } : {}),
                ...(note !== undefined ? { note } : {}),
              });
            }).pipe(lock.withPermits(1)),
          ),
        [STEP_LIST]: () => withDb(Effect.flatMap(current, print)),
      }),
    ),
    route: (entry) => {
      // A person spoke, so the agent may try again on steps it had stopped making progress on.
      if (entry.external) {
        asked = undefined;
        idle = 0;
      }
      return undefined;
    },
    // Every step tool answers with the list, so the steps are out of view only after a compaction.
    restate: (reason) =>
      reason === 'began'
        ? Effect.succeed(undefined)
        : Effect.gen(function* () {
            const open = (yield* current).filter(isOpen);
            return open.length > 0
              ? [`The steps of this session that are not finished:\n${yield* printSome(open)}`]
              : [];
          }),
    requestEnded: Effect.gen(function* () {
      const steps = yield* current;
      const owed = steps.filter(isOwed);
      if (owed.length === 0) {
        asked = undefined;
        idle = 0;
        return undefined;
      }
      // Only a step changing status is progress: a reworded note alone must not keep the follow-ups coming.
      const signature = JSON.stringify(steps.map((step) => [step.id, step.status]));
      idle = asked === signature ? idle + 1 : 0;
      asked = signature;
      if (idle >= maxIdle) {
        log.info('steps unchanged after follow-ups, leaving them open', { owed: owed.length, idle });
        return undefined;
      }
      return (
        `These steps are still open:\n${yield* printSome(owed)}\n` +
        `Work on them now. Mark each with ${STEP_UPDATE} as you go: started when you begin it, then done, ` +
        'blocked (waiting on a person or something outside), failed or cancelled.'
      );
    }),
  };
};
