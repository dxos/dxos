//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';

import * as Script from '@dxos/compute/Script';
import { Database, Ref } from '@dxos/echo';
import { BaseError } from '@dxos/errors';
import type * as RoutineCapabilities from '@dxos/plugin-routine/RoutineCapabilities';
import * as Wire from '@dxos/plugin-routine/Wire';
import { Outline } from '@dxos/types';

import { Meeting } from '#types';

import * as ExtractionRoutine from './ExtractionRoutine.ts';

class MeetingTemplateError extends BaseError.extend('MeetingTemplateError', 'The routine needs a meeting.') {}

const MeetingInput = Schema.Struct({ meeting: Ref.Ref(Meeting.Meeting).annotate({ title: 'Meeting' }) });

const OutlineInput = Schema.Struct({
  meeting: Ref.Ref(Meeting.Meeting).annotate({ title: 'Meeting' }),
  outline: Schema.optional(
    Ref.Ref(Outline.Outline).annotate({
      title: 'Outline',
      description: 'Where the summary is kept; a new outline when none is chosen.',
    }),
  ),
  strategy: Schema.optional(
    Schema.Literals(['rewrite', 'edit']).annotate({
      title: 'Strategy',
      description: 'Rewrite the whole outline each time (the default), or edit it in place.',
    }),
  ),
});

/** The chosen outline, or a new one the create flow saves with the routine, and how it is kept. */
const outlineInput = Effect.fnUntraced(function* (meeting: Meeting.Meeting, input: typeof OutlineInput.Type) {
  const outline = input.outline
    ? yield* Database.resolve(input.outline, Outline.Outline)
    : Outline.make({ name: `${meeting.name ?? 'Meeting'} summary` });
  return { outline: Ref.make(outline), ...(input.strategy && { strategy: input.strategy }) };
});

type MeetingTemplateOptions = {
  readonly id: string;
  readonly label: string;
  readonly icon: string;
  readonly description: string;
  readonly source: string;
  readonly summarizes: boolean;
};

/**
 * A routine template that scaffolds one of the meeting scripts over a meeting's transcript. The routine starts
 * disabled, as Create pipeline leaves one, so the user turns it on once they have looked at it.
 */
const makeTemplate = ({
  id,
  label,
  icon,
  description,
  source,
  summarizes,
}: MeetingTemplateOptions): RoutineCapabilities.Template => ({
  id,
  label,
  icon,
  inputSchema: summarizes ? OutlineInput : MeetingInput,
  scaffold: ({ name, input }) =>
    Effect.gen(function* () {
      if (!Ref.isRef(input?.meeting)) {
        return yield* Effect.fail(new MeetingTemplateError());
      }
      const meeting = yield* Database.resolve(input.meeting, Meeting.Meeting);
      const transcript = yield* Database.load(meeting.transcript);
      const feed = yield* Database.load(transcript.feed);
      const routineName = name ?? `${label} — ${meeting.name ?? 'Meeting'}`;
      return Wire.makePipelineRoutine({
        name: routineName,
        description,
        script: Script.make({ name: routineName, source }),
        feed,
        input: { feed: Ref.make(feed), ...(summarizes && (yield* outlineInput(meeting, input))) },
      });
    }),
});

/** One template per meeting script. */
export const meetingTemplates: readonly RoutineCapabilities.Template[] = [
  makeTemplate({
    id: 'org.dxos.routine.annotateMeeting',
    label: 'Annotate meeting names',
    icon: 'ph--link--regular',
    description: 'Links the people, companies and documents each new transcript line names.',
    source: ExtractionRoutine.ANNOTATE_NOUNS,
    summarizes: false,
  }),
  makeTemplate({
    id: 'org.dxos.routine.summarizeMeeting',
    label: 'Summarize meeting',
    icon: 'ph--tree-structure--regular',
    description: 'Keeps an outline of the meeting up to date with its transcript while people speak.',
    source: ExtractionRoutine.SUMMARIZE_MEETING,
    summarizes: true,
  }),
  makeTemplate({
    id: 'org.dxos.routine.meetingNotes',
    label: 'Meeting notes',
    icon: 'ph--notepad--regular',
    description:
      'Links the names each new transcript line says, and keeps an outline of the meeting up to date with it.',
    source: ExtractionRoutine.MEETING_NOTES,
    summarizes: true,
  }),
];
