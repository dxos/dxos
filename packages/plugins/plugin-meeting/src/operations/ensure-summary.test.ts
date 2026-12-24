//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Atom from 'effect/reactivity/Atom';
import * as AtomRegistry from 'effect/reactivity/AtomRegistry';

import { ScriptedLanguageModel } from '@dxos/ai/testing';
import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as CapabilityManager from '@dxos/app-framework/CapabilityManager';
import { TestDatabaseLayer } from '@dxos/compute-runtime/testing';
import * as Routine from '@dxos/compute/Routine';
import * as Script from '@dxos/compute/Script';
import * as Trigger from '@dxos/compute/Trigger';
import { Database, Feed, Filter, Obj, Ref } from '@dxos/echo';
import { invariant } from '@dxos/invariant';
import { Cursor } from '@dxos/link';
import { Text } from '@dxos/schema';
import { Message, Organization, Outline, Person, Transcript } from '@dxos/types';

import { Meeting, MeetingCapabilities, Settings } from '#types';

import * as ExtractionRoutine from '../extraction/ExtractionRoutine.ts';
import SummarizeMeeting from '../extraction/summarize-meeting.script.ts';
import * as SummaryRoutine from '../extraction/SummaryRoutine.ts';
import ensureSummary from './ensure-summary.ts';

const makeCapabilities = (liveSummary: boolean) => {
  const registry = AtomRegistry.make();
  const manager = CapabilityManager.make({ registry });
  manager.contribute({ module: 'test', interface: Capabilities.AtomRegistry, implementation: registry });
  manager.contribute({
    module: 'test',
    interface: MeetingCapabilities.SettingsAtom,
    implementation: Atom.make<Settings.Settings>({ liveSummary }),
  });
  return manager;
};

const TestLayer = (liveSummary = true) =>
  Layer.mergeAll(
    TestDatabaseLayer({
      types: [
        Meeting.Meeting,
        Transcript.Transcript,
        Feed.Feed,
        Message.Message,
        Text.Text,
        Outline.Outline,
        Routine.Routine,
        Script.Script,
        Trigger.Trigger,
        Cursor.Cursor,
        Person.Person,
        Organization.Organization,
      ],
    }),
    Layer.sync(Capability.Service, () => makeCapabilities(liveSummary)),
    ScriptedLanguageModel.scriptedAiService(() => ({
      parts: [ScriptedLanguageModel.text('- Cache\n  - It ships Friday')],
    })),
  );

const makeMeeting = Effect.gen(function* () {
  const feed = yield* Database.add(Feed.make());
  const transcript = yield* Database.add(Transcript.make(Ref.make(feed)));
  const summary = yield* Database.add(Text.make({ content: '' }));
  const meeting = yield* Database.add(
    Obj.make(Meeting.Meeting, {
      name: 'Standup',
      participants: [],
      transcript: Ref.make(transcript),
      notes: Ref.make(yield* Database.add(Text.make({ content: '' }))),
      summary: Ref.make(summary),
      attachments: [],
    }),
  );
  return { meeting, feed, summary };
});

const routines = Database.query(Filter.type(Routine.Routine)).run;
const outlines = Database.query(Filter.type(Outline.Outline)).run;

describe('MeetingOperation.EnsureSummary', () => {
  it.effect(
    'makes one routine that runs the summary script on EDGE, and reuses it after',
    Effect.fnUntraced(function* ({ expect }) {
      const { meeting } = yield* makeMeeting;
      const first = yield* ensureSummary.handler({ meeting: Ref.make(meeting) });
      expect(first.created).toBe(true);
      const second = yield* ensureSummary.handler({ meeting: Ref.make(meeting) });
      expect(second).toEqual({ routine: first.routine, created: false });

      const [routine, ...others] = yield* routines;
      expect(others).toHaveLength(0);
      const runnable = Routine.runnableRef(routine);
      invariant(runnable);
      const script = yield* Database.load(runnable);
      invariant(Obj.instanceOf(Script.Script, script));
      expect((yield* Database.load(script.source)).content).toBe(ExtractionRoutine.SUMMARIZE_MEETING);
      expect(yield* Database.load(routine.triggers[0])).toMatchObject({ enabled: true, remote: true, concurrency: 1 });

      const [outline] = yield* outlines;
      expect(meeting.attachments?.map(({ uri }) => uri)).toEqual([Ref.make(outline).uri]);
      expect(Obj.getParent(outline)?.id).toBe(meeting.id);
    }, Effect.provide(TestLayer())),
  );

  it.effect(
    "writes the meeting's own summary, with the trigger's input",
    Effect.fnUntraced(function* ({ expect }) {
      const { meeting, feed, summary } = yield* makeMeeting;
      yield* ensureSummary.handler({ meeting: Ref.make(meeting) });
      const routine = yield* SummaryRoutine.find(meeting);
      invariant(routine?.cursor);
      const [outline] = yield* outlines;
      const created = new Date().toISOString();
      yield* Feed.append(feed, [
        Message.make({
          created,
          sender: { name: 'Astrid Holm' },
          blocks: [{ _tag: 'transcript', started: created, text: 'The cache ships Friday.' }],
        }),
      ]);
      yield* Database.flush({ indexes: true });

      const input = { feed: Ref.make(feed), cursor: routine.cursor, outline: Ref.make(outline) };
      const trigger = yield* Database.load(routine.triggers[0]);
      const bound = trigger.input?.outline;
      expect(Ref.isRef(bound) && bound.uri).toBe(input.outline.uri);
      expect(yield* SummarizeMeeting.handler(input)).toMatchObject({ summarized: 1 });
      expect(summary.content).toBe('- Cache\n  - It ships Friday');
    }, Effect.provide(TestLayer())),
  );

  it.effect(
    'makes none when the live summary is off',
    Effect.fnUntraced(
      function* ({ expect }) {
        const { meeting } = yield* makeMeeting;
        expect(yield* ensureSummary.handler({ meeting: Ref.make(meeting) })).toEqual({ created: false });
        expect(yield* routines).toHaveLength(0);
        expect(yield* outlines).toHaveLength(0);
      },
      Effect.provide(TestLayer(false)),
    ),
  );
});

describe('Settings.withDefaults', () => {
  it('keeps what the user set over the default of the app', ({ expect }) => {
    const defaults = { defaultAutoTranscribe: true, defaultLiveSummary: true };
    expect(Settings.withDefaults({}, defaults)).toEqual({ autoTranscribe: true, liveSummary: true });
    expect(Settings.withDefaults({ autoTranscribe: false }, defaults).autoTranscribe).toBe(false);
    expect(Settings.withDefaults({ processHost: 'local' }, {})).toEqual({
      processHost: 'local',
      autoTranscribe: false,
      liveSummary: false,
    });
  });
});
