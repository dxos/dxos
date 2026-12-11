//
// Copyright 2026 DXOS.org
//

/**
 * Entity extraction from a transcript, offline: no EDGE, no microphone and no model.
 *
 * The space is the Alien Labs template, so its people and organizations are there to link to, and its transcript
 * already holds a scripted standup. Annotate enables the Annotate nouns routine, which fires its script on each
 * transcript line: a pipeline that finds the proper nouns of each transcript block, looks each one up among the
 * space's people and organizations, and appends one message of `annotation` blocks to the same feed, each naming a
 * span of a transcript block and, when resolved, the object it names. The transcript article folds those
 * annotations into the text it shows: a resolved noun is an object link, drawn as a chip, and the rest are emphasized.
 * The right half shows the routine's runs.
 */

import { type Meta, type StoryObj } from '@storybook/react-vite';
import * as Effect from 'effect/Effect';
import React, { useCallback } from 'react';

import * as Capability from '@dxos/app-framework/Capability';
import * as Surface from '@dxos/app-framework/Surface';
import { withPluginManager } from '@dxos/app-framework/testing';
import * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import * as AppSpace from '@dxos/app-toolkit/AppSpace';
import * as AppSurface from '@dxos/app-toolkit/AppSurface';
import * as SampleSpace from '@dxos/app-toolkit/SampleSpace';
import { type Space } from '@dxos/client/echo';
import * as Routine from '@dxos/compute/Routine';
import * as Script from '@dxos/compute/Script';
import * as Trace from '@dxos/compute/Trace';
import * as Trigger from '@dxos/compute/Trigger';
import { Database, Feed, Filter, Obj, Query, Ref } from '@dxos/echo';
import { useObject, useQuery } from '@dxos/echo-react';
import { Cursor } from '@dxos/link';
import { log } from '@dxos/log';
import { ClientPlugin, initializeIdentity } from '@dxos/plugin-client/testing';
import * as FieldstoneSpace from '@dxos/plugin-debug/FieldstoneSpace';
import { PreviewPlugin } from '@dxos/plugin-preview/testing';
import * as RoutinePlugin from '@dxos/plugin-routine/RoutinePlugin';
import { translations as routineTranslations } from '@dxos/plugin-routine/translations';
import * as Wire from '@dxos/plugin-routine/Wire';
import * as ScriptPlugin from '@dxos/plugin-script/ScriptPlugin';
import * as CorePlugins from '@dxos/plugin-testing/CorePlugins';
import * as StorybookPlugin from '@dxos/plugin-testing/StorybookPlugin';
import * as TranscriptionPlugin from '@dxos/plugin-transcription/TranscriptionPlugin';
import { useSpaces } from '@dxos/react-client/echo';
import { translations as traceTranslations } from '@dxos/react-ui-trace/translations';
import * as Button from '@dxos/react-ui/Button';
import * as Layout from '@dxos/react-ui/Layout';
import { Loading, withLayout } from '@dxos/react-ui/testing';
import * as Toolbar from '@dxos/react-ui/Toolbar';
import { Message, Person, Transcript } from '@dxos/types';

import ANNOTATE_NOUNS_SOURCE from './entity-extraction/annotate-nouns.script.ts?raw';
import { ProcessTracePanel } from './ProcessTracePanel.tsx';

/** The script as a user would write it: the module's source without its license header. */
const ANNOTATE_NOUNS = ANNOTATE_NOUNS_SOURCE.replace(/^(\/\/.*\n|\/\*.*\*\/\n)+\n/, '');

const ROUTINE_NAME = 'Annotate nouns';

/**
 * An Alien Labs standup that names the template's people and organizations the way people talk: a first or last name,
 * part of a company's name or its initials, a possessive, no accents, and a misspelling or two.
 */
const STANDUP: readonly { speaker: string; text: string }[] = [
  { speaker: 'Astrid Holm', text: 'Morning everyone. Omar, can you start with the cache engine?' },
  {
    speaker: 'Omar Haddad',
    text: 'Sure. The key collision fix for Okapi is in review, and Andersen is testing it on their runners.',
  },
  {
    speaker: 'June Okonkwo',
    text: 'I met Stripe yesterday about the storage pricing. Lucia wants the plan before Friday.',
  },
  { speaker: 'Anika Rao', text: 'Cloudfare moved our R2 bucket without notice, so I paged Hanna Sato overnight.' },
  {
    speaker: 'Kofi Mensah',
    text: "Northpine's team asked for a Cairn demo next week. Ben Achterburg is doing the slides.",
  },
  { speaker: 'Astrid Holm', text: 'Thanks. Tomas, please sync with MHD on the dashboard, and loop in Haddad.' },
];

/** The story space's transcript, which the routine annotates. */
const useTranscript = (space?: Space) => useQuery(space?.db, Filter.type(Transcript.Transcript)).at(0);

const EntityExtractionView = () => {
  const [space] = useSpaces().filter((space) => space.properties.name === AppSpace.DEFAULT_SPACE_NAME);
  const transcript = useTranscript(space);
  const [routine] = useQuery(space?.db, Filter.type(Routine.Routine)).filter(
    (routine) => routine.name === ROUTINE_NAME,
  );
  // The template's people arrive after the transcript; annotating before them would link nothing.
  const templateReady = useQuery(space?.db, Filter.type(Person.Person)).length > 0;
  const [trigger, updateTrigger] = useObject(routine?.triggers[0]);
  const enabled = trigger?.enabled ?? false;
  const handleAnnotate = useCallback(
    () =>
      updateTrigger((trigger) => {
        trigger.enabled = true;
      }),
    [updateTrigger],
  );
  if (!space || !transcript || !routine) {
    return <Loading data={{ space: !!space, transcript: !!transcript, routine: !!routine }} />;
  }

  return (
    <div className='grid h-dvh w-dvw grid-cols-2 divide-x divide-separator'>
      <Layout.Flex column grow classNames='min-w-0'>
        <Toolbar.Root>
          <Button.Root
            icon='ph--sparkle--regular'
            label='Annotate'
            disabled={enabled || !templateReady || !trigger}
            data-testid='entity-extraction.annotate'
            onClick={handleAnnotate}
          />
          <Toolbar.Text>{routine.name}</Toolbar.Text>
        </Toolbar.Root>
        <Surface.Surface
          type={AppSurface.Article}
          data={{ subject: transcript, attendableId: Obj.getURI(transcript) }}
          limit={1}
        />
      </Layout.Flex>
      <div className='min-w-0'>
        <ProcessTracePanel space={space} />
      </div>
    </div>
  );
};

/**
 * An empty transcript, the enabled Annotate nouns routine over the transcript's feed with its position Cursor (as a
 * pipeline routine template leaves one), and then the Alien Labs template.
 */
const seedSpace = (space: Space) =>
  Effect.gen(function* () {
    const feed = space.db.add(Feed.make());
    space.db.add(Transcript.make(Ref.make(feed)));
    const start = Date.now();
    yield* Feed.append(
      feed,
      STANDUP.map(({ speaker, text }, index) => {
        const created = new Date(start + index * 1_500).toISOString();
        return Message.make({
          sender: { name: speaker },
          created,
          blocks: [{ _tag: 'transcript', started: created, text }],
        });
      }),
    ).pipe(Effect.provide(Database.layer(space.db)));
    // A subscription to the feed's messages, not `Trigger.specFeed`: the dispatcher wakes a feed trigger with a
    // cursor-only feed query, which does not refresh on append in the browser client.
    const routine = space.db.add(
      Wire.makeRoutine({
        name: ROUTINE_NAME,
        description: 'Annotates the proper nouns of each new transcript line, linking those the space knows.',
        pipeline: true,
        spec: { kind: 'runnable', runnable: Ref.make(Script.make({ name: ROUTINE_NAME, source: ANNOTATE_NOUNS })) },
        trigger: Trigger.make({
          // Annotate enables it; a subscription trigger then fires once for each message already in the feed.
          enabled: false,
          spec: Trigger.specSubscription(Query.select(Filter.type(Message.Message)).from(feed)),
          input: { feed: Ref.make(feed) },
          // Two runs at once would read the same new items from the same position.
          concurrency: 1,
        }),
      }),
    );
    // The routine's position, as `Wire.ensurePipelineCursor` makes one for a feed trigger.
    const cursor = space.db.add(Cursor.makeFeed({ source: Ref.make(feed), target: Ref.make(routine) }));
    Obj.update(routine, (routine) => {
      routine.cursor = Ref.make(cursor);
    });
    const trigger = yield* Effect.promise(() => routine.triggers[0].load());
    Obj.update(trigger, (trigger) => {
      trigger.input = { ...trigger.input, cursor: Ref.make(cursor) };
    });
    yield* Effect.promise(() => space.db.flush({ indexes: true }));
    // Last, because it is the slow part and the view needs only the transcript and routine to render.
    yield* SampleSpace.applyTo(FieldstoneSpace.make(), space);
  });

const meta = {
  title: 'plugins/plugin-meeting/stories/EntityExtraction',
  render: () => <EntityExtractionView />,
  decorators: [
    withLayout({ layout: 'fullscreen' }),
    withPluginManager({
      // The trace panel's and the routine's labels; Composer gets the former from the assistant plugin.
      capabilities: [
        Capability.contribute(AppCapabilities.Translations, traceTranslations),
        Capability.contribute(AppCapabilities.Translations, routineTranslations),
      ],
      plugins: [
        ...CorePlugins.make(),
        ClientPlugin.make({
          types: [
            ...FieldstoneSpace.make().schemas,
            Cursor.Cursor,
            Feed.Feed,
            Message.Message,
            Routine.Routine,
            Script.Script,
            Trace.Message,
            Transcript.Transcript,
            Trigger.Trigger,
          ],
          onClientInitialized: ({ client }) =>
            Effect.gen(function* () {
              // The default space, since the preview popover resolves links there when no layout names a workspace.
              const { defaultSpace: space } = yield* initializeIdentity(client);
              yield* seedSpace(space).pipe(
                // A failed seed leaves the view loading or Play disabled; the cause is in the console.
                Effect.catchCause((cause) => Effect.sync(() => log.error('seeding failed', { cause }))),
              );
            }).pipe(Effect.orDie),
        }),
        StorybookPlugin.make({}),
        // Runs the routine's script in this page, as the app does when EDGE does not host it.
        ScriptPlugin.make(),
        RoutinePlugin.make(),
        TranscriptionPlugin.make(),
        PreviewPlugin.make(),
      ],
    }),
  ],
  parameters: {
    layout: 'fullscreen',
  },
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {
  name: 'Entity extraction',
};
