//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Effect from 'effect/Effect';

import * as Script from '@dxos/compute/Script';
import * as Trigger from '@dxos/compute/Trigger';
import { Database, Obj, Ref } from '@dxos/echo';
import * as Wire from '@dxos/plugin-routine/Wire';
import { Outline } from '@dxos/types';

import { type Meeting } from '#types';

import * as ExtractionRoutine from './ExtractionRoutine.ts';
import * as MeetingRoutine from './meeting-routine.ts';

/** The routine's name, and its script's. */
export const ROUTINE_NAME = 'Summarize meeting';

/** The foreign-key source of a meeting's summary routine; its id is the meeting's object id. */
export const ROUTINE_KEY_SOURCE = 'org.dxos.plugin.meeting.summary';

const routineKey = (meeting: Meeting.Meeting) => ({ source: ROUTINE_KEY_SOURCE, id: meeting.id });

/**
 * The outline over the meeting's own `summary` document, so what the routine writes is what the Summary tab shows. It
 * is an attachment of the meeting, and goes with it.
 */
const ensureOutline = Effect.fnUntraced(function* (meeting: Meeting.Meeting) {
  const summary = yield* Database.load(meeting.summary);
  const attachments = yield* Effect.forEach(meeting.attachments ?? [], (ref) => Database.load(ref).pipe(Effect.option));
  for (const attachment of attachments) {
    if (attachment._tag === 'Some' && Obj.instanceOf(Outline.Outline, attachment.value)) {
      if ((yield* Database.load(attachment.value.content)).id === summary.id) {
        return attachment.value;
      }
    }
  }

  const outline = yield* Database.add(
    Obj.make(Outline.Outline, {
      [Obj.Parent]: meeting,
      name: `${meeting.name ?? 'Meeting'} summary`,
      content: Ref.make(summary),
    }),
  );
  Obj.update(meeting, (meeting) => {
    if (meeting.attachments) {
      meeting.attachments.push(Ref.make(outline));
    } else {
      meeting.attachments = [Ref.make(outline)];
    }
  });
  return outline;
});

/** The meeting's summary routine, the oldest if more than one was made. */
export const find = (meeting: Meeting.Meeting) => MeetingRoutine.find(routineKey(meeting));

/** The routine that keeps the meeting's summary up to date, made the first time it is asked for. */
export const ensure = (meeting: Meeting.Meeting) =>
  MeetingRoutine.ensure(
    routineKey(meeting),
    Effect.gen(function* () {
      const transcript = yield* Database.load(meeting.transcript);
      const feed = yield* Database.load(transcript.feed);
      const outline = yield* ensureOutline(meeting);
      return Wire.makeRoutine({
        [Obj.Meta]: { keys: [routineKey(meeting)] },
        name: ROUTINE_NAME,
        description: 'Keeps the summary of the meeting up to date with its transcript while people speak.',
        pipeline: true,
        spec: {
          kind: 'runnable',
          runnable: Ref.make(Script.make({ name: ROUTINE_NAME, source: ExtractionRoutine.SUMMARIZE_MEETING })),
        },
        trigger: Trigger.make({
          enabled: true,
          remote: true,
          spec: Trigger.specFeed(feed, { batchSize: Trigger.MAX_FEED_BATCH_SIZE }),
          input: { feed: Ref.make(feed), outline: Ref.make(outline) },
          // Two runs at once would read the same new items from the same position.
          concurrency: 1,
        }),
      });
    }),
  );
