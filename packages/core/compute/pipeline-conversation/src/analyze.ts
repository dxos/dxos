//
// Copyright 2026 DXOS.org
//

import * as AiError from 'effect/ai/AiError';
import * as Effect from 'effect/Effect';
import * as Result from 'effect/Result';

import { type AiService } from '@dxos/ai';
import { Database, Feed, Filter, Obj, Query, Scope } from '@dxos/echo';
import { Fact, Hash, MemoryQuery, MemoryService, Sparql, Vocab, Vocabularies } from '@dxos/echo-memory';
import { log } from '@dxos/log';
import { messageSource } from '@dxos/pipeline-email';
import {
  type DocumentFacts,
  type ExtractDocument,
  type ExtractOptions,
  SemanticIndexError,
  extractDocFacts,
  extractTranscriptFacts,
} from '@dxos/pipeline-rdf';
import { Message, Person, Thread } from '@dxos/types';

import { makeEntityFinder, withNamesakes } from './entities.ts';
import * as Profile from './Profile.ts';
import { makeResolver } from './speaker.ts';

/** What is analyzed: the feed of messages an object (a channel, a comment thread, a mailbox) owns. */
export type Conversation = {
  readonly subject: Obj.Unknown;
  readonly feed: Feed.Feed;
};

export type AnalyzeProgress = {
  readonly read: number;
  readonly facts: number;
  readonly total: number;
  /** ISO times the first and last message read so far were sent. */
  readonly firstAt?: string;
  readonly lastAt?: string;
};

export type AnalyzeOptions = {
  readonly profile: Profile.Profile;
  /** Looks back from the newest message until this many in a row are already read (default {@link DEFAULT_LOOKBACK}). */
  readonly lookback?: number;
  /** ISO time; a message sent before it is never read, not even as context, but an edit still forgets its facts. */
  readonly since?: string;
  /** Messages per model request (default {@link DEFAULT_BATCH_SIZE}). */
  readonly batchSize?: number;
  readonly extract?: Omit<ExtractOptions, 'rules' | 'ontology' | 'entities'>;
  /** Called with how many messages there are to read, then as each batch is stored. */
  readonly onProgress?: (progress: AnalyzeProgress) => void;
};

export type AnalyzeResult = {
  /** Messages read. */
  readonly read: number;
  /** Facts stored from them. */
  readonly facts: number;
  /** Messages whose facts were removed because the message is gone or says nothing now. */
  readonly forgotten: number;
};

/** Enough to find a message that failed among later ones that were read. */
export const DEFAULT_LOOKBACK = 100;

export const DEFAULT_BATCH_SIZE = 25;

/** Earlier messages the model is shown, so a reply is read with what it answers. */
const CONTEXT_MESSAGES = 8;

/** Failures after which a message is skipped until it is edited, so one bad message cannot stop a conversation. */
export const MAX_FAILURES = 3;

/** Sources named in one SPARQL query. */
const SOURCE_BATCH = 200;

/** A message as it stands now. */
type Entry = {
  readonly message: Message.Message;
  readonly source: Fact.SourceUri;
  readonly conversation: string;
  readonly text: string;
  readonly hash: string;
};

const FAILED = /^failed:(\d+):(.*)$/;
const failedCursor = (failures: number, hash: string): string => `failed:${failures}:${hash}`;

/** How often reading this text has failed. */
const failuresOf = (cursor: string | undefined, hash: string): number => {
  const match = cursor === undefined ? null : FAILED.exec(cursor);
  return match && match[2] === hash ? Number(match[1]) : 0;
};

const isRead = (cursor: string | undefined, hash: string): boolean =>
  cursor === hash || failuresOf(cursor, hash) >= MAX_FAILURES;

/** Failures of the service rather than of the message: retrying later is right, and skipping the message is not. */
const SERVICE_FAILURES: ReadonlySet<string> = new Set([
  'RateLimitError',
  'QuotaExhaustedError',
  'AuthenticationError',
  'InternalProviderError',
  'NetworkError',
]);

/** Failures that may be of the message or of the settings, such as a wrong model; another message read tells which. */
const UNCLEAR_FAILURES: ReadonlySet<string> = new Set(['InvalidRequestError', 'UnknownError']);

const reasonOf = (error: unknown): string | undefined => {
  for (let cause = error; cause instanceof Error; cause = cause.cause) {
    if (AiError.isAiError(cause)) {
      return cause.reason._tag;
    }
  }
  return undefined;
};

const isServiceFailure = (error: unknown): boolean => SERVICE_FAILURES.has(reasonOf(error) ?? '');

const isUnclearFailure = (error: unknown): boolean => UNCLEAR_FAILURES.has(reasonOf(error) ?? '');

const memoryFailed = (cause: unknown) => new SemanticIndexError({ message: 'Failed to use the memory', cause });

/** Which of `sources` the memory holds facts from. */
const sourcesWithFacts = Effect.fnUntraced(function* (memory: MemoryService.Service, sources: readonly string[]) {
  const found: Fact.SourceUri[] = [];
  for (let start = 0; start < sources.length; start += SOURCE_BATCH) {
    const rows = yield* memory
      .query(
        MemoryQuery.sparql(
          `SELECT DISTINCT ?source WHERE { ${Sparql.sourceGraphs(sources.slice(start, start + SOURCE_BATCH))} }`,
        ),
      )
      .pipe(Effect.mapError(memoryFailed));
    found.push(...rows.map(({ source }) => Fact.SourceUri.make(source.value)));
  }
  return found;
});

/** Which of `messages` the memory holds facts from that another text gave. */
const outdatedSources = Effect.fnUntraced(function* (
  memory: MemoryService.Service,
  messages: ReadonlyMap<string, string | undefined>,
) {
  const sources = [...messages.keys()];
  const found = new Set<Fact.SourceUri>();
  for (let start = 0; start < sources.length; start += SOURCE_BATCH) {
    const rows = yield* memory
      .query(
        MemoryQuery.sparql(
          `SELECT DISTINCT ?source ?hash WHERE { ${Sparql.sourceGraphs(sources.slice(start, start + SOURCE_BATCH))} ?g <${Vocab.sx('sourceHash').value}> ?hash }`,
        ),
      )
      .pipe(Effect.mapError(memoryFailed));
    for (const { source, hash } of rows) {
      if (hash.value !== messages.get(source.value)) {
        found.add(Fact.SourceUri.make(source.value));
      }
    }
  }
  return [...found];
});

/**
 * Forgets the facts of every deleted message in the space, whichever conversation it was in, so that what reads the
 * memory next does not repeat what was taken back before a run of {@link analyze} has seen the deletion.
 */
export const forgetDeleted = Effect.fn('Conversation.forgetDeleted')(function* (): Effect.fn.Return<
  number,
  SemanticIndexError,
  Database.Service | MemoryService.MemoryService
> {
  const memory = yield* MemoryService.MemoryService;
  const { db } = yield* Database.Service;
  // Only the index knows every deletion without loading every message, and it lags behind one made just now.
  yield* Database.flush();
  const messages = Query.select(Filter.type(Message.Message)).from(db, { includeFeeds: true });
  const deleted = yield* Database.query(messages.options({ deleted: 'only' })).run.pipe(
    Effect.mapError((cause) => new SemanticIndexError({ message: 'Failed to read the deleted messages', cause })),
  );
  const gone = yield* sourcesWithFacts(
    memory,
    deleted.map((message) => Profile.uriOf(message)),
  );
  const former = yield* sourcesWithFacts(memory, deleted.map(messageSource));
  if (former.length > 0) {
    // Different messages can share a former key, so only another copy of the email, with the same text, keeps its facts.
    const remaining = yield* Database.query(messages).run.pipe(
      Effect.mapError((cause) => new SemanticIndexError({ message: 'Failed to read the messages', cause })),
    );
    const contentOf = (message: Message.Message) =>
      JSON.stringify([messageSource(message), Message.extractText(message)]);
    const copies = new Set(remaining.map(contentOf));
    const unsupported = new Set(deleted.filter((message) => !copies.has(contentOf(message))).map(messageSource));
    gone.push(...former.filter((source) => unsupported.has(source)));
  }
  if (gone.length > 0) {
    yield* memory.put([], { replaces: gone }).pipe(Effect.mapError(memoryFailed));
  }
  return gone.length;
});

/**
 * Consecutive unread messages of one conversation, split into batches. A message already read ends a run, and so does an
 * assistant's, which the model is shown only as what came before a batch.
 */
const unreadRuns = (entries: readonly Entry[], unread: ReadonlySet<Entry>, batchSize: number): Entry[][] => {
  const runs: Entry[][] = [];
  const open = new Map<string, Entry[]>();
  for (const entry of entries) {
    if (!unread.has(entry)) {
      open.delete(entry.conversation);
      continue;
    }
    let run = open.get(entry.conversation);
    if (!run || run.length >= batchSize) {
      run = [];
      runs.push(run);
      open.set(entry.conversation, run);
    }
    run.push(entry);
  }
  return runs;
};

/**
 * Brings the space's memory in line with a conversation: reads the messages that are new or were edited, replacing what
 * an edited one said before, and forgets the facts of messages that were deleted or emptied. The memory's own record of
 * each message's text decides what is read, so a run can be repeated or started from anywhere at no cost.
 */
export const analyze = Effect.fn('Conversation.analyze')(function* (
  { subject, feed }: Conversation,
  options: AnalyzeOptions,
): Effect.fn.Return<
  AnalyzeResult,
  SemanticIndexError,
  Database.Service | MemoryService.MemoryService | AiService.AiService
> {
  const { profile, lookback = DEFAULT_LOOKBACK, batchSize = DEFAULT_BATCH_SIZE, since, onProgress } = options;
  const memory = yield* MemoryService.MemoryService;
  // A walk reads the feed itself; the index, which a plain query reads, lags behind the message that woke a trigger.
  const stored = yield* Database.query(
    Query.select(Filter.type(Message.Message))
      .from(Scope.feed(Obj.getURI(feed), { walk: { branch: 'all' } }))
      .options({ deleted: 'include' }),
  ).run.pipe(Effect.mapError((cause) => new SemanticIndexError({ message: 'Failed to read the conversation', cause })));
  const messages = stored.filter((message) => !Obj.isDeleted(message));
  const inScope = messages.filter(({ created }) => since === undefined || created >= since);
  const entries: Entry[] = [];
  const emptied: Message.Message[] = [];
  for (const message of Thread.sortMessages(inScope)) {
    const source = Fact.SourceUri.make(Profile.uriOf(subject, message.id));
    const text = profile.text(message);
    if (text !== undefined) {
      const conversation = profile.conversation(subject, message);
      entries.push({ message, source, conversation, text, hash: Hash.text(text) });
    } else {
      emptied.push(message);
    }
  }

  // Messages read before reading was turned off and on again: an edit takes back what they said, unread by the model.
  const older = messages.filter(({ created }) => since !== undefined && created < since);
  const outdated = yield* outdatedSources(
    memory,
    new Map(
      older.map((message) => {
        const text = profile.text(message);
        return [Profile.uriOf(subject, message.id), text === undefined ? undefined : Hash.text(text)];
      }),
    ),
  );

  // Before the model is asked for anything, so an outage does not keep what was taken back.
  const { formerSource } = profile;
  const takenBack = [...stored.filter(Obj.isDeleted), ...emptied].flatMap((message) => [
    Profile.uriOf(subject, message.id),
    ...(formerSource ? [formerSource(message)] : []),
  ]);
  const gone = [...(yield* sourcesWithFacts(memory, takenBack)), ...outdated];
  if (gone.length > 0) {
    yield* memory.put([], { replaces: gone }).pipe(Effect.mapError(memoryFailed));
  }

  const cursors = new Map<Entry, string | undefined>();
  const unread = new Set<Entry>();
  /** Read, or given up on: what the memory holds under its own source is all it will. */
  const settled = new Set<Entry>();
  const newestFirst = entries
    .filter(({ message }) => Profile.isSource(message))
    .sort((left, right) => newestPositionFirst(left.message, right.message));
  for (let start = 0, before = -1; start < newestFirst.length && before !== unread.size; start += lookback) {
    before = unread.size;
    yield* Effect.forEach(
      newestFirst.slice(start, start + lookback),
      (entry) =>
        memory.query(MemoryQuery.cursor(entry.source)).pipe(
          Effect.mapError(memoryFailed),
          Effect.map((cursor) => {
            cursors.set(entry, cursor);
            (isRead(cursor, entry.hash) ? settled : unread).add(entry);
          }),
        ),
      { concurrency: 8, discard: true },
    );
  }

  let read = 0;
  let facts = 0;
  let sent: string[] = [];
  const reportProgress = () =>
    onProgress?.({ read, facts, total: unread.size, firstAt: sent.at(0), lastAt: sent.at(-1) });
  reportProgress();

  if (unread.size > 0) {
    const people = yield* Database.query(Filter.type(Person.Person)).run;
    const speakerOf = makeResolver(people);
    const findEntities = yield* makeEntityFinder(people);
    const byConversation = Map.groupBy(entries, ({ conversation }) => conversation);

    const store = Effect.fnUntraced(function* (batch: readonly Entry[], results: readonly DocumentFacts[]) {
      const found = results.flatMap(({ facts }) => facts);
      yield* memory
        .put(found, {
          // Also when nothing was known of a message: another run may have read it since this one looked.
          replaces: batch.map(({ source }) => source),
          read: batch.map(({ source, hash }) => ({ source, through: hash })),
        })
        .pipe(Effect.mapError(memoryFailed));
      batch.forEach((entry) => settled.add(entry));
      read += batch.length;
      facts += found.length;
      sent = [...sent, ...batch.map(({ message }) => message.created)].sort();
      reportProgress();
    });

    /** Counts a message the model could not read; at the last failure what it said before is forgotten too. */
    const recordFailure = Effect.fnUntraced(function* (entry: Entry, error: unknown) {
      const failures = failuresOf(cursors.get(entry), entry.hash) + 1;
      log.warn('message could not be read', { source: entry.source, failures, error });
      yield* memory
        .put([], {
          ...(failures >= MAX_FAILURES ? { replaces: [entry.source] } : {}),
          read: { source: entry.source, through: failedCursor(failures, entry.hash) },
        })
        .pipe(Effect.mapError(memoryFailed));
      if (failures >= MAX_FAILURES) {
        settled.add(entry);
      }
    });

    const toLine = ({ author, text }: Pick<ExtractDocument, 'author' | 'text'>) => `${author}: ${text}`;

    const extract = Effect.fnUntraced(function* (batch: readonly Entry[]) {
      const siblings = byConversation.get(batch[0].conversation) ?? [];
      const start = siblings.indexOf(batch[0]);
      const context = yield* Effect.forEach(siblings.slice(Math.max(0, start - CONTEXT_MESSAGES), start), (entry) =>
        speakerOf(entry.message).pipe(Effect.map((speaker) => ({ ...speaker, text: entry.text }))),
      );
      const docs = yield* Effect.forEach(batch, ({ message, source, conversation, text }) =>
        speakerOf(message).pipe(
          Effect.map((speaker): ExtractDocument => ({
            ...speaker,
            text,
            source,
            conversation,
            date: message.created,
            ...(context.length > 0 ? { context: context.map(toLine).join('\n') } : {}),
          })),
        ),
      );
      // Relations the memory has learned are shown to the model, so the same relation is not given a second name.
      const learned = yield* memory.query(MemoryQuery.predicates()).pipe(Effect.mapError(memoryFailed));
      const extractOptions: ExtractOptions = {
        ...options.extract,
        rules: profile.rules,
        ontology: Vocabularies.DEFAULT.include(learned),
        // The authors too, as "I" and "we" are stored under who said it.
        entities: withNamesakes(findEntities([...context, ...docs].map(toLine).join('\n')), [...context, ...docs]),
      };
      return docs.length === 1
        ? [{ doc: docs[0], facts: yield* extractDocFacts(docs[0], extractOptions) }]
        : yield* extractTranscriptFacts(docs, extractOptions);
    });

    const unclear: { readonly entry: Entry; readonly error: SemanticIndexError }[] = [];

    /** Reads a batch, and when it fails each message on its own, so only the message at fault is held back. */
    const readBatch = Effect.fnUntraced(function* (batch: readonly Entry[]) {
      const attempts = [batch, ...(batch.length > 1 ? batch.map((entry) => [entry]) : [])];
      for (const [index, attempt] of attempts.entries()) {
        const result = yield* Effect.result(extract(attempt));
        if (Result.isSuccess(result)) {
          yield* store(attempt, result.success);
          if (index === 0) {
            return;
          }
        } else if (isServiceFailure(result.failure)) {
          return yield* Effect.fail(result.failure);
        } else if (attempt.length === 1) {
          if (isUnclearFailure(result.failure)) {
            unclear.push({ entry: attempt[0], error: result.failure });
          } else {
            yield* recordFailure(attempt[0], result.failure);
          }
        }
      }
    });

    for (const batch of unreadRuns(entries, unread, batchSize)) {
      yield* readBatch(batch);
    }

    if (unclear.length > 0 && read === 0) {
      return yield* Effect.fail(unclear[0].error);
    }
    yield* Effect.forEach(unclear, ({ entry, error }) => recordFailure(entry, error), { discard: true });
  }

  if (formerSource) {
    const former = yield* sourcesWithFacts(
      memory,
      [...settled].map(({ message }) => formerSource(message)),
    );
    if (former.length > 0) {
      yield* memory.put([], { replaces: former }).pipe(Effect.mapError(memoryFailed));
    }
  }

  return { read, facts, forgotten: gone.length };
});

/**
 * Orders messages by feed position, where an edit takes a new one, so an old message edited just now is among the
 * newest; two without one (written here and not yet acknowledged) keep their order.
 */
const newestPositionFirst = (left: Message.Message, right: Message.Message): number => {
  const [leftPosition, rightPosition] = [Feed.getPosition(left), Feed.getPosition(right)];
  return leftPosition === rightPosition ? 0 : leftPosition < rightPosition ? 1 : -1;
};
