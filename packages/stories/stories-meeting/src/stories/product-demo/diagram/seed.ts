//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import type * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import * as SampleSpace from '@dxos/app-toolkit/SampleSpace';
import { Database, Feed, Obj, Ref } from '@dxos/echo';
import * as ArchitectureSpace from '@dxos/plugin-debug/ArchitectureSpace';
import * as Meeting from '@dxos/plugin-meeting/Meeting';
import { Text } from '@dxos/schema';
import { Transcript } from '@dxos/types';

import { MEETING_NAME } from '../script.ts';
import { ANNOTATE_NOUNS_SCHEMAS, addAnnotateNouns } from '../seed.ts';

export const TEMPLATE_ID = 'com.example.template.meetingDemo.diagram';

/**
 * What the story adds to the DXOS Architecture space: the meeting the call happens in, with an empty transcript, and
 * the routine that annotates its lines, linking the documents and drawings the space holds.
 */
const Call: SampleSpace.Partial<void> = SampleSpace.partial('meetingDemoDiagram', {
  schemas: [...ANNOTATE_NOUNS_SCHEMAS, Feed.Feed, Meeting.Meeting, Text.Text, Transcript.Transcript],
  run: () =>
    Effect.gen(function* () {
      const feed = yield* Database.add(Feed.make());
      const transcript = yield* Database.add(Transcript.make(Ref.make(feed)));
      const meeting = yield* Database.add(
        Obj.make(Meeting.Meeting, {
          // The harness finds the call's meeting by this name.
          name: MEETING_NAME,
          participants: [],
          transcript: Ref.make(transcript),
          notes: Ref.make(Text.make()),
          summary: Ref.make(Text.make()),
        }),
      );
      yield* SampleSpace.collection('Meetings', [Ref.make(meeting)]);
      yield* addAnnotateNouns(feed);
    }),
});

/** The DXOS Architecture sample space (plugin-debug), with the meeting on top. */
const makeDefinition = () => {
  const base = ArchitectureSpace.make();
  return SampleSpace.make({
    space: base.space,
    reference: base.reference,
    partials: { ...base.partials, meetingDemoDiagram: Call },
    build: (partials) =>
      Effect.gen(function* () {
        const result = yield* base.build(partials);
        yield* partials.meetingDemoDiagram();
        return result;
      }),
  });
};

export const makeTemplate = (): AppCapabilities.SpaceTemplate =>
  SampleSpace.makeTemplate({ id: TEMPLATE_ID, definition: makeDefinition() });
