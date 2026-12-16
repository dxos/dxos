//
// Copyright 2026 DXOS.org
//

import { type StoryObj } from '@storybook/react-vite';
import React from 'react';

import { ScriptedScene } from '@dxos/ai/testing';
import * as DelegationSkill from '@dxos/assistant-toolkit/DelegationSkill';
import * as PlanningSkill from '@dxos/assistant-toolkit/PlanningSkill';
import { Blob, Feed, Tag } from '@dxos/echo';
import * as BrainPlugin from '@dxos/plugin-brain/BrainPlugin';
import * as Mailbox from '@dxos/plugin-inbox/Mailbox';
import * as MarkdownSkill from '@dxos/plugin-markdown/MarkdownSkill';
import { SpacePlugin } from '@dxos/plugin-space/testing';
import { TagIndex } from '@dxos/schema';
import {
  Cites,
  CORPUS,
  EntitiesPlugin,
  ResearchPlugin,
  ResponderPlugin,
  SupportProvider,
  SupportRole,
  seed,
  moduleSurfaces as supportSurfaces,
} from '@dxos/stories-support/testing';
import * as ModuleContainer from '@dxos/storybook-testing/ModuleContainer';
import * as ModuleSurfacesPlugin from '@dxos/storybook-testing/ModuleSurfacesPlugin';
import { Message, Organization, Person } from '@dxos/types';

import { type ChatPlaneModuleData, StoryRole } from '../../modules/index.ts';
import { type ScriptName, Scripts, SUPPORT_REQUEST } from '../../scripts/index.ts';
import { type DecoratorsProps, SupportAgentPlugin, SupportSkill, createDecorators } from '../../testing/index.ts';

type Story = StoryObj<typeof ModuleContainer.Root>;

/** Renders a support story inside the support pipeline's provider, so its columns share one pipeline. */
export const renderSupport: Story['render'] = (args) => (
  <SupportProvider stageDelay='150 millis' interval='900 millis'>
    <ModuleContainer.Root {...args} />
  </SupportProvider>
);

/** The research the pipeline runs times out for the last message, so its question becomes a task. */
const FAULTS = CORPUS.filter((entry) => entry.fault === 'research').map((entry) => entry.text);

/** The agent's chats, which open on the request to work the support tasks. */
export const supportChats = {
  type: StoryRole.ChatPlane,
  data: {
    kind: 'chats',
    suggestions: [SUPPORT_REQUEST],
    align: 'start',
  } satisfies ChatPlaneModuleData,
};

/** The inbox on the left, stacked over the tasks and drafts it leaves, so the agent's chats get the rest. */
export const supportColumns = [
  [SupportRole.Messages, SupportRole.Tasks],
  [SupportRole.Pipeline, SupportRole.Drafts],
];

export type SupportAgentStoryOptions = {
  /** The scene the scripted model plays. */
  readonly script: ScriptName;
  /** Plugins beyond the support pipeline and agent. */
  readonly plugins?: DecoratorsProps['plugins'];
  /** Skills beyond the support, delegation, planning and markdown skills. */
  readonly skills?: string[];
};

/** The support inbox with an agent that works the tasks it leaves, on a scripted model. */
export const supportAgentStory = ({ script, plugins = [], skills = [] }: SupportAgentStoryOptions): Story => ({
  decorators: createDecorators({
    types: [
      Blob.Blob,
      Cites.Cites,
      Feed.Feed,
      Mailbox.Mailbox,
      Message.Message,
      Organization.Organization,
      Person.Person,
      Tag.Tag,
      TagIndex.TagIndex,
    ],
    plugins: [
      // Files the document a session writes: markdown's create operation adds it through plugin-space.
      SpacePlugin.make({}),
      BrainPlugin.make(),
      EntitiesPlugin(),
      ResearchPlugin({ failOn: (question) => FAULTS.includes(question) }),
      ResponderPlugin(),
      ModuleSurfacesPlugin.make('org.dxos.stories.support.modules', supportSurfaces),
      SupportAgentPlugin(),
      ...plugins,
    ],
    onInit: async ({ space }) => {
      await seed(space.db);
    },
    skills: [SupportSkill.key, DelegationSkill.key, PlanningSkill.key, MarkdownSkill.key, ...skills],
    scripted: ScriptedScene.play(Scripts[script]),
    assistantSettings: { parallelThreads: true },
  }),
});
