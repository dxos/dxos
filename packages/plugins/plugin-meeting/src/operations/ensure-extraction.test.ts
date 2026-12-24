//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Atom from 'effect/reactivity/Atom';
import * as AtomRegistry from 'effect/reactivity/AtomRegistry';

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
import * as Settings from '@dxos/plugin-transcription/Settings';
import * as TranscriptionCapabilities from '@dxos/plugin-transcription/TranscriptionCapabilities';
import { Text } from '@dxos/schema';
import { Message, Organization, Person, Transcript } from '@dxos/types';

import { Meeting } from '#types';

import AnnotateNouns from '../extraction/annotate-nouns.script.ts';
import * as ExtractionRoutine from '../extraction/ExtractionRoutine.ts';
import ensureExtraction from './ensure-extraction.ts';

/** Capabilities with the transcription plugin's settings, `entityExtraction` set; none when it is undefined. */
const makeCapabilities = (entityExtraction: boolean | undefined) => {
  const registry = AtomRegistry.make();
  const manager = CapabilityManager.make({ registry });
  manager.contribute({ module: 'test', interface: Capabilities.AtomRegistry, implementation: registry });
  if (entityExtraction !== undefined) {
    manager.contribute({
      module: 'test',
      interface: TranscriptionCapabilities.Settings,
      implementation: Atom.make<Settings.Settings>({ entityExtraction }),
    });
  }
  return manager;
};

const TestLayer = (entityExtraction: boolean | undefined = true) =>
  Layer.merge(
    TestDatabaseLayer({
      types: [
        Meeting.Meeting,
        Transcript.Transcript,
        Feed.Feed,
        Message.Message,
        Text.Text,
        Routine.Routine,
        Script.Script,
        Trigger.Trigger,
        Cursor.Cursor,
        Person.Person,
        Organization.Organization,
      ],
    }),
    Layer.sync(Capability.Service, () => makeCapabilities(entityExtraction)),
  );

const makeMeeting = Effect.gen(function* () {
  const feed = yield* Database.add(Feed.make());
  const transcript = yield* Database.add(Transcript.make(Ref.make(feed)));
  const meeting = yield* Database.add(
    Obj.make(Meeting.Meeting, {
      name: 'Standup',
      participants: [],
      transcript: Ref.make(transcript),
      notes: Ref.make(yield* Database.add(Text.make({ content: '' }))),
      summary: Ref.make(yield* Database.add(Text.make({ content: '' }))),
    }),
  );
  return { meeting, feed };
});

const routines = Database.query(Filter.type(Routine.Routine)).run;

describe('MeetingOperation.EnsureExtraction', () => {
  it.effect(
    "makes one routine on the meeting's transcript feed that runs its script on EDGE, and reuses it after",
    Effect.fnUntraced(function* ({ expect }) {
      const { meeting, feed } = yield* makeMeeting;
      const first = yield* ensureExtraction.handler({ meeting: Ref.make(meeting) });
      expect(first.created).toBe(true);

      const [routine] = yield* routines;
      expect(first.routine?.uri).toBe(Ref.make(routine).uri);
      expect(routine.pipeline).toBe(true);
      const runnable = Routine.runnableRef(routine);
      invariant(runnable);
      const script = yield* Database.load(runnable);
      invariant(Obj.instanceOf(Script.Script, script));
      expect((yield* Database.load(script.source)).content).toBe(ExtractionRoutine.ANNOTATE_NOUNS);

      const trigger = yield* Database.load(routine.triggers[0]);
      expect(trigger).toMatchObject({ enabled: true, remote: true, concurrency: 1 });
      expect(trigger.spec?.kind === 'feed' && trigger.spec.feed?.uri).toBe(Ref.make(feed).uri);
      expect(trigger.runnable?.uri).toBe(Ref.make(script).uri);
      // The script reads the transcript and its position: the routine's Cursor, made once the routine is saved.
      const { feed: feedInput, cursor } = trigger.input ?? {};
      expect(Ref.isRef(feedInput) && feedInput.uri).toBe(Ref.make(feed).uri);
      expect(Ref.isRef(cursor) && cursor.uri).toBe(routine.cursor?.uri);

      const second = yield* ensureExtraction.handler({ meeting: Ref.make(meeting) });
      expect(second).toEqual({ routine: first.routine, created: false });
      expect(yield* routines).toHaveLength(1);
    }, Effect.provide(TestLayer())),
  );

  it.effect(
    'makes one routine per meeting',
    Effect.fnUntraced(function* ({ expect }) {
      const { meeting: standup } = yield* makeMeeting;
      const { meeting: review } = yield* makeMeeting;
      yield* ensureExtraction.handler({ meeting: Ref.make(standup) });
      yield* ensureExtraction.handler({ meeting: Ref.make(review) });
      expect(yield* routines).toHaveLength(2);
      expect((yield* ExtractionRoutine.find(review))?.id).not.toBe((yield* ExtractionRoutine.find(standup))?.id);
    }, Effect.provide(TestLayer())),
  );

  it.effect(
    'is on when the transcription plugin is not loaded',
    Effect.fnUntraced(
      function* ({ expect }) {
        const { meeting } = yield* makeMeeting;
        const { created } = yield* ensureExtraction.handler({ meeting: Ref.make(meeting) });
        expect(created).toBe(true);
      },
      Effect.provide(TestLayer(undefined)),
    ),
  );

  it.effect(
    'makes none when entity extraction is turned off',
    Effect.fnUntraced(
      function* ({ expect }) {
        const { meeting } = yield* makeMeeting;
        const result = yield* ensureExtraction.handler({ meeting: Ref.make(meeting) });
        expect(result).toEqual({ created: false });
        expect(yield* routines).toHaveLength(0);
      },
      Effect.provide(TestLayer(false)),
    ),
  );

  it.effect(
    'keeps the oldest of two routines two devices made at once, and turns off the other',
    Effect.fnUntraced(function* ({ expect }) {
      const { meeting, feed } = yield* makeMeeting;
      const addRoutine = Effect.fnUntraced(function* () {
        const routine = yield* Database.add(ExtractionRoutine.make({ feed }));
        Obj.update(routine, (routine) => {
          Obj.getMeta(routine).keys.push({ source: ExtractionRoutine.ROUTINE_KEY_SOURCE, id: meeting.id });
        });
        return routine;
      });
      const made = [yield* addRoutine(), yield* addRoutine()].sort((left, right) =>
        left.id.localeCompare(right.id),
      );

      const { routine, created } = yield* ensureExtraction.handler({ meeting: Ref.make(meeting) });
      expect(created).toBe(false);
      expect(routine?.uri).toBe(Ref.make(made[0]).uri);
      const [kept, duplicate] = yield* Effect.forEach(made, (routine) => Database.load(routine.triggers[0]));
      expect(kept.enabled).toBe(true);
      expect(duplicate.enabled).toBe(false);
    }, Effect.provide(TestLayer())),
  );

  it.effect(
    "annotates a segment appended to the transcript, linking the person it names, with the trigger's input",
    Effect.fnUntraced(function* ({ expect }) {
      const omar = yield* Database.add(Obj.make(Person.Person, { fullName: 'Omar Haddad', preferredName: 'Omar' }));
      const { meeting, feed } = yield* makeMeeting;
      yield* ensureExtraction.handler({ meeting: Ref.make(meeting) });
      const routine = yield* ExtractionRoutine.find(meeting);
      invariant(routine);
      const started = new Date().toISOString();
      const segment = Message.make({
        sender: { name: 'Astrid Holm' },
        created: started,
        blocks: [{ _tag: 'transcript', started, text: 'Morning everyone. Omar, can you start with the cache engine?' }],
      });
      yield* Feed.append(feed, [segment]);
      yield* Database.flush({ indexes: true });

      // What EDGE runs when the feed trigger fires: the routine's script, given the feed and Cursor its trigger binds.
      invariant(routine.cursor);
      const result = yield* AnnotateNouns.handler({ feed: Ref.make(feed), cursor: routine.cursor });
      expect(result).toMatchObject({ read: 1, annotated: 1 });

      const annotations = (yield* Feed.query(feed, Filter.type(Message.Message)).run).flatMap(({ blocks }) =>
        blocks.filter((block) => block._tag === 'annotation'),
      );
      expect(annotations).toHaveLength(1);
      expect(annotations[0]).toMatchObject({ quote: 'Omar', message: { uri: Ref.make(segment).uri } });
      expect(annotations[0].reference?.uri).toBe(Ref.make(omar).uri);
    }, Effect.provide(TestLayer())),
  );
});
