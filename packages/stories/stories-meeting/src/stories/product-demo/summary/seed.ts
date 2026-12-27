//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import type * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import * as SampleSpace from '@dxos/app-toolkit/SampleSpace';
import { Database, Feed, Obj, Ref } from '@dxos/echo';
import * as FieldstoneSpace from '@dxos/plugin-debug/FieldstoneSpace';
import * as ExtractionRoutine from '@dxos/plugin-meeting/ExtractionRoutine';
import * as Meeting from '@dxos/plugin-meeting/Meeting';
import { Text } from '@dxos/schema';
import { Outline, Transcript } from '@dxos/types';

import { ANNOTATE_NOUNS_SCHEMAS, addMeetingRoutine } from '../seed.ts';
import { MEETING_NAME } from './script.ts';

/** How the outline is kept: written whole each time, or edited in place. */
export type Strategy = 'rewrite' | 'edit';

export type SummaryOptions = {
  readonly strategy: Strategy;
  /** Whether the routine also links the names in the transcript: the script that does both, or the summary alone. */
  readonly names: boolean;
};

export const templateId = ({ strategy, names }: SummaryOptions): string =>
  `com.example.template.meetingSummary.${strategy}${names ? '' : '.only'}`;

/** The meeting the call is for, its empty outline, and the routine that keeps the outline. */
const makeCall = ({ strategy, names }: SummaryOptions) =>
  SampleSpace.partial('summaryCall', {
    schemas: [...ANNOTATE_NOUNS_SCHEMAS, Feed.Feed, Meeting.Meeting, Outline.Outline, Text.Text, Transcript.Transcript],
    run: () =>
      Effect.gen(function* () {
        const feed = yield* Database.add(Feed.make());
        const transcript = yield* Database.add(Transcript.make(Ref.make(feed)));
        const outline = yield* Database.add(Outline.make({ name: `${MEETING_NAME}: summary` }));
        const meeting = yield* Database.add(
          Obj.make(Meeting.Meeting, {
            name: MEETING_NAME,
            participants: [],
            transcript: Ref.make(transcript),
            notes: Ref.make(Text.make()),
            summary: Ref.make(Text.make()),
            attachments: [Ref.make(outline)],
          }),
        );
        yield* SampleSpace.collection(MEETING_NAME, [Ref.make(meeting), Ref.make(outline)]);
        yield* addMeetingRoutine({
          feed,
          name: names ? 'Meeting notes' : 'Summarize meeting',
          description: 'Keeps an outline of the meeting up to date with its transcript while people speak.',
          source: names ? ExtractionRoutine.MEETING_NOTES : ExtractionRoutine.SUMMARIZE_MEETING,
          input: { outline: Ref.make(outline), strategy },
        });
      }),
  });

/** Alien Labs, whose people, customers and documents the call names, with the meeting on top. */
export const makeTemplate = (options: SummaryOptions): AppCapabilities.SpaceTemplate => {
  const base = FieldstoneSpace.make();
  return SampleSpace.makeTemplate({
    id: templateId(options),
    definition: SampleSpace.make({
      space: base.space,
      reference: base.reference,
      partials: { ...base.partials, summaryCall: makeCall(options) },
      build: (partials) =>
        Effect.gen(function* () {
          const result = yield* base.build(partials);
          yield* partials.summaryCall();
          return result;
        }),
    }),
  });
};
