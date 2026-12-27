//
// Copyright 2026 DXOS.org
//

//
// Seeds for the trace panel's stories: the objects are real ones in the story's space, and each process and trace
// message has the names, keys, annotations and environment Composer's runtime gives it.
//

import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';
import * as Atom from 'effect/reactivity/Atom';
import * as Stream from 'effect/Stream';

import { AiContext } from '@dxos/assistant';
import { AgentOperation } from '@dxos/assistant-toolkit';
import { FeedTraceSink, makeProcessSnapshot } from '@dxos/compute-runtime';
import * as Agent from '@dxos/compute/Agent';
import * as Instructions from '@dxos/compute/Instructions';
import * as Operation from '@dxos/compute/Operation';
import * as Process from '@dxos/compute/Process';
import * as Project from '@dxos/compute/Project';
import type * as Routine from '@dxos/compute/Routine';
import * as Script from '@dxos/compute/Script';
import * as Trace from '@dxos/compute/Trace';
import * as Trigger from '@dxos/compute/Trigger';
import { Annotation, Database, Feed, Obj, Ref } from '@dxos/echo';
import { Connection } from '@dxos/link';
import * as MarkdownOperation from '@dxos/plugin-document/MarkdownOperation';
import * as GoogleOperation from '@dxos/plugin-google/GoogleOperation';
import * as InboxOperation from '@dxos/plugin-inbox/InboxOperation';
import * as Mailbox from '@dxos/plugin-inbox/Mailbox';
import * as Wire from '@dxos/plugin-routine/Wire';
import { type Space } from '@dxos/react-client/echo';

const SECOND = 1_000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;

/** The key every session's process runs under (`SESSION_PROCESS_KEY` of agent-runtime). */
const SESSION_PROCESS_KEY = 'org.dxos.testing.process.agent';

/** What the runtime of a scenario reports. */
export type TraceSeed = { processes: Process.Process[]; messages: Trace.Message[] };

export type TraceScenario = (builder: TraceBuilder) => Effect.Effect<void, never, Database.Service>;

/** A process manager whose tree is whatever the story gave it; it runs nothing. */
export const makeStaticProcessManager = () => {
  let processes: readonly Process.Process[] = [];
  const listeners = new Set<() => void>();
  const unused = () => Effect.die(new Error('The story process manager runs nothing.'));
  const manager: Process.Manager = {
    current: unused(),
    processTree: Effect.sync(() => processes),
    processTreeAtom: Atom.make((get) => {
      const update = () => get.setSelf(processes);
      listeners.add(update);
      get.addFinalizer(() => listeners.delete(update));
      return processes;
    }),
    list: () => Effect.succeed([]),
    subscribeToTraceMessages: () => Stream.empty,
    spawn: unused,
    handles: () => Effect.succeed([]),
    attach: unused,
    grant: unused,
  };
  const setProcesses = (next: readonly Process.Process[]) => {
    processes = next;
    listeners.forEach((listener) => listener());
  };
  return { manager, setProcesses };
};

/** Runs a scenario against the space: its objects are saved, its trace is written to the space's trace feed. */
export const seedTraceScenario = Effect.fnUntraced(function* (space: Space, scenario: TraceScenario) {
  const builder = new TraceBuilder(space);
  yield* Effect.gen(function* () {
    yield* scenario(builder);
    if (builder.messages.length > 0) {
      const feed = yield* Database.add(
        Feed.make({ kind: FeedTraceSink.TRACE_FEED_KIND, name: 'Execution Trace', namespace: 'trace' }),
      );
      yield* Feed.append(feed, builder.messages);
    }
    yield* Database.flush();
  }).pipe(Effect.provide(Database.layer(space.db)));
  return builder.processes;
});

type Timing = {
  /** How long ago it started. */
  ago: number;
  state?: Process.State;
  /** How long it ran, once it has exited. */
  took?: number;
};

type Operationish = Pick<Operation.Definition.Any, 'meta'>;

/** Builds the processes and trace of a scenario as the runtime would have reported them. */
export class TraceBuilder {
  readonly processes: Process.Process[] = [];
  readonly messages: Trace.Message[] = [];
  readonly #space: Space;
  readonly #now = Date.now();
  #count = 0;

  constructor(space: Space) {
    this.#space = space;
  }

  /** A session's process, as `AgentService` spawns it. */
  session(chat: Agent.Session, { parent, ...timing }: Timing & { parent?: Process.Process }): Process.Process {
    const agent = Obj.getParent(chat);
    return this.#process({
      ...timing,
      key: SESSION_PROCESS_KEY,
      name: 'Agent',
      parent,
      environment: { space: this.#space.id, conversation: chat.feed.uri },
      annotations: Annotation.buildDictionary((dictionary) => {
        Annotation.setDictionary(dictionary, Process.HarnessHostAnnotation, true);
        Annotation.setDictionary(dictionary, Process.TargetAnnotation, Obj.getURI(chat));
        Annotation.setDictionary(dictionary, Process.SessionAnnotation, Obj.getURI(chat));
        if (agent) {
          Annotation.setDictionary(dictionary, Process.AgentAnnotation, Obj.getURI(agent));
        }
      }),
    });
  }

  /** An operation another process invoked, which spawns unnamed and inherits its parent's environment. */
  call(parent: Process.Process, operation: Operationish, timing: Timing): Process.Process {
    return this.#process({
      ...timing,
      key: operationKey(operation),
      name: null,
      parent,
      environment: parent.environment,
      annotations: inheritSession(parent),
    });
  }

  /** An operation the UI invoked on an object. */
  invoke(target: Obj.Unknown, operation: Operationish, timing: Timing): Process.Process {
    return this.#process({
      ...timing,
      key: operationKey(operation),
      name: `${operation.meta.name} (${operation.meta.key})`,
      environment: { space: this.#space.id },
      annotations: Annotation.buildDictionary((dictionary) =>
        Annotation.setDictionary(dictionary, Process.TargetAnnotation, Obj.getURI(target)),
      ),
    });
  }

  /** A run of a routine, as the trigger dispatcher spawns and traces it. */
  run(
    routine: Routine.Routine,
    operation: Operationish,
    { runOf, continues, ...timing }: Timing & { runOf?: Process.Process; continues?: boolean },
  ): Process.Process {
    const name = operation.meta.name ? `${operation.meta.name} (${operation.meta.key})` : String(operation.meta.key);
    const [trigger] = routine.triggers;
    const process = this.#process({
      ...timing,
      key: operationKey(operation),
      name,
      environment: { space: this.#space.id },
      annotations: Annotation.buildDictionary((dictionary) =>
        Annotation.setDictionary(dictionary, Process.TriggerAnnotation, trigger.uri),
      ),
    });
    this.#trace(process, operation, {
      trigger,
      ...(runOf ? { runId: runOf.pid } : {}),
      ...(continues ? { continues } : {}),
    });
    return process;
  }

  /** What EDGE ran for this space: only its trace reaches the client. */
  remote({ routine, chat, operation, ...timing }: Timing & RemoteWork): void {
    const process = this.#process({
      ...timing,
      key: operation ? operationKey(operation) : SESSION_PROCESS_KEY,
      name: operation ? null : 'Agent',
      environment: { space: this.#space.id },
      annotations: Annotation.buildDictionary(() => {}),
    });
    this.processes.pop();
    this.#trace(process, operation ?? { meta: { key: process.key, name: 'Agent' } }, {
      runtimeName: Trace.CommonRuntimeName.edgeIntrinsic,
      ...(routine ? { trigger: routine.triggers[0] } : {}),
      ...(chat ? { conversation: chat.feed } : {}),
    });
  }

  #process({
    ago,
    state = Process.State.RUNNING,
    took = 0,
    key,
    name,
    parent,
    environment,
    annotations,
  }: Timing & {
    key: string;
    name: string | null;
    parent?: Process.Process;
    environment: Process.Environment;
    annotations: Annotation.Dictionary;
  }): Process.Process {
    const startedAt = this.#now - ago;
    const exited = Process.isExited(state);
    const process = makeProcessSnapshot({
      pid: Process.ID.make(`${this.#space.id.slice(0, 8)}-${++this.#count}`),
      parentPid: parent?.pid ?? null,
      key,
      params: { name, annotations },
      environment,
      state,
      error: state === Process.State.FAILED ? { name: 'Error', message: 'Request failed: 429' } : null,
      startedAt,
      completedAt: exited ? Option.some(startedAt + took) : Option.none(),
      metrics: { wallTime: took, inputCount: 1, outputCount: exited ? 1 : 0 },
    });
    this.processes.push(process);
    return process;
  }

  #trace(
    process: Process.Process,
    { meta: { key, name, icon } }: { meta: OperationName },
    meta: Partial<Trace.Meta>,
  ): void {
    const push = (type: string, timestamp: number, data: unknown) =>
      this.messages.push(
        Obj.make(Trace.Message, {
          meta: { pid: process.pid, space: this.#space.id, processName: process.params.name ?? undefined, ...meta },
          isEphemeral: false,
          events: [{ type, timestamp, data }],
        }),
      );
    push(Trace.OperationStart.key, process.startedAt, { key: String(key), name, icon });
    if (Option.isSome(process.completedAt)) {
      const outcome = process.state === Process.State.FAILED ? 'failure' : 'success';
      push(Trace.OperationEnd.key, process.completedAt.value, {
        key: String(key),
        name,
        icon,
        outcome,
        ...(process.error ? { error: process.error.message } : {}),
      });
    }
  }
}

type OperationName = { key: unknown; name?: string; icon?: string };

type RemoteWork = { routine?: Routine.Routine; chat?: Agent.Session; operation?: Operationish };

const operationKey = ({ meta }: Operationish): string =>
  String(meta.key)
    .replace(/^dxn:/, '')
    .replace(/:\d+\.\d+\.\d+$/, '');

/** The annotations a spawned child takes from its parent. */
const inheritSession = ({ params }: Process.Process): Annotation.Dictionary =>
  Annotation.buildDictionary((dictionary) => {
    for (const annotation of [Process.SessionAnnotation, Process.AgentAnnotation]) {
      const value = Annotation.getDictionary(params.annotations, annotation);
      if (Option.isSome(value)) {
        Annotation.setDictionary(dictionary, annotation, value.value);
      }
    }
  });

//
// Objects.
//

const addAgent = (name: string) =>
  Database.add(Obj.make(Agent.Agent, { name, enabled: true, instructions: Ref.make(Instructions.make({ name })) }));

const addChat = Effect.fnUntraced(function* (name: string, agent?: Agent.Agent) {
  const feed = yield* Database.add(Feed.make());
  return yield* Database.add(
    Agent.makeSession({ name, feed: Ref.make(feed), ...(agent ? { [Obj.Parent]: agent } : {}) }),
  );
});

const bindContext = Effect.fnUntraced(function* (chat: Agent.Session, ...objects: Obj.Unknown[]) {
  const feed = yield* Database.load(chat.feed).pipe(Effect.orDie);
  const runtime = yield* Effect.context<Database.Service>();
  yield* Effect.promise(() =>
    new AiContext.Binder({ feed, runtime }).use((binder: AiContext.Binder) =>
      binder.bind({ objects: objects.map((object) => Ref.make(object)) }),
    ),
  );
});

const addMailbox = (name: string) => Database.add(Mailbox.make({ name }));

// Triggers stay disabled, since the story's own dispatcher would fire them.

/** A mailbox pipeline as its template scaffolds it: the routine and its script share one name. */
const addPipeline = Effect.fnUntraced(function* (label: string, mailbox: Mailbox.Mailbox) {
  const name = `${label} — ${mailbox.name}`;
  const script = Script.make({ name, source: 'export default defineFunction({});' });
  const feed = yield* Database.load(mailbox.feed).pipe(Effect.orDie);
  const routine = yield* Database.add(
    Wire.makePipelineRoutine({ name, script, feed, input: { mailbox: Ref.make(mailbox) } }),
  );
  return { routine, script: Operation.toDefinition(script) };
});

const addTimer = (name: string, cron: string, operation: Operationish, input: Record<string, unknown>) =>
  Database.add(
    Wire.makeRoutine({
      name,
      spec: { kind: 'runnable', runnable: Ref.fromURI(operation.meta.key) },
      trigger: Trigger.make({ enabled: false, spec: Trigger.specTimer(cron), input }),
    }),
  );

const addAnalyze = (mailbox: Mailbox.Mailbox) =>
  addTimer(`Analyze — ${mailbox.name}`, '0 6 * * *', InboxOperation.AnalyzeMailbox, { mailbox: Ref.make(mailbox) });

const addSync = Effect.fnUntraced(function* (account: string) {
  const connection = yield* Database.add(Connection.make({ name: `Gmail · ${account}`, connectorId: 'gmail' }));
  return yield* addTimer(`Sync — ${connection.name}`, '*/5 * * * *', GoogleOperation.GoogleMailSync, {
    connection: Ref.make(connection),
  });
});

//
// Scenarios.
//

/** Two agents, one with several sessions, and a chat that belongs to no agent. */
export const agentSessions: TraceScenario = Effect.fnUntraced(function* (trace) {
  const chiefOfStaff = yield* addAgent('Chief of Staff');
  const offsite = yield* addChat('Plan the Lisbon offsite', chiefOfStaff);
  const board = yield* addChat('Board update draft', chiefOfStaff);
  const researcher = yield* addAgent('Researcher');
  const competitors = yield* addChat('Local-first database landscape', researcher);
  const standalone = yield* addChat('Reply to the landlord');

  const offsiteProcess = trace.session(offsite, { ago: 95 * SECOND, state: Process.State.HYBERNATING });
  trace.call(offsiteProcess, InboxOperation.ReadEmail, { ago: 6 * SECOND });
  trace.call(offsiteProcess, MarkdownOperation.Create, { ago: 2 * SECOND });
  trace.session(board, { ago: 14 * MINUTE, state: Process.State.IDLE });
  const research = trace.session(competitors, { ago: 4 * MINUTE, state: Process.State.HYBERNATING });
  const subject = yield* addChat('Compare sync protocols', researcher);
  const delegated = trace.session(subject, { ago: 40 * SECOND, parent: research });
  trace.call(delegated, MarkdownOperation.Update, { ago: 3 * SECOND });
  const landlord = trace.session(standalone, { ago: 25 * SECOND, state: Process.State.HYBERNATING });
  trace.call(landlord, InboxOperation.DraftEmail, { ago: 4 * SECOND });
});

/** Two sessions holding one document, each its own way, and a session that holds nothing. */
export const sessionObjects: TraceScenario = Effect.fnUntraced(function* (trace) {
  const offsite = yield* Database.add(Project.make({ name: 'Lisbon offsite' }));
  const companion = yield* addChat('Plan the Lisbon offsite');
  Agent.linkCompanion({ session: companion, subject: offsite });
  yield* Agent.addTask(companion, 'Book the venue');
  const budget = yield* addChat('Budget review');
  yield* bindContext(budget, offsite, yield* addMailbox('Receipts'));
  yield* addChat('Reply to the landlord');

  trace.session(companion, { ago: 20 * SECOND });
  trace.session(budget, { ago: 4 * MINUTE, state: Process.State.IDLE });
});

/** Script pipelines and the nightly analysis of two mailboxes. */
export const mailboxRoutines: TraceScenario = Effect.fnUntraced(function* (trace) {
  const work = yield* addMailbox('Work');
  const personal = yield* addMailbox('Personal');
  const drafts = yield* addPipeline('Draft replies', work);
  const counts = yield* addPipeline('Sender counts', work);
  const summaries = yield* addPipeline('Summarize every message', personal);
  const analyze = yield* addAnalyze(work);

  trace.run(drafts.routine, drafts.script, { ago: 18 * SECOND });
  trace.run(counts.routine, counts.script, { ago: 3 * MINUTE, state: Process.State.SUCCEEDED, took: 2 * SECOND });
  trace.run(summaries.routine, summaries.script, { ago: 9 * SECOND });
  const analysis = trace.run(analyze, InboxOperation.AnalyzeMailbox, {
    ago: 70 * SECOND,
    state: Process.State.HYBERNATING,
  });
  trace.call(analysis, InboxOperation.ClassifyMailbox, { ago: 30 * SECOND });
  trace.call(analysis, InboxOperation.SummarizeMailbox, { ago: 12 * SECOND });
});

/** What a space in daily use looks like: agents, routines, a connector's sync and work started from the UI. */
export const busyWorkspace: TraceScenario = Effect.fnUntraced(function* (trace) {
  const agent = yield* addAgent('Chief of Staff');
  const offsite = yield* addChat('Plan the Lisbon offsite', agent);
  const mailbox = yield* addMailbox('Work');
  const drafts = yield* addPipeline('Draft replies', mailbox);
  const sync = yield* addSync('ada@acme.example');
  const project = yield* Database.add(Project.make({ name: 'Sender Ledger' }));
  const digest = Wire.makeRoutine({
    name: 'Weekly digest',
    instructions: Instructions.make({ name: 'Weekly digest', text: 'Summarize the ledger.' }),
    trigger: Trigger.make({ enabled: false, spec: Trigger.specTimer('0 9 * * 1') }),
  });
  Project.addRoutine(project, digest);
  yield* Database.flush();

  const session = trace.session(offsite, { ago: 95 * SECOND, state: Process.State.HYBERNATING });
  trace.call(session, InboxOperation.ReadEmail, { ago: 6 * SECOND });
  trace.run(drafts.routine, drafts.script, { ago: 18 * SECOND });
  trace.invoke(mailbox, InboxOperation.ExtractMailbox, { ago: 11 * SECOND });
  trace.run(sync, GoogleOperation.GoogleMailSync, { ago: 5 * SECOND });
  trace.run(digest, AgentOperation.RunInstructions, { ago: 50 * SECOND });
});

/** Finished work, a failure, a run of several invocations, and what EDGE ran, which only the trace reports. */
export const finishedAndRemote: TraceScenario = Effect.fnUntraced(function* (trace) {
  const agent = yield* addAgent('Researcher');
  const chat = yield* addChat('Local-first database landscape', agent);
  const mailbox = yield* addMailbox('Work');
  const drafts = yield* addPipeline('Draft replies', mailbox);
  const contacts = yield* addPipeline('Contacts from mail', mailbox);
  const analyze = yield* addAnalyze(mailbox);
  const sync = yield* addSync('ada@acme.example');

  trace.remote({ chat, ago: 40 * SECOND });
  trace.run(drafts.routine, drafts.script, { ago: 6 * MINUTE, state: Process.State.FAILED, took: 8 * SECOND });
  const first = trace.run(contacts.routine, contacts.script, {
    ago: 5 * MINUTE,
    state: Process.State.SUCCEEDED,
    took: 50 * SECOND,
    continues: true,
  });
  trace.run(contacts.routine, contacts.script, {
    ago: 4 * MINUTE,
    state: Process.State.SUCCEEDED,
    took: 45 * SECOND,
    continues: true,
    runOf: first,
  });
  trace.run(contacts.routine, contacts.script, { ago: 20 * SECOND, runOf: first });
  // Silent for longer than any run takes, so its runtime is taken to be gone.
  trace.remote({ routine: analyze, operation: InboxOperation.AnalyzeMailbox, ago: 8 * HOUR });
  trace.remote({
    routine: sync,
    operation: GoogleOperation.GoogleMailSync,
    ago: 2 * MINUTE,
    state: Process.State.SUCCEEDED,
    took: 9 * SECOND,
  });
});

/** Work no object accounts for, which stays at the top level: a routine deleted since, and an unscoped operation. */
export const ungrouped: TraceScenario = Effect.fnUntraced(function* (trace) {
  const mailbox = yield* addMailbox('Work');
  const drafts = yield* addPipeline('Draft replies', mailbox);
  trace.run(drafts.routine, drafts.script, { ago: 12 * SECOND });
  const analyze = yield* addAnalyze(mailbox);
  trace.run(analyze, InboxOperation.AnalyzeMailbox, { ago: 30 * SECOND });
  yield* Database.remove(analyze);
});

/** A space where nothing has run. */
export const nothingRunning: TraceScenario = () => Effect.void;
