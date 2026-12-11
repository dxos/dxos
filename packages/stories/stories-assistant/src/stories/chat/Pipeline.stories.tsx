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
import * as PipelineSkill from '@dxos/plugin-script/PipelineSkill';
import * as ScriptPlugin from '@dxos/plugin-script/ScriptPlugin';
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

import { type ChatModuleData, StoryRole } from '../../modules/index.ts';
import {
  EdgeFrame,
  createDecorators,
  edgeConfig,
  provisionEdgeAgent,
  runTriggersOnEdge,
  storyParameters,
} from '../../testing/index.ts';

const TIMEOUT = { timeout: 60_000 };

/**
 * A pipeline is a routine that runs its own script over a feed. The support inbox of `stories-support` (its
 * generators, without its own pipeline) is the feed, and the Email counts sheet is what the pipeline writes.
 */
const meta: Meta<typeof ModuleContainer.Root> = {
  title: 'stories/stories-assistant/chat/Pipeline',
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

type Seeded = { sheet: Sheet.Sheet; script?: Script.Script; routine?: Routine.Routine };

type SeedOptions = {
  /** Whether the pipeline exists already, built and not yet deployed, or is left for the agent to build. */
  readonly pipeline?: boolean;
  /** Whether the pipeline's trigger runs on EDGE rather than in this page. */
  readonly remote?: boolean;
};

/** The support mailbox and the sheet, and (when asked) the pipeline as the agent would leave it before a test. */
const seedSpace = async (db: Database.Database, { pipeline, remote }: SeedOptions): Promise<Seeded> => {
  const { mailbox } = await seed(db);
  const sheet = db.add(Sheet.make({ name: PipelineSkill.COUNT_EMAILS_SHEET }));
  if (!pipeline) {
    return { sheet };
  }
  const feed = await mailbox.feed.load();
  const script = db.add(Script.make({ name: 'Email counts by company', source: PipelineSkill.COUNT_COMPANIES }));
  const trigger = Trigger.make({
    runnable: Ref.make(script),
    spec: Trigger.specFeed(feed, { batchSize: Trigger.MAX_FEED_BATCH_SIZE }),
    enabled: false,
    ...(remote ? { remote } : {}),
  });
  const routine = db.add(
    Routine.make({
      name: 'Email counts by company',
      description: 'Count the support mail from each company into the Email counts sheet, skipping personal addresses.',
      pipeline: true,
      spec: { kind: 'runnable', runnable: Ref.make(script) },
      triggers: [Ref.make(trigger)],
    }),
  );
  await db.flush({ indexes: true });
  return { sheet, script, routine };
};

type DecoratorOptions = SeedOptions & {
  /** Whether the agent's turns run in code mode. */
  readonly codeMode?: boolean;
};

/** A `remote` story boots against the EDGE `StoryEdge.Toolbar` chose, read when the harness boots. */
const decorators = (
  { codeMode, ...options }: DecoratorOptions,
  layout: (seeded: Seeded) => ModuleContainer.Layout,
  skills?: string[],
) =>
  createDecorators(() => ({
    config: options.remote ? edgeConfig() : undefined,
    codeMode,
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
      // Runs the pipeline's script, just in time, in this page; and its article shows the source.
      ScriptPlugin.make(),
      SheetPlugin.make(),
      ModuleSurfacesPlugin.make('org.dxos.stories.support.modules', supportSurfaces),
    ],
    onInit: async ({ client, space }) => {
      if (options.remote) {
        await provisionEdgeAgent(client);
        runTriggersOnEdge(space.db);
      }
      return layout(await seedSpace(space.db, options));
    },
    onChatCreated: async ({ db, binder }) => {
      const objects = [
        ...(await db.query(Filter.type(Mailbox.Mailbox)).run()),
        ...(await db.query(Filter.type(Sheet.Sheet)).run()),
      ];
      await binder.bind({ objects: objects.map((object) => Ref.make(object)) });
    },
    skills,
  }));

const AGENT_SKILLS = [AssistantSkill.key, PipelineSkill.key, Sheet.SKILL_KEY];

/** What {@link AgentEdge} offers above its prompt: the request that has the agent build the pipeline. */
const BUILD_REQUEST =
  'Build a pipeline that counts the support mail from each company into the Email counts sheet, skipping personal addresses.';

/** {@link Default}'s two requests: a pipeline per sender, then the change to per company. */
const DEFAULT_REQUESTS = [
  'Build a pipeline that counts the support mail from each sender into the Email counts sheet.',
  'Group by company instead, and skip personal addresses.',
];

/** The chat, with `suggestions` offered one at a time above its prompt, beside the inbox, the sheet and the pipeline. */
const agentLayout =
  (suggestions: readonly string[] = []) =>
  ({ sheet }: Seeded): ModuleContainer.Layout => [
    [{ type: StoryRole.Chat, data: { suggestions } satisfies ChatModuleData }],
    [SupportRole.Messages, Cell.article(sheet)],
    [SupportRole.Routine],
  ];

/**
 * An inbox, an empty sheet and no pipeline, with the chat bound to both.
 *
 * 1. Send a few messages, then pick the suggestion above the prompt (a pipeline per sender): the agent creates the
 *    pipeline, writes its script and tests it over the mail so far, the pipeline's article shows it tested, with each
 *    stage's counts, and the sheet fills.
 * 2. Pick the next suggestion (group by company, skip personal addresses): the agent rewrites the script and tests
 *    again, and the stages, their counts and the sheet change.
 * 3. Click Enable in the pipeline's toolbar: it reads live.
 * 4. Send more messages: each one is a run of the pipeline, and the sheet follows.
 */
export const Default: Story = {
  decorators: decorators({}, agentLayout(DEFAULT_REQUESTS), AGENT_SKILLS),
  args: {
    columns: 'minmax(20rem,28rem)_1fr_1fr',
  },
};

/** Places a story under the toolbar that picks its EDGE. */
const renderEdge: Story['render'] = (args) => (
  <EdgeFrame>
    <SupportProvider pipeline={false}>
      <ModuleContainer.Root {...args} />
    </SupportProvider>
  </EdgeFrame>
);

/**
 * {@link Default} on EDGE, in code mode: the agent writes programs against the workspace, run in a worker sandbox, to
 * build and test the pipeline here, and every trigger in the space is remote, so once enabled the pipeline runs on EDGE.
 * The toolbar picks the EDGE (local, `pnpm stack start` in dxos/edge on :8787, unless changed), whose ai-service serves
 * the model. Live, so excluded from CI.
 *
 * 1. Send a few messages, then pick the suggestion above the prompt (or ask the same in your own words): the agent creates
 *    the pipeline, writes its script and tests it.
 * 2. Click Enable in the pipeline's toolbar, then send more messages: EDGE runs the script on each, and the sheet and the
 *    pipeline's counters follow.
 */
export const AgentEdge: Story = {
  render: renderEdge,
  decorators: decorators({ remote: true, codeMode: true }, agentLayout([BUILD_REQUEST]), AGENT_SKILLS),
  args: Default.args,
  tags: ['!test'],
};

/** The pipeline as the agent leaves it before a run: run by hand from its toolbar, then enabled, with no model. */
export const Flow: Story = {
  decorators: decorators({ pipeline: true }, ({ sheet }) => [
    [SupportRole.Messages, Cell.article(sheet)],
    [SupportRole.Routine],
  ]),
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);
    const send = async () => userEvent.click(await canvas.findByTestId('support.step', {}, TIMEOUT));
    const grid = () => canvasElement.querySelector('.dx-grid')?.textContent ?? '';
    const state = () => canvasElement.querySelector('[data-testid="routine.pipeline"]')?.getAttribute('data-state');
    const pipeline = () => canvasElement.querySelector('[data-testid="routine.pipeline"]');
    const runs = () => Number(pipeline()?.getAttribute('data-runs') ?? 0);
    const pending = () => Number(pipeline()?.getAttribute('data-pending') ?? -1);
    // A run is listed when it starts, so a step waits on what its sink committed to know it has ended.
    const outputs = () => Number(pipeline()?.getAttribute('data-outputs') ?? 0);
    // A narrow column folds the toolbar's last controls into its overflow menu, which portals to the body.
    const toolbarControl = async (testId: string) => {
      const run = await canvas.findByTestId('routine.toolbar.run', {}, TIMEOUT);
      const toolbar = within(run.closest<HTMLElement>('[role="toolbar"]') ?? canvasElement);
      const inline = toolbar.queryByTestId(testId);
      if (inline) {
        return inline;
      }
      await userEvent.click(await toolbar.findByTestId('toolbar.overflow', {}, TIMEOUT));
      return within(canvasElement.ownerDocument.body).findByTestId(testId, {}, TIMEOUT);
    };

    await step('The pipeline is built and has never run', async () => {
      await waitFor(() => expect(state()).toBe('untested'), TIMEOUT);
    });

    await step('Run now takes the mail so far, and shows what each stage did', async () => {
      await send();
      await send();
      // A run takes what the feed holds past the pipeline's position, so it waits for both messages to land.
      await waitFor(() => expect(pending()).toBe(2), TIMEOUT);
      await userEvent.click(await canvas.findByTestId('routine.toolbar.run', {}, TIMEOUT));
      await waitFor(() => expect(state()).toBe('tested'), TIMEOUT);
      // Two stages and the sink, which reports what the pipeline committed.
      await waitFor(() => expect(pipeline()?.getAttribute('data-stages')?.split(',')).toHaveLength(3), TIMEOUT);
      // A run by hand moves the pipeline's position like a fire does, so nothing is left to process.
      await waitFor(() => expect(pending()).toBe(0), TIMEOUT);
      await waitFor(() => expect(outputs()).toBe(2), TIMEOUT);
      await waitFor(() => expect(grid()).toContain('lumenlabs.example'), TIMEOUT);
    });

    await step('Enable makes it run on every new message', async () => {
      await userEvent.click(await toolbarControl('routine.toolbar.deploy'));
      await waitFor(() => expect(state()).toBe('live'), TIMEOUT);
      const before = runs();
      await send();
      await waitFor(() => expect(runs()).toBeGreaterThan(before), TIMEOUT);
      await waitFor(() => expect(pending()).toBe(0), TIMEOUT);
      // The script counts the whole feed on every run, so the third message's run commits three.
      await waitFor(() => expect(outputs()).toBe(5), TIMEOUT);
    });

    await step('Reset sends it back over its feed from the beginning, and the counts start over', async () => {
      const before = runs();
      await userEvent.click(await toolbarControl('routine.toolbar.reset'));
      await waitFor(() => expect(runs()).toBeGreaterThan(before), TIMEOUT);
      await waitFor(() => expect(pending()).toBe(0), TIMEOUT);
      // Outputs count from the run that read the feed from its start, which committed all three.
      await waitFor(() => expect(outputs()).toBe(3), TIMEOUT);
    });
  },
};

/**
 * {@link Flow} on the EDGE the toolbar picks (local, on :8787, unless changed): the trigger is remote, so
 * once enabled each run happens on EDGE, through the identity's agent, and its writes replicate back to the sheet.
 * Live, so excluded from CI.
 *
 * 1. Click Run: the pipeline runs here, by hand, over the mail so far.
 * 2. Click Enable, then send more messages: EDGE runs the pipeline on each, and the sheet follows.
 * 3. Edit the script and send another message: the next run on EDGE uses the edit.
 * 4. Click Reset: EDGE reads the feed again from the start.
 */
export const Edge: Story = {
  render: renderEdge,
  decorators: decorators({ pipeline: true, remote: true }, ({ sheet }) => [
    [SupportRole.Messages, Cell.article(sheet)],
    [SupportRole.Routine],
  ]),
  tags: ['!test'],
};
