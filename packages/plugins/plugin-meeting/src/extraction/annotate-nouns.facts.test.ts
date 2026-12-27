//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import { expect } from 'vitest';

import { type AiService } from '@dxos/ai';
import { TestDatabaseLayer } from '@dxos/compute-runtime/testing';
import * as Agent from '@dxos/compute/Agent';
import { Database, Feed, Filter, Obj, Query, Ref } from '@dxos/echo';
import { MemoryQuery, MemoryService } from '@dxos/echo-memory';
import { MemorySqlite } from '@dxos/echo-memory-sqlite';
import { EntityId } from '@dxos/keys';
import { Cursor } from '@dxos/link';
import { failingAiService, queuedAiService } from '@dxos/pipeline-rdf/testing';
import * as Markdown from '@dxos/plugin-document/Markdown';
import { Text } from '@dxos/schema';
import { Organization, Person, Transcript } from '@dxos/types';

import AnnotateNouns from './annotate-nouns.script.ts';

const TYPES = [
  Cursor.Cursor,
  Feed.Feed,
  Organization.Organization,
  Person.Person,
  Transcript.Transcript,
  Transcript.TranscriptEntry,
];

const STARTED = Date.UTC(2026, 9, 14, 10);

/** A space that knows Omar and Okapi, and a transcript feed of two lines with the routine's position Cursor. */
const seed = Effect.gen(function* () {
  const omar = yield* Database.add(Obj.make(Person.Person, { fullName: 'Omar Haddad', preferredName: 'Omar' }));
  const okapi = yield* Database.add(Obj.make(Organization.Organization, { name: 'Okapi Payments' }));
  const feed = yield* Database.add(Feed.make());
  yield* Database.add(Transcript.make(Ref.make(feed), { started: new Date(STARTED).toISOString() }));
  const cursor = yield* Database.add(Cursor.makeFeed({ source: Ref.make(feed), target: Ref.make(omar) }));
  const lines = [
    line('Astrid Holm', 'Omar, can you start with the cache engine?', 0),
    line('Omar Haddad', 'The key collision fix for Okapi is in review.', 1),
  ];
  yield* Feed.append(feed, lines);
  yield* Database.flush({ indexes: true });
  return { omar, okapi, feed, cursor, lines };
});

const storedFacts = Effect.gen(function* () {
  const memory = yield* MemoryService.MemoryService;
  return yield* memory.query(MemoryQuery.facts());
});

const database = TestDatabaseLayer({ types: TYPES });

describe('Annotate nouns: facts', () => {
  it.effect(
    'extracts the facts of each new transcript line into the memory, once',
    Effect.fnUntraced(function* () {
      const prompts: string[] = [];
      yield* Effect.gen(function* () {
        const { omar, okapi, feed, cursor, lines } = yield* seed;
        const input = { feed: Ref.make(feed), cursor: Ref.make(cursor), facts: true };

        const first = yield* AnnotateNouns.handler(input);
        expect(first).toMatchObject({ read: 2, annotated: 2, extracted: 2 });
        // Both lines in one transcript request, which lists what the space knows and names each speaker; the other
        // request is for the names.
        expect(prompts).toHaveLength(2);
        expect(prompts[0]).toContain('author="Astrid Holm"');
        expect(prompts[0]).toContain('The key collision fix for Okapi is in review.');
        expect(prompts[0]).toContain('Okapi Payments');

        const facts = yield* storedFacts;
        expect(facts.map(({ attribution }): string => attribution.source).toSorted()).toEqual(
          lines.map(sourceOf).toSorted(),
        );
        const spoken = sourceOf(lines[1]);
        const said = facts.find(({ attribution }) => attribution.source === spoken);
        // The speaker is the space's person of that name, and a known entity resolves to its object.
        expect(said?.attribution).toMatchObject({
          agent: Obj.getURI(omar),
          generatedAtTime: new Date(STARTED + 60_000).toISOString(),
        });
        expect(said?.assertion.subject).toMatchObject({ kind: 'entity', entity: Obj.getURI(okapi) });
        expect(yield* annotationsOf(feed)).toHaveLength(2);

        // The annotations fire the routine again: nothing is new, so the model is not asked.
        const second = yield* AnnotateNouns.handler(input);
        expect(second).toMatchObject({ read: 4, annotated: 0, extracted: 0 });
        expect(prompts).toHaveLength(2);

        // A new line is the only one sent.
        yield* Feed.append(feed, [line('Astrid Holm', 'Thanks. Stripe is next.', 2)]);
        yield* Database.flush({ indexes: true });
        const third = yield* AnnotateNouns.handler(input);
        expect(third).toMatchObject({ read: 5, extracted: 1 });
        expect(prompts).toHaveLength(4);
        expect(prompts[2]).toContain('Thanks. Stripe is next.');
        expect(prompts[2]).not.toContain('cache engine');
        expect(yield* storedFacts).toHaveLength(3);

        // Without a position every line is read again, and the memory's hash of each keeps it from the model.
        const fourth = yield* AnnotateNouns.handler({ feed: Ref.make(feed), facts: true });
        expect(fourth).toMatchObject({ extracted: 0 });
        expect(prompts).toHaveLength(4);
        expect(yield* storedFacts).toHaveLength(3);
      }).pipe(
        Effect.provide(
          withMemory(
            queuedAiService(
              [
                {
                  facts: [
                    answer('Astrid Holm', 'asks about', 'cache engine', { message: 'm1' }),
                    answer('Okapi Payments', 'has fix in', 'review', { message: 'm2' }),
                  ],
                },
                { nouns: [noun('l1', 'Omar'), noun('l2', 'Okapi')] },
                { facts: [answer('Stripe', 'is', 'next')] },
                { nouns: [noun('l1', 'Stripe')] },
              ],
              prompts,
            ),
          ),
        ),
      );
    }),
  );

  it.effect(
    'asks the model for no facts unless the routine does',
    Effect.fnUntraced(function* () {
      const prompts: string[] = [];
      yield* Effect.gen(function* () {
        const { feed, cursor } = yield* seed;
        const result = yield* AnnotateNouns.handler({ feed: Ref.make(feed), cursor: Ref.make(cursor) });
        expect(result).toMatchObject({ annotated: 2, extracted: 0 });
        expect(prompts).toHaveLength(1);
        expect(yield* storedFacts).toHaveLength(0);
      }).pipe(
        Effect.provide(withMemory(queuedAiService([{ nouns: [noun('l1', 'Omar'), noun('l2', 'Okapi')] }], prompts))),
      );
    }),
  );

  it.effect(
    'annotates where the run has no memory and no model',
    Effect.fnUntraced(function* () {
      const { feed, cursor } = yield* seed;
      const result = yield* AnnotateNouns.handler({ feed: Ref.make(feed), cursor: Ref.make(cursor), facts: true });
      expect(result).toMatchObject({ annotated: 2, extracted: 0 });
      expect(yield* annotationsOf(feed)).toHaveLength(2);
    }, Effect.provide(database)),
  );

  it.effect(
    'annotates and advances when the model fails',
    Effect.fnUntraced(
      function* () {
        const { feed, cursor } = yield* seed;
        const result = yield* AnnotateNouns.handler({ feed: Ref.make(feed), cursor: Ref.make(cursor), facts: true });
        expect(result).toMatchObject({ annotated: 2, extracted: 0 });
        expect(yield* annotationsOf(feed)).toHaveLength(2);
        expect(yield* storedFacts).toHaveLength(0);
        // Past both lines: the run's own annotations land after what it read.
        const [, last] = yield* entriesOf(feed);
        expect(cursor.max).toEqual(Feed.getCursor(last));
        expect(cursor.lastError).toBeUndefined();
      },
      Effect.provide(withMemory(failingAiService())),
    ),
  );
});

describe('Annotate nouns: links', () => {
  it.effect(
    'links the meeting agent and the documents the space holds by title',
    Effect.fnUntraced(
      function* () {
        const [composer, dxos, design] = yield* Effect.forEach(['Composer', 'DXOS', 'ECHO design'], (name) =>
          Database.add(Markdown.make({ name })),
        );
        // A title that is an everyday word: the line below opens a sentence with it.
        yield* Database.add(Markdown.make({ name: 'Review' }));
        const session = yield* Database.add(
          Agent.makeSession({
            [Obj.Meta]: { keys: [{ source: 'org.dxos.plugin.meeting.session', id: 'meeting' }] },
            name: 'Kai in Architecture review',
            feed: Ref.make(yield* Database.add(Feed.make())),
          }),
        );
        // A chat that is not a meeting's: the word its name opens with names no agent.
        yield* Database.add(
          Agent.makeSession({ name: 'Friday plans', feed: Ref.make(yield* Database.add(Feed.make())) }),
        );
        const feed = yield* Database.add(Feed.make());
        yield* Feed.append(feed, [
          line('Astrid Holm', 'I want one picture of how DXOS fits together, by Friday.', 0),
          line('Astrid Holm', 'Kai, can you draw it from Composer down, with what ECHO does?', 1),
          line('Astrid Holm', 'Review it with me after.', 2),
        ]);
        yield* Database.flush({ indexes: true });

        yield* AnnotateNouns.handler({ feed: Ref.make(feed) });
        expect(yield* linksOf(feed)).toEqual({
          DXOS: dxos.id,
          Friday: undefined,
          Kai: session.id,
          Composer: composer.id,
          ECHO: design.id,
        });
      },
      Effect.provide(TestDatabaseLayer({ types: [...TYPES, Agent.Session, Markdown.Document, Text.Text] })),
    ),
  );
});

describe('Annotate nouns: the model', () => {
  it.effect(
    'links the names the model finds to the candidates it picks, whatever their spelling or place',
    Effect.fnUntraced(function* () {
      const prompts: string[] = [];
      yield* Effect.gen(function* () {
        const echo = yield* Database.add(Markdown.make({ name: 'ECHO' }));
        const composer = yield* Database.add(Markdown.make({ name: 'Composer' }));
        const { feed, cursor } = yield* seedTranscript([
          "Hello. Let's talk about Echo today, echo is fast.",
          "And I'm missing. Composer as well.",
          'Okay.',
        ]);
        const input = { feed: Ref.make(feed), cursor: Ref.make(cursor) };
        expect(yield* AnnotateNouns.handler(input)).toMatchObject({ annotated: 2 });
        expect(prompts[0]).toContain('c1 document "ECHO"');
        expect(prompts[0]).toContain('c2 document "Composer"');
        // The name no candidate fits is marked, and what the line does not hold or the space does not know is dropped.
        expect(yield* linksOf(feed)).toEqual({
          Echo: echo.id,
          echo: echo.id,
          Composer: composer.id,
          Hello: undefined,
        });

        // A line with no name is not read again, and a new one comes with the lines before it.
        yield* Feed.append(feed, [line('Astrid Holm', 'It works.', 3)]);
        yield* Database.flush({ indexes: true });
        expect(yield* AnnotateNouns.handler(input)).toMatchObject({ annotated: 0 });
        expect(prompts).toHaveLength(2);
        const [context, lines] = prompts[1].split('\nLines:\n');
        expect(context).toContain('Composer as well.');
        expect(lines).toEqual('l1 "Astrid Holm": "It works."');
      }).pipe(
        Effect.provide(
          Layer.merge(
            titledDatabase,
            queuedAiService(
              [
                {
                  nouns: [
                    noun('l1', 'Echo', 'c1'),
                    noun('l1', 'echo', 'c1'),
                    noun('l1', 'Hello', 'c9'),
                    noun('l1', 'Discord', 'c2'),
                    noun('l2', 'Composer', 'c2'),
                  ],
                },
                { nouns: [] },
              ],
              prompts,
            ),
          ),
        ),
      );
    }),
  );

  it.effect(
    'matches the names itself when the model fails',
    Effect.fnUntraced(
      function* () {
        const composer = yield* Database.add(Markdown.make({ name: 'Composer' }));
        const { feed, cursor } = yield* seedTranscript(["Let's talk about Composer today."]);
        yield* AnnotateNouns.handler({ feed: Ref.make(feed), cursor: Ref.make(cursor) });
        expect(yield* linksOf(feed)).toEqual({ Composer: composer.id });
      },
      Effect.provide(Layer.merge(titledDatabase, failingAiService())),
    ),
  );
});

const titledDatabase = TestDatabaseLayer({ types: [...TYPES, Agent.Session, Markdown.Document, Text.Text] });

/** A transcript feed of one speaker's lines, with a routine's position Cursor. */
const seedTranscript = Effect.fnUntraced(function* (texts: readonly string[]) {
  const feed = yield* Database.add(Feed.make());
  const cursor = yield* Database.add(Cursor.makeFeed({ source: Ref.make(feed), target: Ref.make(feed) }));
  yield* Feed.append(
    feed,
    texts.map((text, minute) => line('Astrid Holm', text, minute)),
  );
  yield* Database.flush({ indexes: true });
  return { feed, cursor };
});

/** A name as the model answers it. */
const noun = (line: string, quote: string, candidate: string | null = null) => ({ line, quote, candidate });

const line = (speaker: string, text: string, minute: number) =>
  Transcript.makeEntry({
    _tag: 'utterance',
    id: EntityId.random(),
    final: true,
    text,
    start: minute * 60_000,
    speaker: { id: speaker, actor: { name: speaker } },
  });

/** A fact as the extraction model answers it. */
const answer = (subject: string, predicate: string, object: string, extra: Record<string, unknown> = {}) => ({
  subject,
  predicate,
  object,
  factuality: 'CT+',
  polarity: '+',
  ...extra,
});

/** The source a line's facts cite. */
const sourceOf = (entry: Transcript.TranscriptEntry): string => Obj.getURI(entry);

const entriesOf = (feed: Feed.Feed) => Feed.query(feed, Query.select(Filter.type(Transcript.TranscriptEntry))).run;

const annotationsOf = (feed: Feed.Feed) =>
  Effect.map(entriesOf(feed), (entries) =>
    entries.flatMap(({ content }) => (content._tag === 'entity' ? [content] : [])),
  );

const withMemory = (ai: Layer.Layer<AiService.AiService>) => Layer.mergeAll(database, MemorySqlite.layerMemory, ai);

/** What each quote of the feed's annotations links to, by object id; nothing for a noun left unlinked. */
const linksOf = (feed: Feed.Feed) =>
  Effect.map(annotationsOf(feed), (annotations) =>
    Object.fromEntries(annotations.map(({ quote, reference }) => [quote, reference?.target?.id])),
  );
