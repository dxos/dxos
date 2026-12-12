//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import type * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import * as SampleSpace from '@dxos/app-toolkit/SampleSpace';
import { Database, Feed, Obj, Ref } from '@dxos/echo';
import * as Meeting from '@dxos/plugin-meeting/Meeting';
import { Text } from '@dxos/schema';
import { Transcript } from '@dxos/types';

import { MEETING_NAME } from '../script.ts';
import { ANNOTATE_NOUNS_SCHEMAS, addAnnotateNouns } from '../seed.ts';

export const TEMPLATE_ID = 'com.example.template.meetingSpeakers';

/** The meeting the call is for, with an empty transcript, and the routine that annotates its lines. */
const Call = SampleSpace.partial('speakersCall', {
  schemas: [...ANNOTATE_NOUNS_SCHEMAS, Feed.Feed, Meeting.Meeting, Text.Text, Transcript.Transcript],
  run: () =>
    Effect.gen(function* () {
      const feed = yield* Database.add(Feed.make());
      const transcript = yield* Database.add(Transcript.make(Ref.make(feed)));
      const meeting = yield* Database.add(
        Obj.make(Meeting.Meeting, {
          name: MEETING_NAME,
          participants: [],
          transcript: Ref.make(transcript),
          notes: Ref.make(Text.make()),
          summary: Ref.make(Text.make()),
        }),
      );
      yield* SampleSpace.collection(MEETING_NAME, [Ref.make(meeting)]);
      yield* addAnnotateNouns(feed);
    }),
});

/**
 * A space that holds only the meeting and its routine: each speaker's peer replicates the whole space before it may
 * join the call, and the story shows nothing else of it.
 */
export const makeTemplate = (): AppCapabilities.SpaceTemplate =>
  SampleSpace.makeTemplate({
    id: TEMPLATE_ID,
    definition: SampleSpace.make({
      space: { name: 'Revenue call' },
      partials: { speakersCall: Call },
      build: (partials) => partials.speakersCall(),
    }),
  });
