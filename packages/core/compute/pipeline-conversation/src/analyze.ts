//
// Copyright 2026 DXOS.org
//

import * as AiError from 'effect/ai/AiError';
import * as Effect from 'effect/Effect';
import * as Result from 'effect/Result';

import { type AiService } from '@dxos/ai';
import { Database, Feed, Filter, type Obj, Query } from '@dxos/echo';
import { Fact, Hash, MemoryQuery, MemoryService, Sparql, Vocabularies } from '@dxos/echo-memory';
import { log } from '@dxos/log';
import {
  type DocumentFacts,
  type ExtractDocument,
  type ExtractOptions,
  SemanticIndexError,
  extractDocFacts,
  extractTranscriptFacts,
} from '@dxos/pipeline-rdf';
import { Message, Thread } from '@dxos/types';

import * as Profile from './Profile.ts';
import { makeResolver } from './speaker.ts';

/** What is analyzed: the feed of messages an object (a channel, a comment thread, a mailbox) owns. */
export type Conversation = {
  readonly subject: Obj.Unknown;
  readonly feed: Feed.Feed;
};

export type AnalyzeOptions = {
  readonly profile: Profile.Profile;
  /** Messages to look at besides the latest ones, such as those that woke the run. */
  readonly items?: readonly Message.Message[];
  /** How many of the latest messages to look at (default {@link DEFAULT_LOOKBACK}). */
  readonly lookback?: number;
  /** ISO time; a message sent before it is never read, not even as context. */
  readonly since?: string;
  /** Messages per model request (default {@link DEFAULT_BATCH_SIZE}). */
  readonly batchSize?: number;
  readonly extract?: Omit<ExtractOptions, 'rules' | 'ontology'>;
  /** Called with how many messages there are to read, then after each batch. */
  readonly onProgress?: (progress: { readonly read: number; readonly facts: number; readonly total: number }) => void;
};

export type AnalyzeResult = {
  /** Messages read. */
  readonly read: number;
  /** Facts stored from them. */
  readonly facts: number;
  /** Messages whose facts were removed because the message is gone or says nothing now. */
  readonly forgotten: number;
};

/** Enough that a run catches up on what failed or was deleted while nothing was running. */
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

const isServiceFailure = (error: unknown): boolean => {
  for (let cause = error; cause instanceof Error; cause = cause.cause) {
    if (AiError.isAiError(cause)) {
      return SERVICE_FAILURES.has(cause.reason._tag);
    }
  }
  return false;
};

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

/** Consecutive unread messages of one conversation, split into batches; a message already read ends a run. */
const unreadRuns = (entries: readonly Entry[], unread: ReadonlySet<Entry>, batchSize: number): Entry[][] => {
  const runs: Entry[][] = [];
  const open = new Map<string, Entry[]>();
  for (const entry of entries) {
    if (!unread.has(entry)) {
      if (Profile.isSource(entry.message)) {
        open.delete(entry.conversation);
      }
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
  const query = (deleted: 'exclude' | 'only') =>
    Feed.query(feed, Query.select(Filter.type(Message.Message)).options({ deleted })).run.pipe(
      Effect.mapError((cause) => new SemanticIndexError({ message: 'Failed to read the conversation', cause })),
    );

  const inScope = (yield* query('exclude')).filter(({ created }) => since === undefined || created >= since);
  const wanted = new Set(options.items?.map(({ id }) => id));
  for (const { id } of Thread.sortMessages(inScope)
    // An edit takes a new position, so an old message edited just now is among the latest.
    .sort((left, right) => comparePositions(Feed.getPosition(left), Feed.getPosition(right)))
    .slice(-lookback)) {
    wanted.add(id);
  }

  const entries: Entry[] = [];
  const emptied: Fact.SourceUri[] = [];
  for (const message of Thread.sortMessages(inScope)) {
    const source = Fact.SourceUri.make(Profile.uriOf(subject, message.id));
    const text = profile.text(message);
    if (text !== undefined) {
      const conversation = profile.conversation(subject, message);
      entries.push({ message, source, conversation, text, hash: Hash.text(text) });
    } else if (wanted.has(message.id)) {
      emptied.push(source);
    }
  }

  const cursors = new Map<Entry, string | undefined>();
  yield* Effect.forEach(
    entries.filter(({ message }) => wanted.has(message.id) && Profile.isSource(message)),
    (entry) =>
      memory.query(MemoryQuery.cursor(entry.source)).pipe(
        Effect.mapError(memoryFailed),
        Effect.map((cursor) => cursors.set(entry, cursor)),
      ),
    { concurrency: 8, discard: true },
  );
  const unread = new Set([...cursors].flatMap(([entry, cursor]) => (isRead(cursor, entry.hash) ? [] : [entry])));

  let read = 0;
  let facts = 0;
  onProgress?.({ read, facts, total: unread.size });

  if (unread.size > 0) {
    const speakerOf = yield* makeResolver();
    const byConversation = Map.groupBy(entries, ({ conversation }) => conversation);

    const store = Effect.fnUntraced(function* (batch: readonly Entry[], results: readonly DocumentFacts[]) {
      const found = results.flatMap(({ facts }) => facts);
      yield* memory
        .put(found, {
          replaces: batch.filter((entry) => cursors.get(entry) !== undefined).map(({ source }) => source),
          read: batch.map(({ source, hash }) => ({ source, through: hash })),
        })
        .pipe(Effect.mapError(memoryFailed));
      read += batch.length;
      facts += found.length;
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
    });

    const extract = Effect.fnUntraced(function* (batch: readonly Entry[]) {
      const siblings = byConversation.get(batch[0].conversation) ?? [];
      const start = siblings.indexOf(batch[0]);
      const context = yield* Effect.forEach(siblings.slice(Math.max(0, start - CONTEXT_MESSAGES), start), (entry) =>
        speakerOf(entry.message).pipe(Effect.map(({ author }) => `${author}: ${entry.text}`)),
      );
      const docs = yield* Effect.forEach(batch, ({ message, source, conversation, text }) =>
        speakerOf(message).pipe(
          Effect.map((speaker): ExtractDocument => ({
            ...speaker,
            text,
            source,
            conversation,
            date: message.created,
            ...(context.length > 0 ? { context: context.join('\n') } : {}),
          })),
        ),
      );
      // Relations the memory has learned are shown to the model, so the same relation is not given a second name.
      const learned = yield* memory.query(MemoryQuery.predicates()).pipe(Effect.mapError(memoryFailed));
      const extractOptions: ExtractOptions = {
        ...options.extract,
        rules: profile.rules,
        ontology: Vocabularies.DEFAULT.include(learned),
      };
      return docs.length === 1
        ? [{ doc: docs[0], facts: yield* extractDocFacts(docs[0], extractOptions) }]
        : yield* extractTranscriptFacts(docs, extractOptions);
    });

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
          yield* recordFailure(attempt[0], result.failure);
        }
      }
    });

    for (const batch of unreadRuns(entries, unread, batchSize)) {
      yield* readBatch(batch);
      onProgress?.({ read, facts, total: unread.size });
    }
  }

  // One write for every removal, since each write that removes facts makes the memory re-derive its rules.
  const deleted = (yield* query('only')).map(({ id }) => Fact.SourceUri.make(Profile.uriOf(subject, id)));
  const gone = yield* sourcesWithFacts(memory, [...deleted, ...emptied]);
  const formerSource = profile.formerSource;
  const former = formerSource
    ? yield* sourcesWithFacts(
        memory,
        [...cursors.keys()].map(({ message }) => formerSource(message)),
      )
    : [];
  if (gone.length + former.length > 0) {
    yield* memory.put([], { replaces: [...gone, ...former] }).pipe(Effect.mapError(memoryFailed));
  }

  return { read, facts, forgotten: gone.length };
});

/** Orders feed positions; two items without one (written here and not yet acknowledged) keep their order. */
const comparePositions = (left: number, right: number): number => (left === right ? 0 : left < right ? -1 : 1);
