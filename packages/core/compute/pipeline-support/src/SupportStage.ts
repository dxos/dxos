//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import type * as Duration from 'effect/Duration';
import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';

import { Database, Obj } from '@dxos/echo';
import { type Fact, MemoryService } from '@dxos/echo-memory';
import { Stage } from '@dxos/pipeline';
import { Message, Task, TaskSet } from '@dxos/types';

import * as Draft from './Draft.ts';
import * as Entities from './Entities.ts';
import { StageError } from './errors.ts';
import * as Facts from './Facts.ts';
import * as Support from './Support.ts';

/** Foreign-key source naming the message a task was created from. */
export const MESSAGE_KEY_SOURCE = 'org.dxos.pipeline.support.message';

/** One message handed to the pipeline, from a mailbox or a Discord channel. */
export type Input = {
  readonly message: Message.Message;
  /** Stable key the message's fact ids derive from; the message's id when absent. */
  readonly key?: string;
  /** A recorded extraction of the message's facts; without one the sentence rule reads the text. */
  readonly recorded?: readonly Facts.RecordedFact[];
};

/** What happened to one question or request. */
export type Outcome = {
  readonly fact: Fact.Fact;
  readonly decision: Support.Decision;
  /** URI of the draft or task made for it. */
  readonly object?: string;
};

/** A message and everything the stages before have found. Every stage after `ingest` takes one and passes one on. */
export type Envelope = {
  readonly item: Support.Item;
  readonly recorded?: readonly Facts.RecordedFact[];
  /** Stages that failed for this message. */
  readonly failed: readonly Support.StageId[];
  readonly entities?: Entities.Result;
  readonly facts: readonly Fact.Fact[];
  /** Topics each question is about, by fact id. */
  readonly topics: ReadonlyMap<string, readonly string[]>;
  /** Evidence for each question, by fact id. */
  readonly evidence: ReadonlyMap<string, readonly Support.Evidence[]>;
  readonly outcomes: readonly Outcome[];
  /** URIs of the documents the update stage changed. */
  readonly updated: readonly string[];
};

/** A stage over envelopes. It never fails: a message it cannot process is marked and passed on. */
export type Step = Stage.Stage<Envelope, Envelope, never, Database.Service>;

/** What every stage accepts. */
export type CommonOptions = {
  /** Time the stage waits before it runs, so a viewer can see the working row. */
  readonly delay?: Duration.Input;
};

/** Stores facts in the space's memory. */
export type PutFacts = (facts: readonly Fact.Fact[]) => Effect.Effect<void, unknown, Database.Service>;

type StageResult = {
  readonly envelope: Envelope;
  readonly detail?: string;
  /** Why the stage failed although it has an envelope to pass on; the stage is then reported as failed. */
  readonly failure?: string;
};

const count = (value: number, noun: string): string => `${value} ${noun}${value === 1 ? '' : 's'}`;

const describe = (cause: unknown): string => (cause instanceof Error ? cause.message : String(cause));

const questionsOf = (envelope: Envelope): Fact.Fact[] =>
  envelope.facts.filter((fact) => Support.kindOf(fact) === 'question');

/** Says, through `Stage.report`, where a message stands in a stage. */
const reportStage = (envelope: Envelope, { id, status, detail }: Support.StageRun): Effect.Effect<void> =>
  Stage.report({
    stage: id,
    item: envelope.item.id,
    title: envelope.item.subject,
    status: status === 'not-started' ? 'working' : status,
    ...(detail !== undefined ? { detail } : {}),
  });

/** A stage that reports its progress and turns a failure into a failed row, so one bad message never stops the stream. */
const step = (
  id: Support.StageId,
  { delay }: CommonOptions,
  run: (envelope: Envelope) => Effect.Effect<StageResult, unknown, Database.Service>,
  { skip }: { skip?: (envelope: Envelope) => boolean } = {},
): Step =>
  Stage.map(id, (envelope: Envelope) =>
    Effect.gen(function* () {
      if (skip?.(envelope)) {
        return envelope;
      }
      yield* reportStage(envelope, { id, status: 'working' });
      if (delay !== undefined) {
        yield* Effect.sleep(delay);
      }
      return yield* run(envelope).pipe(
        Effect.flatMap((result) =>
          result.failure !== undefined
            ? reportStage(envelope, { id, status: 'failed', detail: result.failure }).pipe(
                Effect.as({ ...result.envelope, failed: [...result.envelope.failed, id] }),
              )
            : reportStage(envelope, { id, status: 'success', detail: result.detail }).pipe(Effect.as(result.envelope)),
        ),
        Effect.catch((cause) =>
          reportStage(envelope, { id, status: 'failed', detail: describe(cause) }).pipe(
            Effect.as({ ...envelope, failed: [...envelope.failed, id] }),
          ),
        ),
      );
    }),
  );

/** A message as the stages read it. A Discord post has no subject, so the start of its text stands in for one. */
export const toItem = ({ message, key }: Input): Support.Item => {
  const text = Message.extractText(message);
  return {
    key: key ?? message.id,
    id: message.id,
    source: Obj.getURI(message),
    text,
    subject: typeof message.properties?.subject === 'string' ? message.properties.subject : text.slice(0, 60),
    created: message.created,
    threadId: message.threadId,
    sender: { email: message.sender.email, name: message.sender.name },
  };
};

/**
 * Turns a message into the envelope the other stages pass along. Always the first stage. Takes a message as a feed
 * holds it, or one with the key and facts a caller already has for it.
 */
export const ingest = (): Stage.Stage<Input | Message.Message, Envelope> =>
  Stage.map('ingest', (value: Input | Message.Message) =>
    Effect.gen(function* () {
      const input: Input = Obj.instanceOf(Message.Message, value) ? { message: value } : value;
      const item = toItem(input);
      const envelope: Envelope = {
        item,
        recorded: input.recorded,
        failed: [],
        facts: [],
        topics: new Map(),
        evidence: new Map(),
        outcomes: [],
        updated: [],
      };
      yield* reportStage(envelope, {
        id: 'ingest',
        status: 'success',
        detail: count(item.text.split(/\s+/).length, 'word'),
      });
      return envelope;
    }),
  );

export type EntitiesOptions = CommonOptions & {
  /** Finds or creates the sender's objects; `Entities.extract` when absent. */
  readonly extract?: (payload: { sender: Support.Sender }) => Effect.Effect<Entities.Result, unknown, Database.Service>;
};

/** Entity extraction: matches the sender to a Person and an Organization in the space, creating what is missing. */
export const entities = ({ extract = Entities.extract, ...common }: EntitiesOptions = {}): Step =>
  step('entities', common, (envelope) =>
    Effect.gen(function* () {
      const found = yield* extract({ sender: envelope.item.sender });
      const detail = [
        found.created.length > 0 ? `${found.created.length} created` : undefined,
        found.matched.length > 0 ? `${found.matched.length} matched` : undefined,
      ]
        .filter((part) => part !== undefined)
        .join(', ');
      return { envelope: { ...envelope, entities: found }, detail };
    }),
  );

export type FactsOptions = CommonOptions & {
  /** Stores the facts; without it they go to the space's memory when the run has one, else are only passed on. */
  readonly put?: PutFacts;
};

const putMemory: PutFacts = (found) =>
  Effect.serviceOption(MemoryService.MemoryService).pipe(
    Effect.flatMap(Option.match({ onNone: () => Effect.void, onSome: (memory) => Effect.asVoid(memory.put(found)) })),
  );

/** RDF facts: reads the message as statements, questions and requests, and stores them. */
export const facts = ({ put = putMemory, ...common }: FactsOptions = {}): Step =>
  step('facts', common, (envelope) =>
    Effect.gen(function* () {
      const found = Facts.extractFacts(envelope.item, envelope.recorded);
      // A failed write still passes the facts on: triage must make a task for every request it was asked.
      const failure = yield* put(found).pipe(Effect.match({ onSuccess: () => undefined, onFailure: describe }));
      const kinds = found.map(Support.kindOf);
      const detail = Support.FactKind.literals
        .map((kind) => [kind, kinds.filter((value) => value === kind).length] as const)
        .filter(([, total]) => total > 0)
        .map(([kind, total]) => count(total, kind))
        .join(', ');
      return { envelope: { ...envelope, facts: found }, detail, failure };
    }),
  );

export type ResearchOptions = CommonOptions & {
  /** Finds what the space's documents say about a question. */
  readonly search: (payload: {
    question: string;
    /** The rest of the message, read for topics the question does not name itself. */
    context?: string;
  }) => Effect.Effect<
    { readonly topics: readonly string[]; readonly evidence: readonly Support.Evidence[] },
    unknown,
    Database.Service
  >;
  /** Stores a fact for each topic the message mentions. */
  readonly put?: PutFacts;
};

/** Research: gathers evidence for each question and records the topics the message is about. */
export const research = ({ search, put, ...common }: ResearchOptions): Step =>
  step('research', common, (envelope) =>
    Effect.gen(function* () {
      const questions = questionsOf(envelope);
      const evidence = new Map<string, readonly Support.Evidence[]>();
      const topics = new Map<string, readonly string[]>();
      for (const fact of questions) {
        const found = yield* search({ question: Facts.sentenceOf(fact), context: envelope.item.text });
        evidence.set(fact.id, found.evidence);
        topics.set(fact.id, found.topics);
      }
      const mentioned = [...new Set([...topics.values()].flat())];
      if (put && mentioned.length > 0) {
        yield* put(mentioned.map((topic) => Facts.mentionFact(envelope.item, topic)));
      }
      const passages = [...evidence.values()].reduce((total, found) => total + found.length, 0);
      const detail =
        questions.length === 0
          ? 'no questions'
          : `${count(passages, 'passage')}${mentioned.length > 0 ? ` (${mentioned.join(', ')})` : ''}`;
      return { envelope: { ...envelope, evidence, topics }, detail };
    }),
  );

export type RespondOptions = CommonOptions & {
  /** Decides whether a question can be answered from its evidence, and writes the draft when it can. */
  readonly respond: (payload: {
    message: Draft.Replied;
    question: string;
    evidence: readonly Support.Evidence[];
  }) => Effect.Effect<{ readonly decision: Support.Decision; readonly draft?: string }, unknown, Database.Service>;
};

/** Create draft: answers each question its evidence covers with a draft reply. `Draft.responder` is a ready one. */
export const respond = ({ respond, ...common }: RespondOptions): Step =>
  step(
    'respond',
    common,
    (envelope) =>
      Effect.gen(function* () {
        const outcomes: Outcome[] = [];
        for (const fact of questionsOf(envelope)) {
          const { decision, draft } = yield* respond({
            message: envelope.item,
            question: Facts.sentenceOf(fact),
            evidence: envelope.evidence.get(fact.id) ?? [],
          });
          outcomes.push({ fact, decision, object: draft });
        }
        const drafts = outcomes.filter((outcome) => outcome.decision.kind === 'draft').length;
        yield* Stage.created(drafts);
        return {
          envelope: { ...envelope, outcomes },
          detail: outcomes.length === 0 ? 'no questions' : count(drafts, 'draft'),
        };
      }),
    // Without research there is no evidence to answer from; the questions go to triage.
    { skip: (envelope) => envelope.failed.includes('research') },
  );

export type UpdateOptions = CommonOptions & {
  /**
   * Adds lines to the document about a topic, making the document when there is none. Returns the document's URI, or
   * nothing when the document already held every line.
   */
  readonly record: (payload: {
    topic: string;
    lines: readonly string[];
  }) => Effect.Effect<string | undefined, unknown, Database.Service>;
};

/** The line the update stage records for a question nobody could answer from the documents. */
export const openQuestion = (question: string, { sender, created }: Support.Item): string =>
  `- ${oneLine(question)} (${oneLine(sender.name ?? sender.email ?? 'unknown')}, ${created.slice(0, 10)})`;

// A line break in a question would start a new paragraph or heading outside the open-question list.
const oneLine = (text: string): string => text.replace(/\s+/g, ' ').trim();

/**
 * Document update: records each question the documents could not answer in the document about its topic, so the
 * gap is visible where the answer belongs. A question with no topic has no document to go in and is left to triage.
 */
export const update = ({ record, ...common }: UpdateOptions): Step =>
  step(
    'update',
    common,
    (envelope) =>
      Effect.gen(function* () {
        const answered = new Set(
          envelope.outcomes.filter((outcome) => outcome.decision.kind === 'draft').map((outcome) => outcome.fact.id),
        );
        const lines = new Map<string, string[]>();
        for (const fact of questionsOf(envelope).filter((fact) => !answered.has(fact.id))) {
          for (const topic of envelope.topics.get(fact.id) ?? []) {
            lines.set(topic, [...(lines.get(topic) ?? []), openQuestion(Facts.sentenceOf(fact), envelope.item)]);
          }
        }
        const updated = new Set<string>();
        for (const [topic, found] of lines) {
          const document = yield* record({ topic, lines: found });
          if (document !== undefined) {
            updated.add(document);
          }
        }
        return {
          envelope: { ...envelope, updated: [...updated] },
          detail: updated.size === 0 ? 'nothing new' : `${count(updated.size, 'document')} updated`,
        };
      }),
    // Without research the topics are unknown, so there is no document to file a question in.
    { skip: (envelope) => envelope.failed.includes('research') },
  );

const TASK_REASON: Record<Support.TaskReason, string> = {
  'request': 'A request needs a person to act.',
  'no-evidence': 'No canonical document covers the topic.',
  'low-confidence': 'No passage answers the question with enough confidence.',
  'research-failed': 'Research failed before an answer could be drafted.',
  'respond-failed': 'The reply could not be drafted.',
  'not-drafted': 'No stage drafted a reply.',
};

export type TriageOptions = CommonOptions & {
  /** The set tasks for people are filed in. */
  readonly taskSet: TaskSet.TaskSet;
};

/** Tasks: files a task for every request, and for every question that did not end in a draft. */
export const triage = ({ taskSet, ...common }: TriageOptions): Step =>
  step('triage', common, (envelope) =>
    Effect.gen(function* () {
      const { db } = yield* Database.Service;
      // A write that throws fails the stage and its row; left as a defect it would end the stream for every message.
      return yield* Effect.try({
        try: () => {
          const { sender } = envelope.item;
          const decided = new Map(envelope.outcomes.map((outcome) => [outcome.fact.id, outcome]));
          const outcomes = Facts.actionable(envelope.facts).map((fact): Outcome => {
            const known = decided.get(fact.id);
            if (known?.decision.kind === 'draft') {
              return known;
            }
            const decision: Support.TaskDecision =
              known?.decision.kind === 'task'
                ? known.decision
                : {
                    kind: 'task',
                    confidence: 0,
                    reason:
                      Support.kindOf(fact) === 'request'
                        ? 'request'
                        : envelope.failed.includes('research')
                          ? 'research-failed'
                          : envelope.failed.includes('respond')
                            ? 'respond-failed'
                            : 'not-drafted',
                  };
            const from = sender.email ? `${sender.name ?? sender.email} <${sender.email}>` : (sender.name ?? 'unknown');
            const task = Task.make({
              title: Facts.sentenceOf(fact),
              description: [TASK_REASON[decision.reason], `From ${from}: "${envelope.item.subject}"`].join('\n\n'),
              status: 'todo',
              priority: decision.reason === 'request' ? 'medium' : 'high',
            });
            Obj.update(task, (task) =>
              Obj.getMeta(task).keys.push({ source: MESSAGE_KEY_SOURCE, id: envelope.item.id }),
            );
            db.add(task);
            TaskSet.addTaskToSet(taskSet, task);
            return { fact, decision, object: Obj.getURI(task) };
          });
          const tasks = outcomes.filter((outcome) => outcome.decision.kind === 'task').length;
          return { outcomes, tasks };
        },
        catch: (cause) => new StageError({ message: 'The task could not be created.', cause }),
      }).pipe(
        Effect.tap(({ tasks }) => Stage.created(tasks)),
        Effect.map(({ outcomes, tasks }) => ({
          envelope: { ...envelope, outcomes },
          detail: tasks === 0 ? 'nothing for a person' : count(tasks, 'task'),
        })),
      );
    }),
  );

/** The stages to pick from, for a picker to list. `ingest` is not here: it always runs first. */
export const CATALOG: ReadonlyArray<{
  readonly id: Exclude<Support.StageId, 'ingest'>;
  readonly name: string;
  readonly description: string;
}> = [
  {
    id: 'entities',
    name: 'Entity extraction',
    description: 'Matches the sender to a Person and an Organization, creating what is missing.',
  },
  {
    id: 'facts',
    name: 'RDF facts',
    description: 'Reads the message as statements, questions and requests, and stores them as facts.',
  },
  {
    id: 'research',
    name: 'Research',
    description: "Finds what the space's documents say about each question.",
  },
  {
    id: 'respond',
    name: 'Create draft',
    description: 'Drafts a cited reply to each question the documents answer.',
  },
  {
    id: 'update',
    name: 'Document update',
    description: 'Records each question the documents could not answer in the document about its topic.',
  },
  {
    id: 'triage',
    name: 'Tasks',
    description: 'Files a task for every request and every question left without a draft.',
  },
];
