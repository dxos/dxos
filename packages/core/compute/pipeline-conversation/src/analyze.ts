//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import { type AiService } from '@dxos/ai';
import { Database, Feed, Filter, Obj, Query, Scope } from '@dxos/echo';
import { Fact, Hash, MemoryQuery, MemoryService, Sparql, Vocab } from '@dxos/echo-memory';
import { EID } from '@dxos/keys';
import { messageSource } from '@dxos/pipeline-email';
import { SemanticIndexError } from '@dxos/pipeline-rdf';
import { Message, Person, Thread } from '@dxos/types';

import * as Profile from './Profile.ts';
import {
  type AnalyzeProgress,
  DEFAULT_BATCH_SIZE,
  type Item,
  type ReadOptions,
  SOURCE_BATCH,
  isRead,
  memoryFailed,
  read,
  sourcesWithFacts,
} from './read.ts';
import { makeResolver } from './speaker.ts';

/** What is analyzed: the feed of messages an object (a channel, a comment thread, a mailbox) owns. */
export type Conversation = {
  readonly subject: Obj.Unknown;
  readonly feed: Feed.Feed;
};

export type AnalyzeOptions = {
  readonly profile: Profile.Profile;
  /** Looks back from the newest message until this many in a row are already read (default {@link DEFAULT_LOOKBACK}). */
  readonly lookback?: number;
  /** ISO time; a message sent before it is never read, not even as context, but an edit still forgets its facts. */
  readonly since?: string;
  /** Messages per model request (default {@link DEFAULT_BATCH_SIZE}). */
  readonly batchSize?: number;
  readonly extract?: ReadOptions<Item>['extract'];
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

/** A message as it stands now. */
type Entry = Item & { readonly message: Message.Message };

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

/** The sources of facts read from an object, such as a document or a chat, that is deleted. */
const sourcesOfDeletedObjects = Effect.fnUntraced(function* (memory: MemoryService.Service, db: Database.Database) {
  const rows = yield* memory
    .query(MemoryQuery.sparql(`SELECT DISTINCT ?conversation WHERE { ?g <${Vocab.SIOC_HAS_CONTAINER}> ?conversation }`))
    .pipe(Effect.mapError(memoryFailed));
  const byId = new Map(
    rows.flatMap(({ conversation }) => {
      // An email thread's is not an object's URI, and its messages are looked up one by one.
      const uri = conversation.value.includes('#') ? undefined : EID.tryParse(conversation.value);
      const id = uri && EID.getEntityId(uri);
      return id ? [[id, conversation.value] as const] : [];
    }),
  );
  if (byId.size === 0) {
    return [];
  }
  const deleted = yield* Database.query(
    Query.select(Filter.id(...byId.keys()))
      .from(db)
      .options({ deleted: 'only' }),
  ).run.pipe(
    Effect.mapError((cause) => new SemanticIndexError({ message: 'Failed to read the deleted objects', cause })),
  );
  const facts = yield* Effect.forEach(
    deleted.flatMap(({ id }) => byId.get(id) ?? []),
    (conversation) => memory.query(MemoryQuery.facts({ conversation: Fact.SourceUri.make(conversation) })),
  ).pipe(Effect.mapError(memoryFailed));
  return facts.flat().map(({ attribution }) => attribution.source);
});

/**
 * Forgets the facts of every deleted message in the space, whichever conversation it was in, and of every deleted
 * object that facts were read from, so that what reads the memory next does not repeat what was taken back before a run
 * of {@link analyze} has seen the deletion.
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
  const sources = [...new Set([...gone, ...(yield* sourcesOfDeletedObjects(memory, db))])];
  if (sources.length > 0) {
    yield* memory.put([], { replaces: sources }).pipe(Effect.mapError(memoryFailed));
  }
  return sources.length;
});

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
  const { profile, lookback = DEFAULT_LOOKBACK, batchSize, since, onProgress } = options;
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
      entries.push({ message, source, conversation, text, hash: Hash.text(text), date: message.created });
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

  const unread = new Map<Entry, string | undefined>();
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
            if (isRead(cursor, entry.hash)) {
              settled.add(entry);
            } else {
              unread.set(entry, cursor);
            }
          }),
        ),
      { concurrency: 8, discard: true },
    );
  }

  const people = unread.size > 0 ? yield* Database.query(Filter.type(Person.Person)).run : [];
  const speakerOf = makeResolver(people);
  const result = yield* read(entries, unread, {
    people,
    speakerOf: ({ message }) => speakerOf(message),
    rules: profile.rules,
    batchSize,
    extract: options.extract,
    onProgress,
  });
  result.settled.forEach((entry) => settled.add(entry));

  if (formerSource) {
    const former = yield* sourcesWithFacts(
      memory,
      [...settled].map(({ message }) => formerSource(message)),
    );
    if (former.length > 0) {
      yield* memory.put([], { replaces: former }).pipe(Effect.mapError(memoryFailed));
    }
  }

  return { read: result.read, facts: result.facts, forgotten: gone.length };
});

/**
 * Orders messages by feed position, where an edit takes a new one, so an old message edited just now is among the
 * newest; two without one (written here and not yet acknowledged) keep their order.
 */
const newestPositionFirst = (left: Message.Message, right: Message.Message): number => {
  const [leftPosition, rightPosition] = [Feed.getPosition(left), Feed.getPosition(right)];
  return leftPosition === rightPosition ? 0 : leftPosition < rightPosition ? 1 : -1;
};
