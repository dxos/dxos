//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Schema from 'effect/Schema';

import * as Operation from '@dxos/compute/Operation';
import * as Trace from '@dxos/compute/Trace';
import { Database, Format, Obj, Ref, Type } from '@dxos/echo';
import { DXN } from '@dxos/keys';
// Person is referenced in Actor.Actor's inferred type (via the contact ref); importing it lets
// the compiler name the operation types portably (TS2883).
// eslint-disable-next-line unused-imports/no-unused-imports
import { Actor, File, Milestone, type Person, Task, TaskSet } from '@dxos/types';

/**
 * Linear-shaped task verbs (MILESTONE-5.md §7.2). Verbs enforce what models get wrong with raw
 * object CRUD: defaults (`status: 'todo'`), set membership, schema-checked patches.
 *
 * They are the single write path because the invariants span objects: a task's entry in
 * `TaskSet.tasks` and its lifecycle parent edge must move together, a milestone must belong to the
 * task's own set, and deleting either has to sweep the refs left behind.
 *
 * Subjects are refs, not live objects, so the verbs are invocable from a remote host (the edge
 * operation-service projects them as MCP tools) where only the reference crosses the wire.
 */

/**
 * Files a task into its set's tree — the `tasks` list for a root, its parent's `subtasks` for a
 * sub-task, which a generic object create leaves untouched — and rejects a milestone or parent
 * belonging to another set.
 */
export const CreateTask = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.tasks.create'),
    name: 'Create Task',
    description:
      "Create a task in a task set. Defaults status to todo. A sub-task with no assignee takes its parent task's " +
      'person.',
    icon: 'ph--check-circle--regular',
  },
  services: [Database.Service],
  input: Schema.Struct({
    taskSet: Ref.Ref(TaskSet.TaskSet).annotate({
      description: 'The task set (container) the task files into.',
    }),
    title: Schema.String,
    description: Schema.optional(Schema.String),
    status: Schema.optional(Task.Status),
    priority: Schema.optional(Task.Priority),
    estimate: Schema.optional(Task.Estimate),
    assignee: Schema.optional(Actor.Actor),
    /** The agent doing the work for the assignee. */
    delegate: Schema.optional(Actor.Actor),
    /** Parent task for a sub-task, which is appended to its `subtasks`; omit for a root of the set. */
    parentTask: Schema.optional(Ref.Ref(Task.Task)),
    /** Milestone to file the task under; omit for the backlog. Must belong to the same task set. */
    milestone: Schema.optional(Ref.Ref(Milestone.Milestone)),
  }),
  // JSON snapshot, not a live object: the handler may run on a remote host (edge
  // operation-service) where only serializable values cross the wire — same contract as
  // `database.objectCreate`.
  output: Schema.Struct({
    task: Type.getSchema(Task.Task),
  }),
}).pipe(Operation.mutation('write'));

/** The coding-agent session a verb attributes work to, by its harness session id. */
const RemoteSessionInput = Schema.Struct({
  sessionId: Schema.String.annotate({ description: 'The harness session id (your own, when claiming work).' }),
  title: Schema.optional(Schema.String),
  repo: Schema.optional(Schema.String),
  branch: Schema.optional(Schema.String),
  worktree: Schema.optional(Schema.String),
});

/**
 * The only writer that may re-parent a task: a generic object update cannot reject a cycle or a
 * cross-set parent, nor move the lifecycle edge that decides what the task cascades with.
 */
export const UpdateTask = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.tasks.update'),
    name: 'Update Task',
    description:
      'Patch task fields: title, description, status, priority, estimate, assignee, delegate. Null clears a field. ' +
      'The assignee answers for the task; the delegate is the agent doing the work for them. ' +
      "`status: done` on a task a person answers for is stored as `review` until they accept it; the result's " +
      '`changed.status` is the stored status, and is absent when the status did not change. ' +
      'Pass `remoteSession` with a harness session id to delegate the task to that coding-agent session, ' +
      'creating the session record in the space if it is not there yet. A session works for a person: ' +
      'when the task has no person as its assignee, also pass `assignee: { identityDid, name }` with the ' +
      '`identityDid` and `displayName` that `whoami` returns. A task answers to its own person, else its ' +
      "parent's: an agent claim keeps that person and ignores a different `assignee`; reassign in its own edit. " +
      'A task with sub-tasks is one unit of work: delegating or starting any task in a tree ' +
      'delegates (and starts, if not yet started) its root and every sub-task too.',
    icon: 'ph--pencil-simple--regular',
  },
  services: [Database.Service, Trace.TraceService],
  input: Schema.Struct({
    task: Ref.Ref(Task.Task),
    title: Schema.optional(Schema.String),
    // `null` clears an optional field, matching `Task.Edit` — without it the operation can set an
    // assignee but never remove one.
    description: Schema.optional(Schema.NullOr(Schema.String)),
    status: Schema.optional(Task.Status),
    priority: Schema.optional(Schema.NullOr(Task.Priority)),
    estimate: Schema.optional(Schema.NullOr(Task.Estimate)),
    assignee: Schema.optional(Schema.NullOr(Actor.Actor)),
    delegate: Schema.optional(Schema.NullOr(Actor.Actor)),
    /**
     * Delegate the task to a coding-agent session, by the harness session id — one call, rather than
     * looking the session object up first and composing the actor by hand.
     *
     * An agent's actor is the object it IS, so the delegate it produces carries a `subject` ref to
     * the session; a bare `{ role: 'assistant' }` would record that AN assistant has the task but
     * not which run, and a session's own check-in finds its open tasks by that ref. The session is
     * created in the task's space when this id is not recorded there yet, so an agent can claim
     * work on its first call. A task no person answers for is refused unless `assignee` names one:
     * the handler cannot see whose grant the session holds, so the caller supplies it from `whoami`.
     */
    remoteSession: Schema.optional(RemoteSessionInput),
    /** Re-file under a milestone; `null` moves the task to the backlog. */
    milestone: Schema.optional(Schema.NullOr(Ref.Ref(Milestone.Milestone))),
    /** Re-parent as a sub-task; `null` promotes the task to a root of its set. */
    parentTask: Schema.optional(Schema.NullOr(Ref.Ref(Task.Task))),
  }),
  // The delta, not the task: a full snapshot carries the whole history, which dwarfs the edit it
  // reports and fills an agent's context. Read the task for anything else.
  output: Schema.Struct({
    task: Ref.Ref(Task.Task),
    /** Only the fields this call changed, at their new value; a cleared field is `null`. */
    changed: Schema.Struct({
      title: Schema.optional(Schema.String),
      description: Schema.optional(Schema.NullOr(Schema.String)),
      status: Schema.optional(Task.Status),
      priority: Schema.optional(Schema.NullOr(Task.Priority)),
      estimate: Schema.optional(Schema.NullOr(Task.Estimate)),
      assignee: Schema.optional(Schema.NullOr(Actor.Actor)),
      delegate: Schema.optional(Schema.NullOr(Actor.Actor)),
      milestone: Schema.optional(Schema.NullOr(Ref.Ref(Milestone.Milestone))),
      parentTask: Schema.optional(Schema.NullOr(Ref.Ref(Task.Task))),
    }),
    /** The history entry this edit appended; absent when it recorded none. */
    historyEntry: Schema.optional(Task.HistoryEntry),
  }),
}).pipe(Operation.mutation('write'));

/**
 * Files a question on a task and blocks the task on it — the task-addressed counterpart of the chat's
 * planning tool, for an agent that has a task ref but no conversation (one driving the MCP verbs).
 * The question is an entry in the task's own history, so the person answering sees it on the task.
 */
export const AskQuestion = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.tasks.askQuestion'),
    name: 'Ask Question',
    description:
      'Ask the user a question you cannot answer yourself about one task, and block the task on it. ' +
      'The question is recorded in the task history, where the user answers it. Offer likely answers ' +
      'in `options`; the user may still type their own. Refused while the task already has an ' +
      'unanswered question. Pass `remoteSession` with your harness session id to delegate the blocked task ' +
      'to your session; that is refused when no person answers for the task or its tree, so first claim it with ' +
      "`tasks-update`, naming the person `whoami` returns as `assignee`. Read the answer back later from the task's " +
      '`history`: the entry with ' +
      '`event: "answer"` whose `questionId` is the id this returns.',
    icon: 'ph--question--regular',
  },
  services: [Database.Service, Trace.TraceService],
  input: Schema.Struct({
    task: Ref.Ref(Task.Task),
    question: Schema.String.annotate({ description: 'The question, as put to the user.' }),
    context: Schema.optional(
      Schema.String.annotate({ description: 'Why you are asking — what you are blocked on, in a sentence or two.' }),
    ),
    options: Schema.optional(
      Schema.Array(Task.AnswerOption).annotate({
        description: 'Suggested answers. Omit when you have no plausible candidates.',
      }),
    ),
    /** Who is asking; recorded on the question and on the status change it causes. */
    actor: Schema.optional(Actor.Actor),
    /**
     * Delegates the blocked task to the asking coding-agent session, as `UpdateTask` does, and makes
     * that session the asker — a session's check-in lists its open tasks by the delegate ref.
     */
    remoteSession: Schema.optional(RemoteSessionInput),
  }),
  // JSON snapshot, not a live object — see the create/update verbs above.
  output: Schema.Struct({
    /** Id of the question's entry in the task's history. */
    questionId: Schema.String,
    task: Type.getSchema(Task.Task),
  }),
}).pipe(Operation.mutation('write'));

/**
 * Records a person's answer to a question in a task's history. It only writes the answer: waking a
 * chat that asked is the assistant plugin's own `AnswerQuestion`, and an agent that asked over the
 * MCP reads the answer back from the task.
 */
export const AnswerQuestion = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.tasks.answerQuestion'),
    name: 'Answer Question',
    description: "Answer a question in a task's history.",
    icon: 'ph--check-circle--regular',
    // The asker is an agent; handing it the tool to answer its own question is a footgun.
    skipRegistry: true,
  },
  services: [Database.Service, Trace.TraceService],
  input: Schema.Struct({
    task: Ref.Ref(Task.Task),
    /** Id of the question's entry in the task's history. */
    question: Schema.String,
    answer: Schema.String.annotate({ description: "The chosen option's title, or free-form text." }),
    actor: Schema.optional(Actor.Actor),
  }),
  output: Schema.Struct({
    /** False when the answer was blank, the question is unknown, or it was already answered. */
    accepted: Schema.Boolean,
  }),
}).pipe(Operation.mutation('write'));

/**
 * Closes a task in `review` on a person's sign-off — the one write that may reach `done` on a task
 * a person answers for (see `Task.approve`).
 */
export const AcceptTask = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.tasks.accept'),
    name: 'Accept Task',
    description: 'Sign off on a finished task and close it.',
    icon: 'ph--check-circle--regular',
    skipRegistry: true,
  },
  services: [Database.Service, Trace.TraceService],
  input: Schema.Struct({
    task: Ref.Ref(Task.Task),
    actor: Schema.optional(Actor.Actor),
  }),
  output: Schema.Void,
}).pipe(Operation.mutation('write'));

export const TaskRestorePoint = Schema.Struct({
  entries: Schema.Array(
    Schema.Struct({
      task: Type.getSchema(Task.Task),
      index: Schema.optional(Schema.Number).annotate({
        description:
          "Position the deleted task held in its parent's `subtasks` (or the set's `tasks`); absent for its " +
          'sub-tasks, which stay listed by their own restored parents.',
      }),
    }),
  ).annotate({
    description: 'The deleted task and every sub-task that went with it.',
  }),
  taskSet: Schema.optional(Type.getSchema(TaskSet.TaskSet)).annotate({
    description: 'The set the tasks were filed in, when they were in one.',
  }),
  parentTask: Schema.optional(Type.getSchema(Task.Task)).annotate({
    description: 'The task the deleted task was a sub-task of; absent for a root.',
  }),
});

export type TaskRestorePoint = Schema.Schema.Type<typeof TaskRestorePoint>;

/**
 * Records an object the task produced — a file, a document, a sheet — on `Task.artifacts`. Its own
 * verb because membership is compared by entity id, so adding the same object twice is a no-op,
 * which a generic patch of the ref array cannot promise.
 */
export const AddArtifact = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.tasks.addArtifact'),
    name: 'Add Task Artifact',
    description:
      'Attach an existing object (e.g. a File created by file.createFromUpload) to a task as an artifact ' +
      'the task produced. Adding the same object twice is a no-op. A pull request is recorded on the task ' +
      'given — attach a PR that fixes one sub-task to that sub-task, and one covering the whole tree to its ' +
      'root; it is refused only when that task already has a different open PR.',
    icon: 'ph--paperclip--regular',
  },
  services: [Database.Service],
  input: Schema.Struct({
    task: Ref.Ref(Task.Task),
    object: Ref.Ref(Obj.Unknown).annotate({ description: 'The object to attach, e.g. the File from an upload.' }),
  }),
  output: Schema.Struct({
    task: Type.getSchema(Task.Task),
  }),
}).pipe(Operation.mutation('write'));

/**
 * Attaches a file to a task, which then owns it, and records the attachment in the task's history.
 * Separate from {@link AddArtifact}: an artifact is something the task produced and belongs elsewhere.
 */
export const AddAttachment = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.tasks.addAttachment'),
    name: 'Add Task Attachment',
    description:
      'Attach an existing File (e.g. one created by file.createFromUpload) to a task. The task takes ' +
      'ownership, so deleting the task deletes the file. Attaching the same file twice is a no-op; a ' +
      'file already owned by another object is rejected.',
    icon: 'ph--paperclip--regular',
  },
  services: [Database.Service],
  input: Schema.Struct({
    task: Ref.Ref(Task.Task),
    file: Ref.Ref(File.File),
    /** Who attached it; recorded on the history entry. */
    actor: Schema.optional(Actor.Actor),
  }),
  output: Schema.Struct({
    task: Type.getSchema(Task.Task),
  }),
}).pipe(Operation.mutation('write'));

/**
 * Detaches a file from a task and deletes it, since the task owned it, recording the removal in the
 * task's history.
 */
export const RemoveAttachment = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.tasks.removeAttachment'),
    name: 'Remove Task Attachment',
    description:
      'Remove a file attached to a task, deleting the file. Removing a file that is not attached is a no-op.',
    icon: 'ph--trash--regular',
  },
  services: [Database.Service],
  input: Schema.Struct({
    task: Ref.Ref(Task.Task),
    file: Ref.Ref(File.File),
    /** Who removed it; recorded on the history entry. */
    actor: Schema.optional(Actor.Actor),
  }),
  output: Schema.Struct({
    task: Type.getSchema(Task.Task),
  }),
}).pipe(Operation.mutation('destructive'));

/**
 * Removes a task and its sub-tasks. `Database.remove` cascades along the parent edge, but the list
 * that holds the task — its parent's `subtasks` or the set's `tasks` — is a separate record, so a
 * generic delete leaves the entry dangling behind it.
 */
export const DeleteTask = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.tasks.delete'),
    name: 'Delete Task',
    description: 'Delete a task and its sub-tasks, removing them from the task set.',
    icon: 'ph--trash--regular',
  },
  services: [Database.Service],
  input: Schema.Struct({
    task: Ref.Ref(Task.Task),
  }),
  output: Schema.Struct({
    /** Ids of the deleted task and every sub-task that went with it. */
    deleted: Schema.Array(Schema.String),
    restore: TaskRestorePoint,
  }),
}).pipe(Operation.mutation('destructive'));

export const RestoreTasks = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.tasks.restore'),
    name: 'Restore Tasks',
    description: 'Restore deleted tasks and their sub-tasks to their task set.',
    icon: 'ph--clock-counter-clockwise--regular',
  },
  input: TaskRestorePoint,
  output: Schema.Void,
}).pipe(Operation.mutation('write'));

/**
 * Repositions a task among its siblings — the set's `tasks` for a root, its parent's `subtasks`
 * otherwise. There is no sort key to patch — list order is the order — so ordering is unreachable
 * from a generic object update.
 *
 * Re-parenting is part of the same verb because a drop in the tree is both at once: doing it as
 * `UpdateTask` then `MoveTask` leaves a window where the task hangs at the end of its new parent
 * before the position lands, and costs two undo entries for one gesture.
 *
 * The input carries every object the write touches, so the handler needs no query and no
 * services. With loaded refs it completes without an async boundary — a drop runs it under
 * `Effect.runSync` so the write lands in the gesture frame, with no optimistic overlay — while
 * unloaded refs (e.g. an agent caller) load asynchronously through the same path.
 */
export const MoveTask = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.tasks.move'),
    name: 'Move Task',
    description: 'Reposition a task among its siblings, optionally re-parenting it — list order is the task order.',
    icon: 'ph--arrows-down-up--regular',
  },
  input: Schema.Struct({
    task: Ref.Ref(Task.Task),
    /** The set the task belongs to; omit to use the set holding the task's root. */
    taskSet: Schema.optional(Ref.Ref(TaskSet.TaskSet)),
    /** Insert immediately before this sibling; omit to move to the end of the siblings. */
    before: Schema.optional(Ref.Ref(Task.Task)),
    /** Re-parent as a sub-task; `null` promotes the task to a root of its set (as `UpdateTask`). */
    parentTask: Schema.optional(Schema.NullOr(Ref.Ref(Task.Task))),
  }),
  output: Schema.Struct({
    task: Type.getSchema(Task.Task),
  }),
}).pipe(Operation.mutation('write'));

/**
 * Moves a task, with its whole sub-task tree, into another task set (e.g. another project's).
 * `MoveTask` cannot: it only repositions within one set.
 *
 * - The subtree travels: descendants stay listed under the moved task, so the tree arrives intact,
 *   while the moved task becomes a root of the target (its old parent stays behind).
 * - `milestone` is cleared on every moved task: milestones belong to the old set, and a ref into
 *   another set's sequence would group the task under a milestone the target cannot show.
 * - `dependsOn` is kept in both directions: it is an execution constraint, not set membership, and
 *   a set's readiness reads a dependency outside its task list as satisfied, so nothing is stranded.
 */
export const MoveTaskToSet = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.tasks.moveToSet'),
    name: 'Move Task To Set',
    description:
      'Move a task and its sub-tasks into another task set (e.g. another project), clearing their milestones.',
    icon: 'ph--arrow-square-out--regular',
  },
  services: [Database.Service],
  input: Schema.Struct({
    task: Ref.Ref(Task.Task),
    /** The destination set; the moved task is appended to its roots, its subtree under it. */
    taskSet: Ref.Ref(TaskSet.TaskSet),
  }),
  output: Schema.Struct({
    task: Type.getSchema(Task.Task),
    /** Ids of the task and every sub-task that moved with it. */
    moved: Schema.Array(Schema.String),
  }),
}).pipe(Operation.mutation('write'));

/** Opaque forward cursor; currently an encoded offset, so the wire shape survives a key-cursor swap. */
export const TaskCursor = Schema.String;

/**
 * Reads a set's tasks in order, which a generic query cannot: order lives in the `tasks` and
 * `subtasks` lists (read in tree pre-order), and a task's effective milestone is inherited up the
 * parent chain rather than stored. Also filters by an assignee's or delegate's DID, email or name.
 */
export const ListTasks = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.tasks.list'),
    name: 'List Tasks',
    description:
      "List tasks in a task set (or a project's task set), in set order. Filter by status, assignee, delegate, or milestone; page with `after`/`limit`.",
    icon: 'ph--list-checks--regular',
  },
  services: [Database.Service],
  input: Schema.Struct({
    /** Container to list. Exactly one of `taskSet` / `project` — a project lists its own task set. */
    taskSet: Schema.optional(Ref.Ref(TaskSet.TaskSet)),
    project: Schema.optional(Ref.Ref(Obj.Unknown)).annotate({
      description: 'Project whose task set is listed (org.dxos.type.project).',
    }),
    status: Schema.optional(Task.Status),
    /** Matches the assignee by DID, email, or display name — whichever the actor carries. */
    assignee: Schema.optional(Schema.String),
    /** Matches the delegate the same way. */
    delegate: Schema.optional(Schema.String),
    /** Only tasks under this milestone (inherited by sub-tasks from their nearest ancestor). */
    milestone: Schema.optional(Ref.Ref(Milestone.Milestone)),
    /** Include sub-tasks; by default only root tasks of the set. */
    includeSubtasks: Schema.optional(Schema.Boolean),
    after: Schema.optional(TaskCursor),
    limit: Schema.optional(Schema.Number).annotate({ description: 'Page size (default 50, max 200).' }),
  }),
  // JSON snapshots, not live objects — see the create/update verbs above.
  output: Schema.Struct({
    tasks: Schema.Array(Type.getSchema(Task.Task)),
    /** Present when more results remain; pass back as `after`. */
    nextCursor: Schema.optional(TaskCursor),
  }),
}).pipe(Operation.mutation('none'));

//
// Milestones. A milestone is an ordered span of work within a task set; it carries no status of
// its own, so `milestoneList` reports progress derived from the tasks filed under it.
//

/**
 * Appends to the set's `milestones` array, which is both the membership record and the sequence
 * `milestoneMove` reorders — neither reachable from a generic object create.
 */
export const CreateMilestone = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.tasks.createMilestone'),
    name: 'Create Milestone',
    description:
      'Create a milestone in a task set, appended to the milestone sequence. ' +
      'Returns `{ milestone }`, the object itself: pass `Ref.make(milestone)` where a ref is wanted.',
    icon: 'ph--flag-banner--regular',
  },
  services: [Database.Service],
  input: Schema.Struct({
    taskSet: Ref.Ref(TaskSet.TaskSet),
    name: Schema.String,
    /** What done means for this milestone. */
    description: Schema.optional(Schema.String),
    targetDate: Schema.optional(Format.DateOnly).annotate({ description: 'Target date as YYYY-MM-DD.' }),
  }),
  output: Schema.Struct({
    milestone: Type.getSchema(Milestone.Milestone),
  }),
}).pipe(Operation.mutation('write'));

/**
 * Removes a milestone and releases its tasks to the backlog, matching Linear and GitHub. A generic
 * delete would leave both the set's `milestones` entry and every task's `milestone` ref behind.
 */
export const DeleteMilestone = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.tasks.deleteMilestone'),
    name: 'Delete Milestone',
    description: 'Delete a milestone. Its tasks are kept and fall back to the backlog.',
    icon: 'ph--trash--regular',
  },
  services: [Database.Service],
  input: Schema.Struct({
    milestone: Ref.Ref(Milestone.Milestone),
  }),
  output: Schema.Struct({
    /** Number of tasks that fell back to the backlog. */
    releasedTasks: Schema.Number,
  }),
}).pipe(Operation.mutation('destructive'));

/**
 * Repositions a milestone within its set's `milestones` array, which is the milestone sequence —
 * order is the array, not a field a generic update could patch.
 */
export const MoveMilestone = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.tasks.moveMilestone'),
    name: 'Move Milestone',
    description: 'Reposition a milestone within its task set — array order is the milestone sequence.',
    icon: 'ph--arrows-down-up--regular',
  },
  services: [Database.Service],
  input: Schema.Struct({
    milestone: Ref.Ref(Milestone.Milestone),
    /** Insert immediately before this milestone; omit to move to the end. */
    before: Schema.optional(Ref.Ref(Milestone.Milestone)),
  }),
  output: Schema.Struct({
    milestone: Type.getSchema(Milestone.Milestone),
  }),
}).pipe(Operation.mutation('write'));

/**
 * Lists a set's milestones in sequence with progress. A milestone stores no status: `done`/`total`
 * are counted from the tasks filed under it, so a generic query returns neither.
 */
export const ListMilestones = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.tasks.listMilestone'),
    name: 'List Milestones',
    description: "List a task set's milestones in sequence, with progress derived from their tasks.",
    icon: 'ph--flag-banner--regular',
  },
  services: [Database.Service],
  input: Schema.Struct({
    taskSet: Schema.optional(Ref.Ref(TaskSet.TaskSet)),
    project: Schema.optional(Ref.Ref(Obj.Unknown)).annotate({
      description: 'Project whose task set is listed (org.dxos.type.project).',
    }),
  }),
  output: Schema.Struct({
    milestones: Schema.Array(
      Schema.Struct({
        id: Schema.String,
        name: Schema.String,
        description: Schema.optional(Schema.String),
        targetDate: Schema.optional(Format.DateOnly),
        /** Tasks owed (cancelled ones excluded) and how many are done — a milestone stores no status. */
        total: Schema.Number,
        done: Schema.Number,
      }),
    ),
  }),
}).pipe(Operation.mutation('none'));
