//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import { type AiService } from '@dxos/ai';
import { Database, Filter, type Obj } from '@dxos/echo';
import { Fact, Hash, MemoryQuery, MemoryService } from '@dxos/echo-memory';
import { SemanticIndexError } from '@dxos/pipeline-rdf';
import { Person } from '@dxos/types';

import { type AnalyzeResult } from './analyze.ts';
import * as Profile from './Profile.ts';
import {
  type AnalyzeProgress,
  type Item,
  type ReadOptions,
  isRead,
  memoryFailed,
  read,
  sourcesWithFacts,
} from './read.ts';
import { type TextBlock } from './text-blocks.ts';

export type AnalyzeTextOptions = Pick<ReadOptions<Item>, 'batchSize' | 'extract'> & {
  readonly onProgress?: (progress: AnalyzeProgress & Pick<AnalyzeResult, 'forgotten'>) => void;
  readonly title?: string;
  /** Everything the text says now. */
  readonly blocks: readonly TextBlock[];
  /** Keys of the only blocks to read; every unread one without it. */
  readonly edited?: readonly string[];
  /**
   * Keys of blocks that this device saw removed. A block that is merely missing keeps its facts: facts and text sync
   * apart, so another device may have read a paragraph that has not arrived here.
   */
  readonly removed?: readonly string[];
  /** Forgets everything read from the text first, so that all of it is read again. */
  readonly again?: boolean;
};

const RULES = [
  'The input is part of a document whose author is not known. Omit a proposition about "I", "me", "we" or "us".',
];

/** Blocks shown before a batch, so that "it" has what it refers to. */
const CONTEXT_BLOCKS = 3;

/** Characters of a block that show which one its path belongs to. */
const EXCERPT = 60;

/** The source that a block's facts are filed under. */
export const blockSource = (subject: Obj.Unknown, key: string): Fact.SourceUri =>
  Fact.SourceUri.make(`${Profile.uriOf(subject)}#${Hash.text(key)}`);

/**
 * Brings the space's memory in line with a text such as a document: reads the blocks that are new, and forgets those
 * that were removed. The memory's own record of each block decides what is read, as it does for a conversation.
 */
export const analyzeText = Effect.fn('Conversation.analyzeText')(function* (
  subject: Obj.Unknown,
  { title, blocks, edited, removed = [], again = false, onProgress, ...options }: AnalyzeTextOptions,
): Effect.fn.Return<
  AnalyzeResult,
  SemanticIndexError,
  Database.Service | MemoryService.MemoryService | AiService.AiService
> {
  const memory = yield* MemoryService.MemoryService;
  const conversation = Profile.uriOf(subject);
  const items = blocks.map((block) => ({
    block,
    source: blockSource(subject, block.key),
    conversation,
    text: block.text,
    hash: Hash.text(block.text),
  }));

  // Before the model is asked for anything, so an outage does not keep what was taken back.
  const present = new Set<string>(items.map(({ source }) => source));
  const stored = yield* memory
    .query(MemoryQuery.facts({ conversation: Fact.SourceUri.make(conversation) }))
    .pipe(Effect.mapError(memoryFailed));
  const gone = again
    ? [...new Set([...stored.map(({ attribution }) => attribution.source), ...items.map(({ source }) => source)])]
    : yield* sourcesWithFacts(
        memory,
        removed.map((key) => blockSource(subject, key)).filter((source) => !present.has(source)),
      );
  if (gone.length > 0) {
    yield* memory.put([], { replaces: gone }).pipe(Effect.mapError(memoryFailed));
  }
  if (!again) {
    const forgotten = new Set<string>(gone);
    yield* keepNewestReading(stored.filter(({ attribution }) => !forgotten.has(attribution.source)));
  }

  const wanted = edited && new Set(edited);
  const unread = new Map<(typeof items)[number], string | undefined>();
  const cursors = yield* Effect.forEach(
    items.filter(({ block }) => !wanted || wanted.has(block.key)),
    (item) =>
      memory.query(MemoryQuery.cursor(item.source)).pipe(
        Effect.mapError(memoryFailed),
        Effect.map((cursor) => ({ item, cursor })),
      ),
    { concurrency: 8 },
  );
  for (const { item, cursor } of cursors) {
    if (!isRead(cursor, item.hash)) {
      unread.set(item, cursor);
    }
  }

  const people = unread.size > 0 ? yield* Database.query(Filter.type(Person.Person)).run : [];
  const { read: count, facts } = yield* read(items, unread, {
    ...options,
    onProgress: (progress) => onProgress?.({ ...progress, forgotten: gone.length }),
    extract: { ...options.extract, names: true },
    people,
    speakerOf: () => Effect.succeed({}),
    rules: RULES,
    contextOf: (batch) => {
      const start = items.indexOf(batch[0]);
      return [
        ...(title ? [`Title: ${title}`] : []),
        ...items.slice(Math.max(0, start - CONTEXT_BLOCKS), start).map(({ text }) => text),
        ...batch.flatMap(({ block: { path, text } }) =>
          path.length > 0 ? [`Under "${path.join(' > ')}": ${text.slice(0, EXCERPT)}`] : [],
        ),
      ].join('\n');
    },
  });
  return { read: count, facts, forgotten: gone.length };
});

/** Drops all but the newest reading of a block that two devices read before they had synced. */
const keepNewestReading = Effect.fnUntraced(function* (stored: readonly Fact.Fact[]) {
  const memory = yield* MemoryService.MemoryService;
  for (const [source, facts] of Map.groupBy(stored, ({ attribution }) => attribution.source)) {
    const newest = facts.reduce((latest, { recordedAt }) => (recordedAt > latest ? recordedAt : latest), '');
    const kept = facts.filter(({ recordedAt }) => recordedAt === newest);
    if (kept.length < facts.length) {
      yield* memory
        .put(kept, { replaces: [source], read: { source, through: kept[0].sourceHash } })
        .pipe(Effect.mapError(memoryFailed));
    }
  }
});
