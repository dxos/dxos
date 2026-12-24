//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Effect from 'effect/Effect';

import * as Routine from '@dxos/compute/Routine';
import * as Script from '@dxos/compute/Script';
import * as Trigger from '@dxos/compute/Trigger';
import { Database, type Feed, Obj, Ref } from '@dxos/echo';
import * as Wire from '@dxos/plugin-routine/Wire';

import { type Meeting } from '#types';

import ANNOTATE_NOUNS_SOURCE from './annotate-nouns.script.ts?raw';
import MEETING_NOTES_SOURCE from './meeting-notes.script.ts?raw';
import * as MeetingRoutine from './meeting-routine.ts';
import SUMMARIZE_MEETING_SOURCE from './summarize-meeting.script.ts?raw';

/** The script as a user would write it: the module's source without its license header. */
const withoutHeader = (source: string) => source.replace(/^(\/\/.*\n|\/\*.*\*\/\n)+\n/, '');

/** Links the names each new transcript line says. */
export const ANNOTATE_NOUNS = withoutHeader(ANNOTATE_NOUNS_SOURCE);

/** Keeps an outline of the meeting up to date with its transcript. */
export const SUMMARIZE_MEETING = withoutHeader(SUMMARIZE_MEETING_SOURCE);

/** Both: links the names, then brings the outline up to date. */
export const MEETING_NOTES = withoutHeader(MEETING_NOTES_SOURCE);

/** The routine's name, and its script's. */
export const ROUTINE_NAME = 'Annotate nouns';

/** The foreign-key source of a meeting's entity extraction routine; its id is the meeting's object id. */
export const ROUTINE_KEY_SOURCE = 'org.dxos.plugin.meeting.extraction';

const routineKey = (meeting: Meeting.Meeting) => ({ source: ROUTINE_KEY_SOURCE, id: meeting.id });

/**
 * A routine that annotates the proper nouns of each line the transcript `feed` receives, linking those the space knows.
 * Its feed trigger runs the script on EDGE, so it annotates whichever host writes the transcript.
 */
export const make = ({ feed, meeting }: { feed: Feed.Feed; meeting?: Meeting.Meeting }): Routine.Routine =>
  Wire.makeRoutine({
    ...(meeting && { [Obj.Meta]: { keys: [routineKey(meeting)] } }),
    name: ROUTINE_NAME,
    description: 'Annotates the proper nouns of each new transcript line, linking those the space knows.',
    pipeline: true,
    spec: { kind: 'runnable', runnable: Ref.make(Script.make({ name: ROUTINE_NAME, source: ANNOTATE_NOUNS })) },
    trigger: Trigger.make({
      enabled: true,
      remote: true,
      spec: Trigger.specFeed(feed, { batchSize: Trigger.MAX_FEED_BATCH_SIZE }),
      input: { feed: Ref.make(feed) },
      // Two runs at once would read the same new items from the same position.
      concurrency: 1,
    }),
  });

/** The meeting's entity extraction routine, the oldest if more than one was made. */
export const find = (meeting: Meeting.Meeting) => MeetingRoutine.find(routineKey(meeting));

/** The meeting's entity extraction routine, made in the meeting's space the first time it is asked for. */
export const ensure = (meeting: Meeting.Meeting) =>
  MeetingRoutine.ensure(
    routineKey(meeting),
    Effect.gen(function* () {
      const transcript = yield* Database.load(meeting.transcript);
      const feed = yield* Database.load(transcript.feed);
      return make({ feed, meeting });
    }),
  );
