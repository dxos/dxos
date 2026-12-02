//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import * as Routine from '@dxos/compute/Routine';
import * as Script from '@dxos/compute/Script';
import * as Trigger from '@dxos/compute/Trigger';
import { Feed, Tag, View } from '@dxos/echo';
import * as BrainPlugin from '@dxos/plugin-brain/BrainPlugin';
import * as Mailbox from '@dxos/plugin-inbox/Mailbox';
import * as Markdown from '@dxos/plugin-markdown/Markdown';
import * as RoutinePlugin from '@dxos/plugin-routine/RoutinePlugin';
import { translations as routineTranslations } from '@dxos/plugin-routine/translations';
import * as ScriptPlugin from '@dxos/plugin-script/ScriptPlugin';
import { translations as scriptTranslations } from '@dxos/plugin-script/translations';
import { SpacePlugin } from '@dxos/plugin-space/testing';
import * as TablePlugin from '@dxos/plugin-table/TablePlugin';
import { translations as tableTranslations } from '@dxos/plugin-table/translations';
import { translations as formTranslations } from '@dxos/react-ui-form/translations';
import { Table } from '@dxos/react-ui-table/types';
import { TagIndex, Text } from '@dxos/schema';
import * as Cell from '@dxos/storybook-testing/Cell';
import * as ModuleContainer from '@dxos/storybook-testing/ModuleContainer';
import * as ModuleSurfacesPlugin from '@dxos/storybook-testing/ModuleSurfacesPlugin';
import * as StoryHarness from '@dxos/storybook-testing/StoryHarness';
import { Message, Organization, Person, TaskSet } from '@dxos/types';

import { seed } from '../generators/index.ts';
import { seedTally } from '../generators/tally.ts';
import { StoryRole, SupportProvider, moduleSurfaces } from '../modules/index.ts';

const DefaultStory = () => (
  <SupportProvider pipeline={false}>
    <ModuleContainer.Root columns='1fr_1fr_1fr' />
  </SupportProvider>
);

/**
 * The harness for both variants: the support mailbox and its generators, the Senders table and the script; `routine`
 * says whether the routine that runs it on new mail is there from the start or left to the viewer to add.
 */
const decorators = ({ routine: withRoutine }: { routine: boolean }) =>
  StoryHarness.decorators({
    types: [
      Feed.Feed,
      Mailbox.Mailbox,
      Markdown.Document,
      Message.Message,
      Organization.Organization,
      Person.Person,
      Routine.Routine,
      Script.Script,
      Table.Table,
      Tag.Tag,
      TagIndex.TagIndex,
      TaskSet.TaskSet,
      Text.Text,
      Trigger.Trigger,
      View.View,
    ],
    plugins: [
      SpacePlugin.make({}),
      // The provider reads the space's memory, which this plugin owns.
      BrainPlugin.make(),
      // Runs the feed trigger: the per-space dispatcher and the process manager it spawns the script in.
      RoutinePlugin.make(),
      // Runs the script, just in time, in this page; and its article shows the source.
      ScriptPlugin.make(),
      TablePlugin.make(),
      ModuleSurfacesPlugin.make('org.dxos.stories.support.modules', moduleSurfaces),
    ],
    onInit: async ({ space }) => {
      const { mailbox } = await seed(space.db);
      const feed = await mailbox.feed.load();
      const { table, script, routine } = await seedTally(space.db, feed, { routine: withRoutine });
      return [
        [StoryRole.Messages, routine ? Cell.article(routine) : StoryRole.Routines],
        [Cell.article(script)],
        [Cell.article(table)],
      ];
    },
  });

const meta = {
  title: 'stories/stories-support/SenderTally',
  render: DefaultStory,
  parameters: {
    layout: 'fullscreen',
    controls: { disable: true },
    translations: [...routineTranslations, ...scriptTranslations, ...tableTranslations, ...formTranslations],
  },
} satisfies Meta<typeof DefaultStory>;

export default meta;

type Story = StoryObj<typeof meta>;

/**
 * The same support inbox, automated with a script instead of a pipeline: feed → trigger → script → table.
 *
 * The "Tally senders on new mail" routine has one trigger on the Support mailbox's feed (a subscription to its
 * messages: a feed trigger needs EDGE to sequence the feed, which a story has none of). Its target is the "Tally
 * senders" `Script` object itself — a script is an operation, so no deployed function stands between them. Each
 * message fires the trigger, the script runs here in the page, and recounts every sender into the Senders table.
 *
 * 1. Send the next message: Ada's row appears in Senders with one message.
 * 2. Start the generators: rows appear and their counts climb as each message lands.
 */
export const Default: Story = { decorators: decorators({ routine: true }) };

const TIMEOUT = { timeout: 60_000 };

/** The trigger fires the script on each new message, and the script fills the table. */
export const Flow: Story = {
  decorators: decorators({ routine: true }),
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);
    const send = async () => userEvent.click(await canvas.findByTestId('support.step', {}, TIMEOUT));
    const grid = () => canvasElement.querySelector('.dx-grid')?.textContent ?? '';

    await step('A new message fires the trigger, and the script adds its sender to the table', async () => {
      await send();
      await waitFor(() => expect(grid()).toContain('Ada'), TIMEOUT);
    });

    await step('The next message, from someone else, adds a second row', async () => {
      await send();
      await waitFor(() => expect(grid()).toContain('Chen'), TIMEOUT);
    });
  },
};

/**
 * The Composer demo's order, here: the script exists before anything runs it.
 *
 * 1. Send a few messages: nothing happens, since no routine watches the mailbox yet.
 * 2. Click Run once in the script's toolbar: it tallies the messages so far into the Senders table.
 * 3. Click "Run the script on new mail": the `AutomateScript` operation the assistant calls adds a routine whose
 *    trigger, a subscription to the mailbox feed, fires the Script.
 * 4. Send more messages: each one updates the table with no one clicking Run once.
 */
export const RunOnNewMail: Story = { decorators: decorators({ routine: false }) };
