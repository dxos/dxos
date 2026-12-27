//
// Copyright 2026 DXOS.org
//

import * as AiError from 'effect/ai/AiError';
import * as Effect from 'effect/Effect';
import * as Result from 'effect/Result';

import { type AiService } from '@dxos/ai';
import { type Database } from '@dxos/echo';
import { Fact, MemoryQuery, MemoryService, Sparql, Vocabularies } from '@dxos/echo-memory';
import { log } from '@dxos/log';
import {
  type DocumentFacts,
  type ExtractDocument,
  type ExtractOptions,
  SemanticIndexError,
  extractDocFacts,
  extractTranscriptFacts,
} from '@dxos/pipeline-rdf';
import { type Person } from '@dxos/types';

import { makeEntityFinder, withNamesakes } from './entities.ts';
import { type Speaker } from './speaker.ts';

/** One thing that is read for facts, such as a message or a paragraph, as it stands now. */
export type Item = {
  readonly source: Fact.SourceUri;
  /** The object, or the part of it, whose facts a companion asks the memory for. */
  readonly conversation: string;
  readonly text: string;
  readonly hash: string;
  /** ISO time it was said; the time it is read when that is not known. */
  readonly date?: string;
};

export type AnalyzeProgress = {
  readonly read: number;
  readonly facts: number;
  readonly total: number;
  /** ISO times the first and last message read so far were sent. */
  readonly firstAt?: string;
  readonly lastAt?: string;
};

export type ReadOptions<I extends Item> = {
  readonly people: readonly Person.Person[];
  readonly speakerOf: (item: I) => Effect.Effect<Speaker, never, Database.Service>;
  /** Guidance for the model beyond the default rules. */
  readonly rules: readonly string[];
  /** What the model is shown before a batch, in place of the {@link CONTEXT_ITEMS} items before it. */
  readonly contextOf?: (batch: readonly I[]) => string | undefined;
  /** Items per model request (default {@link DEFAULT_BATCH_SIZE}). */
  readonly batchSize?: number;
  readonly extract?: Omit<ExtractOptions, 'rules' | 'ontology' | 'entities'>;
  /** Called with how many items there are to read, then as each batch is stored. */
  readonly onProgress?: (progress: AnalyzeProgress) => void;
};

export const DEFAULT_BATCH_SIZE = 25;

/** Earlier items the model is shown, so a reply is read with what it answers. */
const CONTEXT_ITEMS = 8;

/** Failures after which a message is skipped until it is edited, so one bad message cannot stop a conversation. */
export const MAX_FAILURES = 3;

/** Items in a row that fail on their own before the model, rather than an item, is taken to be at fault. */
const MAX_CONSECUTIVE_FAILURES = 3;

/** Sources named in one SPARQL query. */
export const SOURCE_BATCH = 200;

const FAILED = /^failed:(\d+):(.*)$/;
const failedCursor = (failures: number, hash: string): string => `failed:${failures}:${hash}`;

/** How often reading this text has failed. */
const failuresOf = (cursor: string | undefined, hash: string): number => {
  const match = cursor === undefined ? null : FAILED.exec(cursor);
  return match && match[2] === hash ? Number(match[1]) : 0;
};

export const isRead = (cursor: string | undefined, hash: string): boolean =>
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

export const memoryFailed = (cause: unknown) => new SemanticIndexError({ message: 'Failed to use the memory', cause });

/** Which of `sources` the memory holds facts from. */
export const sourcesWithFacts = Effect.fnUntraced(function* (
  memory: MemoryService.Service,
  sources: readonly string[],
) {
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

/**
 * Consecutive unread items of one conversation, split into batches. An item already read ends a run, and so does an
 * assistant's message, which the model is shown only as what came before a batch.
 */
const unreadRuns = <I extends Item>(
  items: readonly I[],
  unread: ReadonlyMap<I, string | undefined>,
  batchSize: number,
): I[][] => {
  const runs: I[][] = [];
  const open = new Map<string, I[]>();
  for (const item of items) {
    if (!unread.has(item)) {
      open.delete(item.conversation);
      continue;
    }
    let run = open.get(item.conversation);
    if (!run || run.length >= batchSize) {
      run = [];
      runs.push(run);
      open.set(item.conversation, run);
    }
    run.push(item);
  }
  return runs;
};

/**
 * Reads the `unread` among `items`, each given with the memory's cursor for it, and stores their facts in place of what
 * they said before. An item that fails is held back alone and counted; a failure of the service fails the read.
 */
export const read = Effect.fn('Conversation.read')(function* <I extends Item>(
  items: readonly I[],
  unread: ReadonlyMap<I, string | undefined>,
  options: ReadOptions<I>,
): Effect.fn.Return<
  { readonly read: number; readonly facts: number; readonly settled: ReadonlySet<I> },
  SemanticIndexError,
  Database.Service | MemoryService.MemoryService | AiService.AiService
> {
  const { people, speakerOf, rules, contextOf, batchSize = DEFAULT_BATCH_SIZE, onProgress } = options;
  const memory = yield* MemoryService.MemoryService;
  /** Read, or given up on: what the memory holds under its own source is all it will. */
  const settled = new Set<I>();
  let read = 0;
  let facts = 0;
  let sent: string[] = [];
  const reportProgress = () =>
    onProgress?.({ read, facts, total: unread.size, firstAt: sent.at(0), lastAt: sent.at(-1) });
  reportProgress();
  if (unread.size === 0) {
    return { read, facts, settled };
  }

  const findEntities = yield* makeEntityFinder(people);
  const byConversation = Map.groupBy(items, ({ conversation }) => conversation);

  const store = Effect.fnUntraced(function* (batch: readonly I[], results: readonly DocumentFacts[]) {
    const found = results.flatMap(({ facts }) => facts);
    yield* memory
      .put(found, {
        // Also when nothing was known of an item: another run may have read it since this one looked.
        replaces: batch.map(({ source }) => source),
        read: batch.map(({ source, hash }) => ({ source, through: hash })),
      })
      .pipe(Effect.mapError(memoryFailed));
    batch.forEach((item) => settled.add(item));
    read += batch.length;
    facts += found.filter((fact) => !Fact.isMention(fact)).length;
    sent = [...sent, ...batch.flatMap(({ date }) => (date ? [date] : []))].sort();
    reportProgress();
  });

  /** Counts an item the model could not read; at the last failure what it said before is forgotten too. */
  const recordFailure = Effect.fnUntraced(function* (item: I, error: unknown) {
    const failures = failuresOf(unread.get(item), item.hash) + 1;
    log.warn('item could not be read', { source: item.source, failures, error });
    yield* memory
      .put([], {
        ...(failures >= MAX_FAILURES ? { replaces: [item.source] } : {}),
        read: { source: item.source, through: failedCursor(failures, item.hash) },
      })
      .pipe(Effect.mapError(memoryFailed));
    if (failures >= MAX_FAILURES) {
      settled.add(item);
    }
  });

  const toLine = ({ author, text }: Pick<ExtractDocument, 'author' | 'text'>) =>
    author === undefined ? text : `${author}: ${text}`;

  const extract = Effect.fnUntraced(function* (batch: readonly I[]) {
    const siblings = byConversation.get(batch[0].conversation) ?? [];
    const start = siblings.indexOf(batch[0]);
    const earlier = contextOf
      ? []
      : yield* Effect.forEach(siblings.slice(Math.max(0, start - CONTEXT_ITEMS), start), (item) =>
          speakerOf(item).pipe(Effect.map((speaker) => ({ ...speaker, text: item.text }))),
        );
    const context = contextOf ? contextOf(batch) : earlier.map(toLine).join('\n');
    const docs = yield* Effect.forEach(batch, (item) =>
      speakerOf(item).pipe(
        Effect.map((speaker): ExtractDocument => ({
          ...speaker,
          text: item.text,
          source: item.source,
          conversation: item.conversation,
          date: item.date,
          ...(context ? { context } : {}),
        })),
      ),
    );
    // Relations the memory has learned are shown to the model, so the same relation is not given a second name.
    const learned = yield* memory.query(MemoryQuery.predicates()).pipe(Effect.mapError(memoryFailed));
    const extractOptions: ExtractOptions = {
      ...options.extract,
      failUnparsed: true,
      rules,
      ontology: Vocabularies.DEFAULT.include(learned),
      // The authors too, as "I" and "we" are stored under who said it.
      entities: withNamesakes(findEntities([context, ...docs.map(toLine)].join('\n')), [...earlier, ...docs]),
    };
    return docs.length === 1
      ? [{ doc: docs[0], facts: yield* extractDocFacts(docs[0], extractOptions) }]
      : yield* extractTranscriptFacts(docs, extractOptions);
  });

  /** Counted over the whole read, as an item that is already read parts the ones around it into batches of one. */
  let failed = 0;
  const unclear: { readonly item: I; readonly error: SemanticIndexError }[] = [];

  /** Reads a batch, and when it fails each item on its own, so only the one at fault is held back. */
  const readBatch = Effect.fnUntraced(function* (batch: readonly I[]) {
    const attempts = [batch, ...(batch.length > 1 ? batch.map((item) => [item]) : [])];
    for (const [index, attempt] of attempts.entries()) {
      const result = yield* Effect.result(extract(attempt));
      if (Result.isSuccess(result)) {
        yield* store(attempt, result.success);
        failed = 0;
        if (index === 0) {
          return;
        }
      } else if (isServiceFailure(result.failure)) {
        return yield* Effect.fail(result.failure);
      } else if (attempt.length === 1) {
        if (isUnclearFailure(result.failure)) {
          unclear.push({ item: attempt[0], error: result.failure });
        } else {
          yield* recordFailure(attempt[0], result.failure);
          if (++failed >= MAX_CONSECUTIVE_FAILURES) {
            return yield* Effect.fail(result.failure);
          }
        }
      }
    }
  });

  for (const batch of unreadRuns(items, unread, batchSize)) {
    yield* readBatch(batch);
  }

  if (unclear.length > 0 && read === 0) {
    return yield* Effect.fail(unclear[0].error);
  }
  yield* Effect.forEach(unclear, ({ item, error }) => recordFailure(item, error), { discard: true });
  return { read, facts, settled };
});
