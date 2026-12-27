//
// Copyright 2026 DXOS.org
//

import type * as Cause from 'effect/Cause';
import * as Effect from 'effect/Effect';
import * as Fiber from 'effect/Fiber';
import * as Function from 'effect/Function';
import * as Queue from 'effect/Queue';
import * as Stream from 'effect/Stream';

import { type Client } from '@dxos/client';
import { type Space } from '@dxos/client/echo';
import { Database, Feed, Filter, Obj, Query, Scope } from '@dxos/echo';
import { type Fact, MemoryQuery } from '@dxos/echo-memory';
import { log } from '@dxos/log';
import { Pipeline, Stage } from '@dxos/pipeline';
import { Documents, Draft, Facts, Support, SupportStage } from '@dxos/pipeline-support';
import * as Markdown from '@dxos/plugin-document/Markdown';
import * as Mailbox from '@dxos/plugin-inbox/Mailbox';
import { type Actor, DraftMessage, Message, Task, TaskSet } from '@dxos/types';

import { type ClientFixture, KNOWLEDGE_DATE, recordingOf } from '../fixtures/index.ts';
import { DeskError } from './errors.ts';
import { type Finding, type Library, needsOf, search } from './evidence.ts';
import { generalPassages, statementPassages } from './facts.ts';
import {
  ASSESSMENT_KEY,
  type Citation,
  DRAFT_STATE,
  type Reason,
  REASON_KEY,
  REASON_LABELS,
  REQUEST_KEY,
  SEND_PROPOSED,
  citationLabel,
  citationsOf,
  keyOf,
  messageOf,
} from './model.ts';
import {
  PROPOSAL_LEADS,
  STEP_TITLES,
  type StepKey,
  namesClient,
  needsUnder,
  operatorReplyBody,
  planOf,
  policyOf,
  replyBody,
} from './policy.ts';
import { MINUTES, plusMinutes } from './timeline.ts';
import { until } from './wait.ts';

/** How often an assessment is tried: what it needs may reach the agent late. */
const ASSESSMENT_ATTEMPTS = 3;

export type ClientAgentOptions = {
  /** The agent's own client: every read and write goes through its identity and memberships. */
  readonly client: Client;
  readonly fixture: ClientFixture;
  /** The client's space, as the agent's own client opened it. */
  readonly space: Space;
  /** Knowledge, as the agent's own client opened it. */
  readonly knowledge: Space;
  /** The space the agent shares with the Rules analyst, as the agent's own client opened it. */
  readonly requests: Space;
  /** Whom the agent asks about rules it cannot read itself. */
  readonly analyst: Actor.Actor;
  /** Milliseconds to wait before each step, so that a viewer can follow. */
  readonly pace: number;
};

type Step = { readonly key: StepKey; readonly task: Task.Task };

/** One question or request, its task and the steps it needs. */
type Job = {
  readonly sentence: string;
  readonly policy?: Reason;
  readonly task: Task.Task;
  readonly steps: readonly Step[];
};

type Planned = { readonly envelope: SupportStage.Envelope; readonly jobs: readonly Job[] };

/**
 * The agent of one client. It wakes on a message in its space's mailbox, on an answer from the operator and on an
 * assessment filed for it, and works through them one at a time.
 */
export class ClientAgent {
  readonly #options: ClientAgentOptions;
  readonly #actor: Actor.Actor;
  /** Messages and assessments already taken up. */
  readonly #seen = new Set<string>();
  /** Failed attempts at an assessment, by the task's id. */
  readonly #failures = new Map<string, number>();
  readonly #subscriptions: (() => void)[] = [];
  /** Tasks whose changes wake the agent, by id. */
  readonly #watched = new Map<string, () => void>();
  #fiber?: Fiber.Fiber<void, unknown>;
  #handled = 0;

  constructor(options: ClientAgentOptions) {
    this.#options = options;
    this.#actor = {
      role: 'assistant',
      name: options.fixture.agent,
      identityDid: options.client.halo.identity.get()?.did,
    };
  }

  get client(): Client {
    return this.#options.client;
  }

  get space(): Space {
    return this.#options.space;
  }

  /** How many messages the agent has finished with. */
  get handled(): number {
    return this.#handled;
  }

  /** Waits for the seeded objects to reach the agent's client, then starts it. */
  start(): Effect.Effect<void, DeskError> {
    return Effect.gen({ self: this }, function* () {
      const { db } = this.#options.space;
      const mailbox = yield* until('The mailbox did not arrive', this.#first(Filter.type(Mailbox.Mailbox)));
      const taskSet = yield* until('The task set did not arrive', this.#first(Filter.type(TaskSet.TaskSet)));
      const feed = yield* until(
        'The mailbox feed did not arrive',
        Effect.promise(() => mailbox.feed.tryLoad()),
      );
      yield* until(
        'The documents did not arrive',
        this.#documents().pipe(
          Effect.map((passages) => {
            const titles = new Set(passages.map(({ title }) => title));
            return titles.size === this.#options.fixture.documents.length ? passages : undefined;
          }),
        ),
      );

      const wakeups = yield* Queue.sliding<void>(1);
      const wake = () => {
        Queue.offerUnsafe(wakeups, undefined);
      };
      const messages = db.query(inFeed(feed));
      const tasks = db.query(Filter.type(Task.Task));
      this.#subscriptions.push(messages.subscribe(wake), tasks.subscribe(wake));
      wake();

      const work = Effect.gen({ self: this }, function* () {
        yield* Queue.take(wakeups);
        const arrived = yield* Effect.promise(() => messages.run());
        for (const message of [...arrived].sort((first, second) => first.created.localeCompare(second.created))) {
          if (!this.#seen.has(message.id)) {
            this.#seen.add(message.id);
            yield* this.#handleMessage(message, mailbox, taskSet);
            this.#handled++;
          }
        }
        for (const task of yield* Effect.promise(() => tasks.run())) {
          if (task.status === 'blocked') {
            this.#watch(task, wake);
            yield* this.#resume(task, mailbox);
          } else if (task.status === 'todo' && keyOf(task, ASSESSMENT_KEY) && !this.#seen.has(task.id)) {
            this.#seen.add(task.id);
            yield* this.#assess(task).pipe(Effect.catchCause((cause) => this.#retryAssessment(task, cause, wake)));
          }
        }
      });
      this.#fiber = Effect.runFork(
        // One failed round must not stop the agent; what it was on is already marked as seen.
        Effect.forever(
          work.pipe(Effect.catchCause((cause) => Effect.sync(() => log.warn('agent round failed', { cause })))),
        ),
      );
    });
  }

  stop(): Effect.Effect<void> {
    return Effect.gen({ self: this }, function* () {
      for (const unsubscribe of [...this.#subscriptions.splice(0), ...this.#watched.values()]) {
        unsubscribe();
      }
      this.#watched.clear();
      if (this.#fiber) {
        yield* Fiber.interrupt(this.#fiber);
        this.#fiber = undefined;
      }
    });
  }

  //
  // Messages.
  //

  #handleMessage(message: Message.Message, mailbox: Mailbox.Mailbox, taskSet: TaskSet.TaskSet): Effect.Effect<void> {
    const { client, space, pace } = this.#options;
    const recorded = recordingOf(message.sender.email, Message.extractText(message));
    return Function.pipe(
      Stream.make<[SupportStage.Input]>({ message, key: recorded?.key, recorded: recorded?.facts }),
      SupportStage.ingest(),
      SupportStage.facts({ delay: pace, put: (facts) => client.memory(space.id).put(facts) }),
      Stage.map('plan', (envelope: SupportStage.Envelope) => this.#plan(envelope, taskSet)),
      Stage.map('answer', (planned: Planned) => this.#answer(planned, mailbox)),
      Pipeline.run(),
      Effect.provide(Database.layer(space.db)),
      // Whatever went wrong, the message must reach a person.
      Effect.catchCause((cause) =>
        Effect.sync(() => {
          log.warn('message failed', { cause });
          const sentence = `Handle "${message.properties?.subject ?? 'a message'}" by hand`;
          const task = this.#file(taskSet, sentence, message.id, message.created);
          this.#block(
            task,
            'failed',
            'The agent stopped on this message.',
            plusMinutes(message.created, MINUTES.started),
          );
        }),
      ),
    );
  }

  /** A task for each question and request, with a subtask for each step it needs. */
  #plan(envelope: SupportStage.Envelope, taskSet: TaskSet.TaskSet): Effect.Effect<Planned> {
    return Effect.gen({ self: this }, function* () {
      yield* this.#pause();
      const { item } = envelope;
      // Without its facts stored, an answer would rest on a record nobody can check.
      const policy = envelope.failed.includes('facts') ? 'failed' : policyOf(item.text);
      const jobs = Facts.actionable(envelope.facts).map((fact): Job => {
        const sentence = Facts.sentenceOf(fact);
        const task = this.#file(taskSet, sentence, item.id, item.created);
        const steps = planOf(needsUnder(policy, needsOf(sentence)), policy).map((key) => ({
          key,
          task: this.#addStep(task, STEP_TITLES[key]),
        }));
        return { sentence, policy, task, steps };
      });
      yield* Stage.created(jobs.length);
      return { envelope, jobs };
    });
  }

  /** Searches for each job's evidence, then drafts the reply or hands the task to the operator. */
  #answer({ envelope, jobs }: Planned, mailbox: Mailbox.Mailbox): Effect.Effect<Planned, DeskError> {
    return Effect.gen({ self: this }, function* () {
      const { item } = envelope;
      const { db } = this.#options.space;
      let clock = plusMinutes(item.created, MINUTES.started);
      for (const { sentence, policy, task, steps } of jobs) {
        const at = (date: string, description?: string) => ({ actor: this.#actor, date, description });
        Task.setStatus(task, 'started', at(clock));
        const needs = needsUnder(policy, needsOf(sentence));
        // An incident is judged on the whole message: the question alone seldom names it.
        const found: Finding =
          needs.length === 0
            ? { citations: [], confidence: 0 }
            : search(policy === 'incident' ? item.text : sentence, yield* this.#library(item.source), needs);
        for (const { key, task: step } of steps) {
          if (key !== 'client' && key !== 'general') {
            continue;
          }
          Task.setStatus(step, 'started', at(clock));
          yield* this.#pause();
          clock = plusMinutes(clock, MINUTES.step);
          Task.setStatus(step, 'done', at(clock));
          this.#note(step, describeFound(found.citations.filter(({ scope }) => scope === key)), clock);
        }

        const general = policy === undefined && found.reason ? this.#generalQuestion(item) : undefined;
        const position = Math.max(steps.length - 1, 0);
        let answered: readonly Citation[] = [];
        if (general) {
          const step = this.#addStep(task, STEP_TITLES.analyst, position, this.#options.analyst);
          answered = yield* this.#delegate(step, general, clock);
          clock = plusMinutes(clock, MINUTES.step);
          Task.setStatus(step, 'done', at(clock));
          this.#note(step, answered.length > 0 ? describeFound(answered) : 'The analyst could not settle this.', clock);
        }
        // What the analyst cites answers the question; the agent's own weak matches would only blur it.
        const citations = answered.length > 0 ? answered : found.citations;
        const reason = answered.length > 0 ? undefined : (policy ?? found.reason);
        const reply = steps.find(({ key }) => key === 'reply');
        if (reason === undefined) {
          reply && Task.setStatus(reply.task, 'started', at(clock));
          yield* this.#pause();
          clock = plusMinutes(clock, MINUTES.step);
          const body = replyBody(item.sender.name, citations);
          Task.addArtifact(task, this.#draft(item, mailbox, sentence, body, 'final', citations, clock));
          reply && Task.setStatus(reply.task, 'done', at(clock));
          Task.setStatus(task, 'done', at(clock));
        } else {
          yield* this.#pause();
          const operator =
            steps.find(({ key }) => key === 'operator')?.task ??
            this.#addStep(task, STEP_TITLES.operator, general ? position + 1 : position);
          Task.setStatus(operator, 'started', at(clock));
          const body = replyBody(item.sender.name, found.citations, PROPOSAL_LEADS[reason]);
          Task.addArtifact(task, this.#draft(item, mailbox, sentence, body, 'proposed', found.citations, clock));
          this.#block(task, reason, explain(reason, found), clock);
        }
      }
      yield* Effect.promise(() => db.flush());
      return { envelope, jobs };
    });
  }

  //
  // Delegation.
  //

  /** The question to put to the analyst: what the message asks of the rules, with nothing of the client in it. */
  #generalQuestion(item: Draft.Replied & { readonly text: string }): string | undefined {
    const general = recordingOf(item.sender.email, item.text)?.general;
    if (general && namesClient(general, this.#options.fixture)) {
      log.warn('a request that names the client was not sent');
      return undefined;
    }
    return general;
  }

  /**
   * Files a request in the space shared with the analyst and waits for what it cites; nothing when it finds no answer.
   * The link between step and request stays on the step, in the client's space, where the analyst cannot follow it.
   */
  #delegate(step: Task.Task, question: string, date: string): Effect.Effect<readonly Citation[]> {
    return Effect.gen({ self: this }, function* () {
      const { requests, analyst } = this.#options;
      Task.setStatus(step, 'started', { actor: this.#actor, date });
      const request = requests.db.add(
        Task.make({
          title: question,
          status: 'todo',
          delegate: { ...analyst },
          history: [{ event: 'created', date }],
        }),
      );
      Obj.update(step, (step) => {
        Obj.getMeta(step).keys.push({ source: REQUEST_KEY, id: request.id });
      });
      yield* Effect.promise(() => requests.db.flush());
      const [answer] = yield* until(
        'The analyst did not answer',
        Effect.promise(async () => {
          if (request.status !== 'done') {
            return undefined;
          }
          const answers = await draftsOf(request);
          // The request can arrive before the answer it names.
          return answers.length === (request.artifacts ?? []).length ? answers : undefined;
        }),
      );
      return answer ? citationsOf(answer) : [];
    }).pipe(
      // Without the analyst the question goes to the operator, as it would have before.
      Effect.catch((cause) =>
        Effect.sync(() => {
          log.warn('delegation failed', { cause });
          return [];
        }),
      ),
    );
  }

  /** Goes on with a task whose questions the operator has answered. */
  #resume(task: Task.Task, mailbox: Mailbox.Mailbox): Effect.Effect<void> {
    return Effect.gen({ self: this }, function* () {
      const threads = Task.getQuestions(task.history);
      const answer = threads.at(-1)?.answer;
      if (!answer || threads.some((thread) => !thread.answer)) {
        return;
      }
      const { db } = this.#options.space;
      const drafts = yield* Effect.promise(() => draftsOf(task));
      const proposed = drafts.find((draft) => draft.properties?.[DRAFT_STATE] === 'proposed');
      const messageId = messageOf(task);
      const feed = yield* Effect.promise(() => mailbox.feed.load());
      const message = (yield* Effect.promise(() => db.query(inFeed(feed)).run())).find(({ id }) => id === messageId);
      const at = (date: string) => ({ actor: this.#actor, date });
      const steps = (yield* Effect.promise(() => subtasksOf(task))).filter((step) => step.status !== 'done');
      // Leaves `blocked` first, so a wake-up during the pause does not resume the task twice.
      Task.setStatus(task, 'started', at(answer.date));
      for (const step of steps.slice(0, -1)) {
        Task.setStatus(step, 'done', at(answer.date));
      }
      steps.slice(-1).forEach((step) => Task.setStatus(step, 'started', at(answer.date)));
      yield* this.#pause();
      const done = plusMinutes(answer.date, MINUTES.step);
      if (message) {
        const accepted = answer.answer === SEND_PROPOSED && proposed !== undefined;
        const body = accepted
          ? Message.extractText(proposed)
          : operatorReplyBody(message.sender.name, answer.answer ?? '');
        const citations = accepted ? citationsOf(proposed) : [];
        const item = SupportStage.toItem({ message });
        Task.addArtifact(task, this.#draft(item, mailbox, task.title, body, 'final', citations, done));
      }
      steps.slice(-1).forEach((step) => Task.setStatus(step, 'done', at(done)));
      Task.setStatus(task, 'done', at(done));
      yield* Effect.promise(() => db.flush());
    });
  }

  //
  // Assessments.
  //

  /** Assesses the client against each requirement the task names, from the client's own records only. */
  #assess(task: Task.Task): Effect.Effect<void, DeskError> {
    return Effect.gen({ self: this }, function* () {
      const ids = new Set(
        Obj.getMeta(task)
          .keys.filter(({ source }) => source === ASSESSMENT_KEY)
          .map(({ id }) => id),
      );
      // The task and the facts it names travel separately, so the task can arrive first.
      const requirements = yield* until(
        'The requirements did not arrive',
        this.#facts(this.#options.knowledge).pipe(
          Effect.map((facts) => {
            const named = facts.filter(({ id }) => ids.has(id));
            return named.length === ids.size ? named : undefined;
          }),
        ),
      );
      const library = yield* this.#library();
      const steps = [...requirements]
        .sort((first, second) => first.id.localeCompare(second.id))
        .map((fact) => ({ fact, step: this.#addStep(task, titleOf(fact)) }));
      let clock = Task.statusChangedAt(task) ?? requirements[0].recordedAt;
      Task.setStatus(task, 'started', { actor: this.#actor, date: clock });
      for (const { fact, step } of steps) {
        Task.setStatus(step, 'started', { actor: this.#actor, date: clock });
        yield* this.#pause();
        clock = plusMinutes(clock, MINUTES.step);
        const { citations } = search(fact.assertion.quote ?? '', library, ['client']);
        Task.setStatus(step, 'done', { actor: this.#actor, date: clock });
        this.#note(step, describeFound(citations), clock);
      }
      Task.setStatus(task, 'done', { actor: this.#actor, date: clock });
      yield* Effect.promise(() => this.#options.space.db.flush());
    });
  }

  /** Takes a failed assessment up again, and after the last attempt marks its task as failed, where people see it. */
  #retryAssessment(task: Task.Task, cause: Cause.Cause<unknown>, wake: () => void): Effect.Effect<void> {
    return Effect.sync(() => {
      log.warn('assessment failed', { cause });
      const failures = (this.#failures.get(task.id) ?? 0) + 1;
      this.#failures.set(task.id, failures);
      // Once started it has steps, which another attempt would add again.
      if (failures < ASSESSMENT_ATTEMPTS && task.status === 'todo') {
        this.#seen.delete(task.id);
        wake();
        return;
      }
      const date = Task.statusChangedAt(task) ?? KNOWLEDGE_DATE;
      Task.setStatus(task, 'failed', { actor: this.#actor, date });
      this.#note(task, 'The agent could not make this assessment.', date);
    });
  }

  //
  // Reads, all through the agent's own client.
  //

  #first<T extends Mailbox.Mailbox | TaskSet.TaskSet>(filter: Filter.Filter<T>): Effect.Effect<T | undefined> {
    return Effect.promise(async () => (await this.#options.space.db.query(filter).run()).at(0));
  }

  #facts({ id }: Space): Effect.Effect<readonly Fact.Fact[], DeskError> {
    return this.#options.client
      .memory(id)
      .query(MemoryQuery.facts())
      .pipe(Effect.mapError((cause) => new DeskError({ message: 'The facts could not be read', cause })));
  }

  #documents(): Effect.Effect<Support.Passage[]> {
    return Effect.promise(async () => {
      const documents = await this.#options.space.db.query(Filter.type(Markdown.Document)).run();
      const passages = await Promise.all(
        [...documents]
          .sort((first, second) => (first.name ?? '').localeCompare(second.name ?? ''))
          .map(async (document) => {
            const text = await document.content.tryLoad();
            return text === undefined
              ? []
              : Documents.passagesOf({
                  document: Obj.getURI(document),
                  title: document.name ?? '',
                  content: text.content,
                });
          }),
      );
      return passages.flat();
    });
  }

  /** What the agent can answer from. A message's own statements are left out: they are not evidence for its answer. */
  #library(source?: string): Effect.Effect<Library, DeskError> {
    return Effect.gen({ self: this }, function* () {
      const documents = yield* this.#documents();
      const facts = yield* this.#facts(this.#options.space);
      const statements = facts.filter(
        (fact) => Support.kindOf(fact) === 'statement' && fact.attribution.source !== source,
      );
      return {
        client: [...documents, ...statementPassages(statements)],
        general: generalPassages(yield* this.#facts(this.#options.knowledge)),
      };
    });
  }

  //
  // Writes, all to the client's own space but for a request to the analyst.
  //

  #file(taskSet: TaskSet.TaskSet, title: string, message: string, date: string): Task.Task {
    const task = this.#options.space.db.add(
      Task.make({
        [Obj.Meta]: { keys: [{ source: SupportStage.MESSAGE_KEY_SOURCE, id: message }] },
        title,
        status: 'todo',
        delegate: { ...this.#actor },
        history: [{ event: 'created', date: plusMinutes(date, MINUTES.planned), actor: { ...this.#actor } }],
      }),
    );
    TaskSet.addTaskToSet(taskSet, task);
    return task;
  }

  #addStep(parent: Task.Task, title: string, index = Number.POSITIVE_INFINITY, delegate = this.#actor): Task.Task {
    const step = this.#options.space.db.add(Task.make({ title, status: 'todo', delegate: { ...delegate } }));
    TaskSet.insertTaskAt(parent, step, index);
    return step;
  }

  #note(task: Task.Task, description: string, date: string): void {
    Task.update(task, { description }, { actor: this.#actor, date, description });
  }

  /** Hands a task to the operator, saying why. */
  #block(task: Task.Task, reason: Reason, context: string, date: string): void {
    Obj.update(task, (task) => {
      Obj.getMeta(task).keys.push({ source: REASON_KEY, id: reason });
    });
    Task.ask(task, {
      text: 'What should the reply say?',
      context: `${REASON_LABELS[reason]}. ${context}`,
      options: [{ title: SEND_PROPOSED }],
      actor: this.#actor,
      date,
    });
    Task.setStatus(task, 'blocked', { actor: this.#actor, date });
  }

  #draft(
    item: Draft.Replied,
    mailbox: Mailbox.Mailbox,
    question: string,
    text: string,
    state: 'proposed' | 'final',
    citations: readonly Citation[],
    created: string,
  ): Message.Message {
    return this.#options.space.db.add(
      DraftMessage.make({
        created,
        sender: { role: 'assistant', name: this.#options.fixture.agent },
        parentMessage: item.id,
        threadId: item.threadId ?? item.id,
        blocks: [{ _tag: 'text', text }],
        properties: {
          mailbox: Obj.getURI(mailbox),
          ...(item.sender.email ? { to: item.sender.email } : {}),
          subject: Draft.replySubject(item.subject),
          question,
          [DRAFT_STATE]: state,
          citations: citations.map((citation) => ({ ...citation })),
        },
      }),
    );
  }

  #watch(task: Task.Task, wake: () => void): void {
    if (!this.#watched.has(task.id)) {
      this.#watched.set(task.id, Obj.subscribe(task, wake));
    }
  }

  #pause(): Effect.Effect<void> {
    return this.#options.pace > 0 ? Effect.sleep(this.#options.pace) : Effect.void;
  }
}

const inFeed = (feed: Feed.Feed) => Query.select(Filter.type(Message.Message)).from(Scope.feed(Obj.getURI(feed)));

const draftsOf = async (task: Task.Task): Promise<Message.Message[]> => {
  const artifacts = await Promise.all((task.artifacts ?? []).map((ref) => ref.tryLoad()));
  return artifacts.filter((artifact) => Obj.instanceOf(Message.Message, artifact));
};

const subtasksOf = async (task: Task.Task): Promise<Task.Task[]> => {
  const steps = await Promise.all((task.subtasks ?? []).map((ref) => ref.tryLoad()));
  return steps.filter((step) => step !== undefined);
};

const titleOf = (fact: Fact.Fact): string => {
  const { object } = fact.assertion;
  const label = object.kind === 'entity' ? (object.label ?? object.entity) : object.literal;
  return `${label.charAt(0).toUpperCase()}${label.slice(1)}`;
};

const describeFound = (citations: readonly Citation[]): string =>
  citations.length === 0 ? 'Nothing found.' : `Found: ${citations.map(citationLabel).join('; ')}.`;

const explain = (reason: Reason, { confidence, citations }: Finding): string => {
  switch (reason) {
    case 'money-or-contract':
      return 'Only a person may agree to money or contract terms.';
    case 'incident':
      return 'A person must decide what to say about an incident or a missed deadline.';
    case 'no-evidence':
      return "Neither the client's records nor the general rules cover this.";
    case 'low-confidence':
      return `The closest ${citations.length === 1 ? 'passage covers' : 'passages cover'} ${Math.round(confidence * 100)}% of the question.`;
    default:
      return 'The agent could not finish.';
  }
};
