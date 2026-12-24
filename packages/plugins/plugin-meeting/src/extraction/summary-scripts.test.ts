//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Schema from 'effect/Schema';

import { ScriptedLanguageModel } from '@dxos/ai/testing';
import { TestDatabaseLayer } from '@dxos/compute-runtime/testing';
import { Database, Feed, Filter, Obj, Ref } from '@dxos/echo';
import { Cursor } from '@dxos/link';
import { Text } from '@dxos/schema';
import { Message, Organization, Outline, Person } from '@dxos/types';

import AnnotateNouns from './annotate-nouns.script.ts';
import MeetingNotes from './meeting-notes.script.ts';
import SummarizeMeeting from './summarize-meeting.script.ts';

/** How the summary's instructions open, which tells its request from the annotator's. */
const SUMMARY = 'You keep the live notes of a meeting';

const model = ScriptedLanguageModel.scriptedAiService((request) => ({
  parts: [
    ScriptedLanguageModel.text(request.system.includes(SUMMARY) ? '- Audit\n  - [Omar](c1) runs it' : 'no names'),
  ],
}));

const TestLayer = Layer.merge(
  TestDatabaseLayer({
    types: [
      Cursor.Cursor,
      Feed.Feed,
      Message.Message,
      Organization.Organization,
      Outline.Outline,
      Person.Person,
      Text.Text,
    ],
  }),
  model,
);

const setup = Effect.gen(function* () {
  const omar = yield* Database.add(Obj.make(Person.Person, { fullName: 'Omar Haddad' }));
  const feed = yield* Database.add(Feed.make());
  const cursor = yield* Database.add(Cursor.makeFeed({ source: Ref.make(feed), target: Ref.make(feed) }));
  const outline = yield* Database.add(Outline.make({ name: 'Summary' }));
  const created = new Date().toISOString();
  yield* Feed.append(feed, [
    Message.make({
      created,
      sender: { name: 'Astrid Holm' },
      blocks: [{ _tag: 'transcript', started: created, text: 'Omar Haddad runs the audit.' }],
    }),
  ]);
  yield* Database.flush({ indexes: true });
  const annotations = Effect.gen(function* () {
    const messages = yield* Feed.query(feed, Filter.type(Message.Message)).run;
    return messages.flatMap(({ blocks }) => blocks.filter((block) => block._tag === 'annotation'));
  });
  return {
    annotations,
    content: yield* Database.load(outline.content),
    expected: `- Audit\n  - [Omar](${Obj.getURI(omar)}) runs it`,
    input: { feed: Ref.make(feed), cursor: Ref.make(cursor), outline: Ref.make(outline) },
  };
});

describe('meeting scripts', () => {
  // EDGE runs a script through `wrapFunctionHandler`, which fails a result that holds more than its output schema.
  it.effect('return no more than the output they declare', ({ expect }) =>
    Effect.gen(function* () {
      const { input } = yield* setup;
      const { feed, cursor } = input;
      const strict = { onExcessProperty: 'error' } as const;
      const results = [
        [AnnotateNouns.output, yield* AnnotateNouns.handler({ feed, cursor })],
        [SummarizeMeeting.output, yield* SummarizeMeeting.handler(input)],
        [MeetingNotes.output, yield* MeetingNotes.handler(input)],
      ] as const;
      for (const [output, result] of results) {
        expect(Schema.decodeUnknownSync(Schema.toType(output), strict)(result)).toEqual(result);
      }
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect('Summarize meeting keeps the outline and links no names in the transcript', ({ expect }) =>
    Effect.gen(function* () {
      const { annotations, content, expected, input } = yield* setup;
      expect(yield* SummarizeMeeting.handler(input)).toMatchObject({ read: 1, summarized: 1 });
      expect(content.content).toBe(expected);
      expect(yield* annotations).toHaveLength(0);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect('Meeting notes does both, once per line', ({ expect }) =>
    Effect.gen(function* () {
      const { annotations, content, expected, input } = yield* setup;
      expect(yield* MeetingNotes.handler(input)).toMatchObject({ annotated: 1, summarized: 1 });
      expect(content.content).toBe(expected);
      const made = (yield* annotations).length;
      expect(made).toBeGreaterThan(0);

      // What the run appended wakes the routine again, which finds nothing to do.
      yield* Database.flush({ indexes: true });
      expect(yield* MeetingNotes.handler(input)).toMatchObject({ annotated: 0, summarized: 0 });
      expect(yield* annotations).toHaveLength(made);
    }).pipe(Effect.provide(TestLayer)),
  );
});
