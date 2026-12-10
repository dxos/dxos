//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as LanguageModel from 'effect/ai/LanguageModel';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Schema from 'effect/Schema';

import { AiService } from '@dxos/ai';
import { Database, Feed, Filter, Obj } from '@dxos/echo';
import { type IdentityIndex } from '@dxos/extractor';
import {
  type ContactRejection,
  buildContactGraph,
  contactRejection,
  deriveCorrespondents,
  ownerAddresses as deriveOwnerAddresses,
  getIdentityIndex,
  isAutomatedSender,
  normalizeEmail,
  senderSignals,
} from '@dxos/extractor-lib';
import { Stage } from '@dxos/pipeline';
import { Message, TaskSet } from '@dxos/types';
import { trim } from '@dxos/util';

import { MODEL_HAIKU } from '../model-policy.ts';

export * from './inbox/counts.ts';
export * from './inbox/drafts.ts';
export * from './inbox/organizations.ts';
import { transcript as messageTranscript } from './inbox/mail.ts';

export { type SenderOrganization, correspondence, organizationOf, transcript } from './inbox/mail.ts';

//
// Stages a pipeline script runs over the new messages of a mailbox, read past the routine's Cursor. Each skips the work an
// earlier run already did before it calls the model, and calls the model at most once per new message.
//

/** The source a task's foreign key names, so a rerun finds the tasks an email already produced. */
export const TASK_SOURCE = 'org.dxos.inbox.message';

/** Why senders were turned down, by reason; a contacts stage fills it as it goes. */
export type Rejections = { [reason in ContactRejection]?: number };

/** A message's conversation: its own thread, or the message alone. */
export const threadKey = (message: Message.Message): string => message.threadId ?? message.id;

/**
 * The addresses the mailbox's owner corresponds with: everyone they wrote to or who replied to them. It spans the
 * whole feed, so it is read in full; no model is called.
 */
export const correspondents = (
  feed: Feed.Feed,
  owner: readonly string[] = [],
): Effect.Effect<ReadonlySet<string>, never, Database.Service> =>
  Feed.query(feed, Filter.type(Message.Message)).run.pipe(
    Effect.map((messages) => new Set(deriveCorrespondents(messages, owner).map(({ email }) => email))),
  );

/**
 * Each message's whole conversation, oldest message first, so a stage that sees only the new messages can still read
 * the earlier ones. It spans the whole feed, so it is read in full; no model is called.
 */
export const threads = (
  feed: Feed.Feed,
): Effect.Effect<(message: Message.Message) => readonly Message.Message[], never, Database.Service> =>
  Feed.query(feed, Filter.type(Message.Message)).run.pipe(
    Effect.map((messages) => {
      const byKey = new Map<string, Message.Message[]>();
      for (const message of messages) {
        byKey.set(threadKey(message), [...(byKey.get(threadKey(message)) ?? []), message]);
      }
      for (const thread of byKey.values()) {
        thread.sort((left, right) => Date.parse(left.created) - Date.parse(right.created));
      }
      return (message: Message.Message) => byKey.get(threadKey(message)) ?? [message];
    }),
  );

/**
 * The owner's own addresses: the mailbox's name when it is an address, otherwise the address most of its mail is sent
 * to. It spans the whole feed, so it is read in full; no model is called.
 */
export const ownerAddresses = (
  feed: Feed.Feed,
  me: readonly string[] = [],
): Effect.Effect<ReadonlySet<string>, never, Database.Service> =>
  Feed.query(feed, Filter.type(Message.Message)).run.pipe(
    Effect.map((messages) => new Set(deriveOwnerAddresses(messages, me))),
  );

/** The ids of the messages a summary in `annotations` (a mailbox's summaries feed) is filed under. */
export const summarizedMessages = (
  annotations: Feed.Feed | undefined,
): Effect.Effect<ReadonlySet<string>, never, Database.Service> =>
  annotations === undefined
    ? Effect.succeed(new Set())
    : Feed.query(annotations, Filter.type(Message.Message)).run.pipe(
        Effect.map(
          (items) => new Set(items.flatMap((item) => (item.parentMessage !== undefined ? [item.parentMessage] : []))),
        ),
      );

/**
 * Saves each new message's sender as a contact (a Person, and an Organization for a company the space lacks) when
 * `@dxos/extractor-lib`'s rules admit them, and counts each reason a sender is turned down in `rejected`.
 * A sender who is already a contact is not saved again.
 */
export const contacts = ({
  correspondents,
  rejected = {},
}: {
  readonly correspondents: ReadonlySet<string>;
  readonly rejected?: Rejections;
}): Stage.Stage<Message.Message, Message.Message, never, Database.Service> => {
  let index: IdentityIndex | undefined;
  return Stage.map('save-contacts', (message: Message.Message) =>
    Effect.gen(function* () {
      const { db } = yield* Database.Service;
      index ??= yield* getIdentityIndex(db, { refresh: true });
      const sender = message.sender;
      const signals = { ...senderSignals(message), outbound: correspondents.has(normalizeEmail(sender?.email) ?? '') };
      const reason = contactRejection(sender?.email, signals, index);
      if (reason !== undefined || sender === undefined) {
        if (reason !== undefined) {
          rejected[reason] = (rejected[reason] ?? 0) + 1;
        }
        return message;
      }
      const { contact, organization } = yield* buildContactGraph(sender, db, { signals, index });
      for (const object of [organization, contact]) {
        if (object !== undefined) {
          db.add(object);
          yield* Stage.created();
        }
      }
      return message;
    }),
  );
};

const TASK_PROMPT = trim`
  List the tasks this email asks of its reader. A task is directly actionable, clearly assigned, strongly implied by
  the email, and specific enough to act on. Return none when the email asks for nothing.
`;

const ExtractedTasks = Schema.Struct({
  tasks: Schema.Array(Schema.Struct({ title: Schema.String, description: Schema.optional(Schema.String) })),
});

/** The ids of the messages that already have a task in `taskSet`, read from the keys {@link tasks} writes. */
const filedMessages = (taskSet: TaskSet.TaskSet): Effect.Effect<Set<string>, never, Database.Service> =>
  TaskSet.loadTasks(taskSet).pipe(
    Effect.map(
      (tasks) =>
        new Set(
          tasks.flatMap((task) =>
            Obj.getMeta(task)
              .keys.filter((key) => key.source === TASK_SOURCE)
              .map((key) => key.id),
          ),
        ),
    ),
  );

/**
 * Files the tasks each new message asks of the user into `taskSet`, keyed by the message, with one model call per
 * message. A message that already has a task is skipped before the model is called.
 */
export const tasks = ({
  taskSet,
  model = MODEL_HAIKU,
}: {
  readonly taskSet: TaskSet.TaskSet;
  readonly model?: string;
}): Stage.Stage<Message.Message, Message.Message, never, Database.Service | AiService.AiService> => {
  let filed: Set<string> | undefined;
  return Stage.map('file-tasks', (message: Message.Message) =>
    Effect.gen(function* () {
      filed ??= yield* filedMessages(taskSet);
      if (filed.has(message.id)) {
        return message;
      }
      const prompt = [
        TASK_PROMPT,
        '',
        `SUBJECT: ${message.properties?.subject ?? ''}`,
        `FROM: ${message.sender?.email ?? ''}`,
        '',
        Message.extractText(message).slice(0, 4000),
      ].join('\n');
      const extracted = yield* LanguageModel.generateObject({ prompt, schema: ExtractedTasks }).pipe(
        Effect.provide(AiService.languageModel(model).pipe(Layer.orDie)),
        Effect.map(({ value }) => value.tasks),
        // One email the model cannot read must not end the run; the next run asks again.
        Effect.catch(() => Effect.succeed([])),
      );
      const { db } = yield* Database.Service;
      for (const { title, description } of extracted) {
        TaskSet.addTask(db, taskSet, title, {
          description,
          [Obj.Meta]: { keys: [{ source: TASK_SOURCE, id: message.id }] },
        });
        yield* Stage.created();
      }
      filed.add(message.id);
      return message;
    }),
  );
};

/** What a conversation's summary says: the text the mailbox's own summarizer gives the model. */
export const SUMMARY_PROMPT = trim`
  Summarize this email conversation in one or two plain sentences for someone triaging their inbox:
  where the exchange stands now, and any action or deadline it leaves open. Cover the whole thread
  rather than only its latest message, and prefer the most recent state when messages disagree. No
  preamble, no greeting, no heading, no bullet points — just the summary.
`;

/**
 * Summarizes the conversation each new message ends, with one model call per conversation, and hands the text to
 * `save` (which answers whether it stored it). Skips, before calling the model, a message that is not the newest in
 * its thread, one in `summarized`, and a conversation that only machines wrote.
 */
export const summaries = <E, R>({
  prompt = SUMMARY_PROMPT,
  threadOf,
  summarized = new Set(),
  save,
  model = MODEL_HAIKU,
}: {
  /** What the model is asked, {@link SUMMARY_PROMPT} by default; the subject, message count and transcript follow it. */
  readonly prompt?: string;
  /** From {@link threads}. */
  readonly threadOf: (message: Message.Message) => readonly Message.Message[];
  /** The messages that already have a summary. */
  readonly summarized?: ReadonlySet<string>;
  readonly save: (message: Message.Message, text: string) => Effect.Effect<boolean, E, R>;
  readonly model?: string;
}): Stage.Stage<Message.Message, Message.Message, E, R | AiService.AiService> =>
  Stage.map('summarize', (message: Message.Message) =>
    Effect.gen(function* () {
      const thread = threadOf(message);
      const automated = thread.every((item) => isAutomatedSender(item.sender?.email, senderSignals(item)));
      if (thread.at(-1)?.id !== message.id || summarized.has(message.id) || automated) {
        return message;
      }
      const subject = thread.map((item) => item.properties?.subject).find(Boolean) ?? '(none)';
      const transcript = thread
        .map((item) =>
          [
            `FROM: ${item.sender?.name ?? ''} <${item.sender?.email ?? ''}>`,
            `DATE: ${item.created}`,
            '',
            Message.extractText(item).slice(0, 2000),
          ].join('\n'),
        )
        .join('\n\n---\n\n');
      const text = yield* LanguageModel.generateText({
        prompt: `${prompt}\n\nSUBJECT: ${subject}\nMESSAGES: ${thread.length}\n\n${transcript}`,
      }).pipe(
        Effect.provide(AiService.languageModel(model).pipe(Layer.orDie)),
        Effect.map(({ text }) => text.trim()),
        Effect.catch(() => Effect.succeed('')),
      );
      if (text.length > 0 && (yield* save(message, text))) {
        yield* Stage.created();
      }
      return message;
    }),
  );

/** What one message's summary says; the stage adds the message's sender, date, subject and text. */
export const MESSAGE_SUMMARY_PROMPT = trim`
  Summarize this email in one or two plain sentences for someone triaging their inbox: what it says or asks, and any
  action or deadline it sets. No preamble, no greeting, no heading, no bullet points — just the summary.
`;

/**
 * Summarizes every new message on its own, whoever sent it, with one model call per message, and hands the text to
 * `save` (which answers whether it stored it, e.g. with the inbox's Add summary operation). Skips, before calling the
 * model, only a message in `summarized`, so each message is summarized once across runs; the stage adds each message
 * it saves a summary for.
 */
export const messageSummaries = <E, R>({
  summarized = new Set(),
  save,
  prompt = MESSAGE_SUMMARY_PROMPT,
  model = MODEL_HAIKU,
}: {
  /** From {@link summarizedMessages}. */
  readonly summarized?: Set<string>;
  readonly save: (message: Message.Message, text: string) => Effect.Effect<boolean, E, R>;
  readonly prompt?: string;
  readonly model?: string;
}): Stage.Stage<Message.Message, Message.Message, E, R | AiService.AiService> =>
  Stage.map('summarize-message', (message: Message.Message) =>
    Effect.gen(function* () {
      if (summarized.has(message.id)) {
        return message;
      }
      const text = yield* LanguageModel.generateText({ prompt: `${prompt}\n\n${messageTranscript([message])}` }).pipe(
        Effect.provide(AiService.languageModel(model).pipe(Layer.orDie)),
        Effect.map(({ text }) => text.trim()),
        // One message the model cannot read must not end the run; a run that reads it again tries again.
        Effect.catch(() => Effect.succeed('')),
      );
      if (text.length > 0 && (yield* save(message, text))) {
        summarized.add(message.id);
        yield* Stage.created();
      }
      return message;
    }),
  );
