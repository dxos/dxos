//
// Copyright 2026 DXOS.org
//
/* eslint-disable @dxos/rules/operation-key-shape -- a script's operation belongs to the user, not to a package. */

import * as Cause from 'effect/Cause';
import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';
import * as Stream from 'effect/Stream';

import * as Operation from '@dxos/compute/Operation';
import { Database, DXN, Feed, Filter, Obj, Query, Ref } from '@dxos/echo';
import { Cursor } from '@dxos/link';
import { Pipeline, Source, Stage } from '@dxos/pipeline';
import { type ContentBlock, Message, Organization, Person } from '@dxos/types';

// Transcript messages per page: their annotations are appended and the Cursor advanced after each one.
const PAGE = 10;

// Capitalized words that open a sentence or a clause without naming anything.
const STOP_WORDS = new Set([
  'A',
  'An',
  'And',
  'Are',
  'But',
  'He',
  'I',
  'If',
  'It',
  'No',
  'Or',
  'She',
  'So',
  'That',
  'The',
  'They',
  'This',
  'We',
  'Yes',
  'You',
]);

// Runs of capitalized words ("Okapi Payments", "Lucía Ferreira"); letters outside ASCII count, so accents do not split a name.
const PROPER_NOUN = /(?<![\p{L}\p{N}])\p{Lu}[\p{L}'’-]*(?:\s+\p{Lu}[\p{L}'’-]*)*/gu;

/** A noun's span; `initial` marks one word opening a sentence, whose capital says nothing about whether it is a name. */
type Span = Omit<ContentBlock.Annotation, '_tag' | 'reference'> & { initial: boolean };

/** The proper nouns of each transcript block of a message, with their offsets in the block's `text`. */
const extractNouns = (message: Message.Message): Span[] =>
  message.blocks.flatMap((block, index) => {
    if (block._tag !== 'transcript') {
      return [];
    }
    return Array.from(block.text.matchAll(PROPER_NOUN)).flatMap((match) => {
      // A sentence-initial stop word ("The Okapi fix") is dropped from the run, not the whole run.
      const words = match[0].split(/\s+/);
      const skip = STOP_WORDS.has(words[0]) ? words[0].length + (match[0].length - match[0].trimStart().length) : 0;
      const quote = match[0].slice(skip).trimStart();
      if (quote.length === 0 || STOP_WORDS.has(quote)) {
        return [];
      }
      const start = (match.index ?? 0) + match[0].indexOf(quote, skip);
      const initial = !quote.includes(' ') && /(^|[.!?]\s+)$/.test(block.text.slice(0, start));
      return [
        {
          message: message.id,
          block: index,
          start,
          end: start + quote.length,
          quote,
          kind: 'proper-noun' as const,
          initial,
        },
      ];
    });
  });

const AnnotateNouns = Operation.make({
  meta: { key: DXN.make('com.example.operation.annotateNouns'), name: 'Annotate nouns' },
  // The routine binds its position Cursor as `cursor` and the transcript feed as `feed`.
  input: Source.Input.mapFields((fields) => ({
    ...fields,
    cursor: Schema.optional(Ref.Ref(Cursor.Cursor)),
    feed: Ref.Ref(Feed.Feed),
  })),
  output: Schema.Struct({ read: Schema.Number, annotated: Schema.Number }),
  services: [Database.Service],
  // A deployed function's database knows only the types it declares, and the script writes the Cursor.
  types: [Cursor.Cursor],
});

export default AnnotateNouns.pipe(
  Operation.withHandler(({ cursor, ...input }) =>
    Effect.gen(function* () {
      const feed = yield* Database.load(input.feed);

      // The whole feed by type, not past the Cursor with `Filter.feedCursor`: a cursor-filtered feed read returns nothing
      // in the browser client. Messages an earlier run annotated are skipped instead, so each block is annotated once.
      const position = cursor ? yield* Database.load(cursor) : undefined;
      const messages = yield* Feed.query(feed, Query.select(Filter.type(Message.Message))).run;
      const annotated = new Set(
        messages.flatMap((message) =>
          message.blocks.flatMap((block) => (block._tag === 'annotation' ? [block.message] : [])),
        ),
      );

      // The names the space knows: each person's full and first name, and each organization's name.
      const entities = new Map<string, Obj.Unknown>();
      for (const person of yield* Database.query(Filter.type(Person.Person)).run) {
        const name = Obj.getLabel(person);
        if (name) {
          entities.set(name.toLowerCase(), person);
          entities.set(name.split(/\s+/)[0].toLowerCase(), person);
        }
      }
      for (const organization of yield* Database.query(Filter.type(Organization.Organization)).run) {
        const name = Obj.getLabel(organization);
        if (name) {
          entities.set(name.toLowerCase(), organization);
        }
      }

      let count = 0;
      yield* Stream.fromIterable(messages).pipe(
        // The annotations this script appends land in the same feed, and fire its trigger again: they are skipped here.
        Stage.filter(
          'transcripts',
          (message: Message.Message) =>
            !annotated.has(message.id) && message.blocks.some((block) => block._tag === 'transcript'),
        ),
        Stage.map('extract', (message: Message.Message) => Effect.succeed({ message, spans: extractNouns(message) })),
        Stage.map('link', ({ message, spans }) =>
          Effect.succeed({
            message,
            // A sentence's first word is kept only when it names something the space knows ("Omar, can you…").
            blocks: spans.flatMap(({ initial, ...span }): ContentBlock.Annotation[] => {
              const entity = entities.get(span.quote.toLowerCase());
              if (!entity && initial) {
                return [];
              }
              return [{ _tag: 'annotation', ...span, ...(entity && { reference: Ref.make(entity) }) }];
            }),
          }),
        ),
        Stream.grouped(PAGE),
        // Advance per page, after the page's annotations are appended, so a failed run keeps the pages it finished.
        Pipeline.run({
          name: 'Annotations',
          sink: (page) =>
            Effect.gen(function* () {
              const annotations = page
                .filter(({ blocks }) => blocks.length > 0)
                .map(({ message, blocks }) =>
                  Message.make({
                    parentMessage: message.id,
                    sender: { role: 'assistant', name: 'Annotate nouns' },
                    blocks,
                  }),
                );
              if (annotations.length > 0) {
                yield* Feed.append(feed, annotations);
              }
              count += annotations.length;
            }),
        }),
        Effect.onError((cause) =>
          Effect.gen(function* () {
            if (position && !Cause.hasInterruptsOnly(cause)) {
              Cursor.recordError(position, Cause.pretty(cause).slice(0, 500));
              yield* Database.flush();
            }
          }),
        ),
      );

      // Past the last item read, annotations included, so the next run starts after this run's own output.
      if (position) {
        Cursor.advance(position, messages.length > 0 ? Feed.getCursor(messages[messages.length - 1]) : undefined);
        yield* Database.flush();
      }

      console.log('annotated', count, 'of', messages.length, 'new messages');
      return { read: messages.length, annotated: count };
    }),
  ),
);
