//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React from 'react';

import * as Routine from '@dxos/compute/Routine';
import * as Script from '@dxos/compute/Script';
import { Feed, Filter, Ref, Tag } from '@dxos/echo';
import * as AssistantSkill from '@dxos/plugin-assistant/AssistantSkill';
import * as BrainPlugin from '@dxos/plugin-brain/BrainPlugin';
import * as Mailbox from '@dxos/plugin-inbox/Mailbox';
import { translations as routineTranslations } from '@dxos/plugin-routine/translations';
import * as PipelineSkill from '@dxos/plugin-script/PipelineSkill';
import * as ScriptPlugin from '@dxos/plugin-script/ScriptPlugin';
import * as SupportPipelineSkill from '@dxos/plugin-script/SupportPipelineSkill';
import { translations as scriptTranslations } from '@dxos/plugin-script/translations';
import { SpacePlugin } from '@dxos/plugin-space/testing';
import { translations as formTranslations } from '@dxos/react-ui-form/translations';
import { TagIndex } from '@dxos/schema';
import {
  PipelineSupportPlugin,
  SupportProvider,
  SupportRole,
  seed,
  moduleSurfaces as supportSurfaces,
} from '@dxos/stories-support/testing';
import * as ModuleContainer from '@dxos/storybook-testing/ModuleContainer';
import * as ModuleSurfacesPlugin from '@dxos/storybook-testing/ModuleSurfacesPlugin';
import { Message, Organization, Person, Task, TaskSet } from '@dxos/types';

import { StoryRole } from '../../modules/index.ts';
import { createDecorators, storyParameters } from '../../testing/index.ts';

/**
 * The agent builds a support inbox's pipeline from the stages of `@dxos/pipeline-support`, one stage at a time: the
 * routine shows each message move through the stages, and the last column what they made.
 */
const meta: Meta<typeof ModuleContainer.Root> = {
  title: 'stories/stories-assistant/chat/SupportPipeline',
  render: (args) => (
    <SupportProvider pipeline={false}>
      <ModuleContainer.Root {...args} />
    </SupportProvider>
  ),
  parameters: {
    ...storyParameters,
    translations: [...storyParameters.translations, ...formTranslations, ...routineTranslations, ...scriptTranslations],
  },
};

export default meta;

type Story = StoryObj<typeof meta>;

/**
 * The support mailbox and its task list, with the chat bound to both and no pipeline.
 *
 * 1. Send a few messages, then ask: "Build a pipeline over the support inbox that matches each sender to a person
 *    and an organization." The agent writes ingest and entities, and tests it: each message's card shows both stages.
 * 2. Send more, then ask it to add the facts stage, then triage: each test reads only the mail since the last run,
 *    and the facts and tasks fill.
 */
export const Default: Story = {
  decorators: createDecorators({
    types: [
      Feed.Feed,
      Mailbox.Mailbox,
      Message.Message,
      Organization.Organization,
      Person.Person,
      Routine.Routine,
      Script.Script,
      Tag.Tag,
      TagIndex.TagIndex,
      Task.Task,
      TaskSet.TaskSet,
    ],
    plugins: [
      SpacePlugin.make({}),
      // Owns the space's memory, which the facts stage writes and the Facts column reads.
      BrainPlugin.make(),
      ScriptPlugin.make(),
      PipelineSupportPlugin(),
      ModuleSurfacesPlugin.make('org.dxos.stories.support.modules', supportSurfaces),
    ],
    onInit: async ({ space }) => {
      await seed(space.db);
      return [
        [StoryRole.Chat],
        [SupportRole.Messages],
        [SupportRole.Routine, SupportRole.Script],
        [SupportRole.Objects, SupportRole.Facts, SupportRole.Tasks],
      ];
    },
    onChatCreated: async ({ db, binder }) => {
      const objects = [
        ...(await db.query(Filter.type(Mailbox.Mailbox)).run()),
        ...(await db.query(Filter.type(TaskSet.TaskSet)).run()),
      ];
      await binder.bind({ objects: objects.map((object) => Ref.make(object)) });
    },
    skills: [AssistantSkill.key, PipelineSkill.key, SupportPipelineSkill.key],
  }),
  args: {
    columns: 'minmax(20rem,26rem)_minmax(16rem,22rem)_1fr_minmax(18rem,24rem)',
  },
};
