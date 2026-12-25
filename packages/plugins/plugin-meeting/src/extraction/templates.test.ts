//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';

import { TestDatabaseLayer } from '@dxos/compute-runtime/testing';
import * as Routine from '@dxos/compute/Routine';
import * as Script from '@dxos/compute/Script';
import * as Trigger from '@dxos/compute/Trigger';
import { Database, Feed, Filter, Obj, Ref } from '@dxos/echo';
import { Cursor } from '@dxos/link';
import { Text } from '@dxos/schema';
import { Outline, Transcript } from '@dxos/types';

import { Meeting } from '#types';

import { meetingTemplates } from './templates.ts';

const TestLayer = TestDatabaseLayer({
  types: [
    Cursor.Cursor,
    Feed.Feed,
    Meeting.Meeting,
    Outline.Outline,
    Routine.Routine,
    Script.Script,
    Text.Text,
    Transcript.Transcript,
    Transcript.TranscriptEntry,
    Trigger.Trigger,
  ],
});

const makeMeeting = Effect.gen(function* () {
  const feed = yield* Database.add(Feed.make());
  const transcript = yield* Database.add(Transcript.make(Ref.make(feed)));
  return yield* Database.add(
    Obj.make(Meeting.Meeting, {
      name: 'Standup',
      participants: [],
      transcript: Ref.make(transcript),
      notes: Ref.make(Text.make()),
      summary: Ref.make(Text.make()),
    }),
  );
});

describe('meetingTemplates', () => {
  for (const template of meetingTemplates) {
    it.effect(`${template.label} scaffolds a routine over the transcript that starts off`, ({ expect }) =>
      Effect.gen(function* () {
        const meeting = yield* makeMeeting;
        const routine = yield* Database.add(yield* template.scaffold({ input: { meeting: Ref.make(meeting) } }));
        yield* Database.flush({ indexes: true });

        const trigger = yield* Database.load(routine.triggers[0]);
        expect(routine.name).toBe(`${template.label} — Standup`);
        expect(trigger.enabled).toBe(false);
        expect(trigger.input?.feed).toBeDefined();
        const outlines = yield* Database.query(Filter.type(Outline.Outline)).run;
        expect(outlines.map(({ name }) => name)).toEqual(
          template.id === 'org.dxos.routine.annotateMeeting' ? [] : ['Standup summary'],
        );
      }).pipe(Effect.provide(TestLayer)),
    );
  }

  it.effect('keeps the outline and strategy the user chose', ({ expect }) =>
    Effect.gen(function* () {
      const meeting = yield* makeMeeting;
      const outline = yield* Database.add(Outline.make({ name: 'Mine' }));
      const [, summarize] = meetingTemplates;
      const routine = yield* summarize.scaffold({
        input: { meeting: Ref.make(meeting), outline: Ref.make(outline), strategy: 'edit' },
      });
      const trigger = routine.triggers[0].target;
      expect(trigger?.input?.strategy).toBe('edit');
      expect(trigger?.input?.outline.target?.id).toBe(outline.id);
    }).pipe(Effect.provide(TestLayer)),
  );
});
