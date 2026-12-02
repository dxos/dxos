//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import * as Routine from '@dxos/compute/Routine';
import * as Script from '@dxos/compute/Script';
import * as Trigger from '@dxos/compute/Trigger';
import { type Database, Feed, Filter, Ref, Tag } from '@dxos/echo';
import * as AssistantSkill from '@dxos/plugin-assistant/AssistantSkill';
import * as BrainPlugin from '@dxos/plugin-brain/BrainPlugin';
import * as Mailbox from '@dxos/plugin-inbox/Mailbox';
import { translations as routineTranslations } from '@dxos/plugin-routine/translations';
import * as ScriptPlugin from '@dxos/plugin-script/ScriptPlugin';
import * as ScriptSkill from '@dxos/plugin-script/ScriptSkill';
import { translations as scriptTranslations } from '@dxos/plugin-script/translations';
import * as Sheet from '@dxos/plugin-sheet/Sheet';
import * as SheetPlugin from '@dxos/plugin-sheet/SheetPlugin';
import { translations as sheetTranslations } from '@dxos/plugin-sheet/translations';
import { SpacePlugin } from '@dxos/plugin-space/testing';
import { translations as formTranslations } from '@dxos/react-ui-form/translations';
import { TagIndex } from '@dxos/schema';
import { SupportProvider, SupportRole, seed, moduleSurfaces as supportSurfaces } from '@dxos/stories-support/testing';
import * as Cell from '@dxos/storybook-testing/Cell';
import * as ModuleContainer from '@dxos/storybook-testing/ModuleContainer';
import * as ModuleSurfacesPlugin from '@dxos/storybook-testing/ModuleSurfacesPlugin';
import { Message, Organization, Person } from '@dxos/types';

import { StoryRole } from '../../modules/index.ts';
import { config, createDecorators, storyParameters, submitPrompt } from '../../testing/index.ts';

const PROMPT = 'Write a script that counts the emails from each sender into the Email counts sheet, and run it.';

/** Messages the generators send before the prompt, so the first run has mail from several senders to count. */
const INITIAL_MESSAGES = 6;

const TIMEOUT = { timeout: 60_000 };

/**
 * The support inbox of `stories-support` (its generators, without its pipeline) beside the Email counts sheet and the
 * Count emails script. The script reads the mailbox's feed from a cursor it keeps on the sheet, so each run adds only
 * the mail that arrived since the last.
 */
const meta: Meta<typeof ModuleContainer.Root> = {
  title: 'stories/stories-assistant/chat/SenderTally',
  render: (args) => (
    <SupportProvider pipeline={false}>
      <ModuleContainer.Root {...args} />
    </SupportProvider>
  ),
  parameters: {
    ...storyParameters,
    translations: [
      ...storyParameters.translations,
      ...formTranslations,
      ...routineTranslations,
      ...scriptTranslations,
      ...sheetTranslations,
    ],
  },
};

export default meta;

type Story = StoryObj<typeof meta>;

type Seeded = { sheet: Sheet.Sheet; script: Script.Script; routine?: Routine.Routine };

type SeedOptions = {
  /** The script starts empty for the agent to write, or as the Script skill's example. */
  readonly source: 'empty' | 'example';
  /** Whether a routine already runs the script on every new message. */
  readonly routine?: boolean;
};

/** The support mailbox, the sheet and the script, and (when asked) the routine that runs the script on new mail. */
const seedSpace = async (db: Database.Database, { source, routine: withRoutine }: SeedOptions): Promise<Seeded> => {
  const { mailbox } = await seed(db);
  const sheet = db.add(Sheet.make({ name: ScriptSkill.COUNT_EMAILS_SHEET }));
  const script = db.add(
    Script.make({ name: 'Count emails', source: source === 'example' ? ScriptSkill.COUNT_EMAILS : '' }),
  );
  if (!withRoutine) {
    return { sheet, script };
  }
  const feed = await mailbox.feed.load();
  const trigger = Trigger.make({
    runnable: Ref.make(script),
    spec: Trigger.specFeed(feed),
    enabled: true,
  });
  const routine = db.add(
    Routine.make({
      name: 'Count emails on new mail',
      spec: { kind: 'runnable', runnable: Ref.make(script) },
      triggers: [Ref.make(trigger)],
    }),
  );
  await db.flush({ indexes: true });
  return { sheet, script, routine };
};

const decorators = (options: SeedOptions, layout: (seeded: Seeded) => ModuleContainer.Layout, skills?: string[]) =>
  createDecorators({
    // Replicated to EDGE, so the mailbox's items get the positions the script's cursor and feed triggers read.
    config: config.edgeDev,
    types: [
      Feed.Feed,
      Mailbox.Mailbox,
      Message.Message,
      Organization.Organization,
      Person.Person,
      Routine.Routine,
      Script.Script,
      Sheet.Sheet,
      Tag.Tag,
      TagIndex.TagIndex,
    ],
    plugins: [
      SpacePlugin.make({}),
      // The support provider reads the space's memory, which this plugin owns.
      BrainPlugin.make(),
      // Runs the script, just in time, in this page; and its article shows the source.
      ScriptPlugin.make(),
      SheetPlugin.make(),
      ModuleSurfacesPlugin.make('org.dxos.stories.support.modules', supportSurfaces),
    ],
    onInit: async ({ space }) => layout(await seedSpace(space.db, options)),
    onChatCreated: async ({ db, binder }) => {
      const objects = [
        ...(await db.query(Filter.type(Script.Script)).run()),
        ...(await db.query(Filter.type(Sheet.Sheet)).run()),
      ];
      await binder.bind({ objects: objects.map((object) => Ref.make(object)) });
    },
    skills,
  });

/**
 * The generators send a few messages, then the chat asks for a script that counts each sender's emails into the sheet.
 * The agent writes it into the empty script and runs it once.
 *
 * 1. Watch the agent write the script and run it: the sheet fills with one row per sender.
 * 2. Send more messages, then click Run once on the script: only the new mail is added.
 * 3. Ask the chat to run it on every new email: a routine appears under the script, and each message sent after that
 *    updates the sheet by itself.
 */
export const Default: Story = {
  decorators: decorators(
    { source: 'empty' },
    ({ sheet, script }) => [
      [StoryRole.Chat],
      [SupportRole.Messages, Cell.article(sheet)],
      [Cell.article(script), SupportRole.Routines],
    ],
    [AssistantSkill.key, ScriptSkill.key, Sheet.SKILL_KEY],
  ),
  args: {
    columns: 'minmax(20rem,28rem)_1fr_1fr',
  },
  // Live model: what the agent writes is model-behavioural, so this stays out of CI.
  tags: ['!test'],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const send = await canvas.findByTestId('support.step', {}, TIMEOUT);
    const messages = () => within(canvas.getByTestId('support.messages')).queryAllByTestId('support.messages.item');
    for (let sent = 1; sent <= INITIAL_MESSAGES; sent++) {
      await userEvent.click(send);
      await waitFor(() => expect(messages()).toHaveLength(sent), TIMEOUT);
    }
    await submitPrompt(canvasElement, PROMPT);
  },
};

/**
 * The script exists before anything runs it, as the Script skill's example.
 *
 * 1. Send a few messages: nothing happens, since no routine watches the mailbox yet.
 * 2. Click Run once in the script's toolbar: it counts the mail so far into the sheet.
 * 3. Click "Run the script on new mail": the `AutomateScript` operation the assistant calls adds a routine whose
 *    trigger, on the mailbox feed, fires the Script once EDGE has positioned the new mail.
 * 4. Send more messages: each one adds to the sheet with no one clicking Run once.
 */
export const RunOnNewMail: Story = {
  decorators: decorators({ source: 'example' }, ({ sheet, script }) => [
    [SupportRole.Messages, SupportRole.Routines],
    [Cell.article(sheet)],
    [Cell.article(script)],
  ]),
};

/** The routine fires the script on each new message, and the script adds its sender to the sheet. */
export const Flow: Story = {
  decorators: decorators({ source: 'example', routine: true }, ({ sheet, script, routine }) => [
    [SupportRole.Messages, ...(routine ? [Cell.article(routine)] : [])],
    [Cell.article(sheet)],
    [Cell.article(script)],
  ]),
  // The routine fires only once dev EDGE positions the mail, so the play needs the network and stays out of CI.
  tags: ['!test'],
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);
    const send = async () => userEvent.click(await canvas.findByTestId('support.step', {}, TIMEOUT));
    const grid = () => canvasElement.querySelector('.dx-grid')?.textContent ?? '';

    await step('A new message fires the routine, and the script adds its sender to the sheet', async () => {
      await send();
      await waitFor(() => expect(grid()).toContain('ada@lumenlabs.example'), TIMEOUT);
    });

    await step('The next message, from someone else, adds a second row', async () => {
      await send();
      await waitFor(() => expect(grid()).toContain('chen@northwind.example'), TIMEOUT);
    });
  },
};
