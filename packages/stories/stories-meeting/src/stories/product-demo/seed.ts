//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import type * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import * as SampleSpace from '@dxos/app-toolkit/SampleSpace';
import * as Project from '@dxos/compute/Project';
import * as Routine from '@dxos/compute/Routine';
import * as Script from '@dxos/compute/Script';
import * as Trigger from '@dxos/compute/Trigger';
import { Database, Feed, Filter, Obj, Query, Ref } from '@dxos/echo';
import { Cursor } from '@dxos/link';
import * as FieldstoneSpace from '@dxos/plugin-debug/FieldstoneSpace';
import * as SystemTags from '@dxos/plugin-inbox/SystemTags';
import * as ExtractionRoutine from '@dxos/plugin-meeting/ExtractionRoutine';
import * as Meeting from '@dxos/plugin-meeting/Meeting';
import * as Wire from '@dxos/plugin-routine/Wire';
import { Text } from '@dxos/schema';
import { Message, TaskSet, Transcript } from '@dxos/types';

import { MAILBOX_SENDER, MEETING_NAME, MONTHS, PROJECT_NAME, SALES, usd } from './script.ts';

export const ROUTINE_NAME = ExtractionRoutine.ROUTINE_NAME;

export const TEMPLATE_ID = 'com.example.template.meetingDemo';

/** The types {@link addMeetingRoutine} writes, for the partial that calls it. */
export const ANNOTATE_NOUNS_SCHEMAS = [
  Cursor.Cursor,
  Routine.Routine,
  Script.Script,
  Transcript.TranscriptEntry,
  Trigger.Trigger,
];

/** Adds a routine that runs a meeting script over the transcript `feed` as its lines land, as a user would set it up. */
export const addMeetingRoutine = Effect.fnUntraced(function* ({
  feed,
  name,
  description,
  source,
  input,
}: {
  feed: Feed.Feed;
  name: string;
  description: string;
  source: string;
  /** What the script takes beside the feed and its position. */
  input?: Record<string, unknown>;
}) {
  // A subscription to the feed's entries, not `Trigger.specFeed`: the dispatcher wakes a feed trigger with a
  // cursor-only feed query, which does not refresh on append in the browser client.
  const routine = yield* Database.add(
    Wire.makeRoutine({
      name,
      description,
      pipeline: true,
      spec: { kind: 'runnable', runnable: Ref.make(Script.make({ name, source })) },
      trigger: Trigger.make({
        enabled: true,
        spec: Trigger.specSubscription(Query.select(Filter.type(Transcript.TranscriptEntry)).from(feed)),
        input: { feed: Ref.make(feed), ...input },
        // Two runs at once would read the same new items from the same position.
        concurrency: 1,
      }),
    }),
  );
  // The routine's position, as `Wire.ensurePipelineCursor` makes one for a feed trigger.
  const cursor = yield* Database.add(Cursor.makeFeed({ source: Ref.make(feed), target: Ref.make(routine) }));
  Obj.update(routine, (routine) => {
    routine.cursor = Ref.make(cursor);
  });
  const trigger = yield* Effect.promise(() => routine.triggers[0].load());
  Obj.update(trigger, (trigger) => {
    trigger.input = { ...trigger.input, cursor: Ref.make(cursor) };
  });
});

/** Adds the routine that annotates each line of the transcript `feed` as it lands. */
export const addAnnotateNouns = (feed: Feed.Feed) =>
  addMeetingRoutine({
    feed,
    name: ROUTINE_NAME,
    description: 'Annotates the proper nouns of each new transcript line, linking those the space knows.',
    source: ExtractionRoutine.ANNOTATE_NOUNS,
  });

/** Days before the template's reference date (14 October) that each month's receipts arrived. */
const RECEIPT_DAYS_AGO = [75, 44, 14] as const;

type Base = Effect.Success<ReturnType<ReturnType<typeof FieldstoneSpace.make>['build']>>;

/**
 * What the demo adds to Alien Labs: a quarter of Stripe receipts in Astrid's inbox, the project Kai files its work
 * under, the meeting with an empty transcript, and the routine that annotates each transcript line as it lands.
 */
const Demo: SampleSpace.Partial<void, { readonly base: Base }> = SampleSpace.partial('meetingDemo', {
  schemas: [
    Cursor.Cursor,
    Feed.Feed,
    Meeting.Meeting,
    Message.Message,
    Project.Project,
    Routine.Routine,
    Script.Script,
    TaskSet.TaskSet,
    Text.Text,
    Transcript.Transcript,
    Transcript.TranscriptEntry,
    Trigger.Trigger,
  ],
  run: ({ base }) =>
    Effect.gen(function* () {
      const clock = yield* SampleSpace.Clock;
      const { mailbox } = base.inboxCrm;
      const mailboxFeed = mailbox.feed.target;
      const index = mailbox.tags.target;
      if (!mailboxFeed || !index) {
        return yield* Effect.fail(new SampleSpace.SampleSpaceError({ context: { reason: 'mailbox-incomplete' } }));
      }

      const receipts = SALES.flatMap(({ customer, plan, monthly }) =>
        monthly.flatMap((amount, month) => {
          if (amount === 0) {
            return [];
          }
          const subject = `Payment received from ${customer}: ${usd(amount)}`;
          const threadId = `thread-receipt-${customer}-${month}`.toLowerCase().replace(/[^a-z0-9]+/g, '-');
          return [
            Message.make({
              created: clock.daysAgo(RECEIPT_DAYS_AGO[month], 8),
              sender: { role: 'user', ...MAILBOX_SENDER },
              blocks: [
                {
                  _tag: 'text',
                  text: [
                    `${customer} paid invoice ${customer.slice(0, 3).toUpperCase()}-2026-0${month + 7}.`,
                    '',
                    `Amount: ${usd(amount)}`,
                    `Period: ${MONTHS[month]} 2026`,
                    `Plan: Cairn ${plan}`,
                    '',
                    'The payout reaches your bank account in two business days.',
                  ].join('\n'),
                },
              ],
              threadId,
              properties: { subject, threadId },
            }),
          ];
        }),
      );
      yield* SampleSpace.tagBatch(
        receipts.flatMap((message) => ['inbox', 'updates'].map((key) => ({ object: message, key }))),
        { index, resolve: (db, key) => SystemTags.findOrCreateSystemTag(db, key as SystemTags.SystemTagId) },
      );
      yield* SampleSpace.appendToFeed(mailboxFeed, receipts);

      const project = yield* Database.add(Project.make({ name: PROJECT_NAME }));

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
      yield* SampleSpace.collection(PROJECT_NAME, [Ref.make(meeting), Ref.make(project)]);

      yield* addAnnotateNouns(feed);
    }),
});

/** Alien Labs, with what the meeting demo needs on top. */
const makeDefinition = () => {
  const base = FieldstoneSpace.make();
  return SampleSpace.make({
    space: base.space,
    reference: base.reference,
    partials: { ...base.partials, meetingDemo: Demo },
    build: (partials) =>
      Effect.gen(function* () {
        const result = yield* base.build(partials);
        yield* partials.meetingDemo({ base: result });
        return result;
      }),
  });
};

export const makeTemplate = (): AppCapabilities.SpaceTemplate =>
  SampleSpace.makeTemplate({ id: TEMPLATE_ID, definition: makeDefinition() });
