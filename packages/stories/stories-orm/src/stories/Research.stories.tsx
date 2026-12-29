//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import { expect, waitFor } from 'storybook/test';

import { ScriptedScene } from '@dxos/ai/testing';
import * as OpenAlexMount from '@dxos/plugin-openalex/OpenAlexMount';
import {
  type ChatModuleData,
  StoryRole,
  createDecorators,
  storyParameters,
  submitPrompt,
} from '@dxos/stories-assistant/testing';
import * as ModuleContainer from '@dxos/storybook-testing/ModuleContainer';

import { OPENALEX_FIXTURE } from '../testing/research/openalex.ts';
import { ResearchPlugin } from '../testing/research/research-plugin.ts';
import { RESEARCH_QUESTION, research } from '../testing/research/research-script.ts';
import { ResearchSkill } from '../testing/research/research.ts';

/** Read from the server's environment, so the key is in no story argument and no URL. */
const OPENALEX_API_KEY = import.meta.env.VITE_OPENALEX_API_KEY || undefined;

const LIVE_QUESTIONS = [
  'What are the three most cited papers on graphene since 2021?',
  'Who at DeepMind published the most-cited work on protein folding since 2020?',
];

/**
 * The assistant answers questions about research from OpenAlex, whose institutions, authors and works are mounted into
 * the space of the story as organizations, people and works.
 */
const meta: Meta<typeof ModuleContainer.Root> = {
  title: 'stories/stories-orm/Research',
  render: ModuleContainer.Root,
  parameters: storyParameters,
};

export default meta;

type Story = StoryObj<typeof meta>;

/** A real model over the public OpenAlex; out of the test runs, which must not depend on the network. */
export const Default: Story = {
  tags: ['!test'],
  decorators: createDecorators(() => ({
    types: OpenAlexMount.types,
    plugins: [ResearchPlugin({ key: OPENALEX_API_KEY })],
    skills: [ResearchSkill.key],
  })),
  args: {
    layout: [[{ type: StoryRole.Chat, data: { suggestions: LIVE_QUESTIONS } satisfies ChatModuleData }]],
  },
};

/** A scripted model over a service in the page: no network, and every fact in the answer is read from a tool's result. */
export const ResearchTest: Story = {
  // A function, as a scripted conversation plays once and each mount needs its own.
  decorators: createDecorators(() => ({
    types: OpenAlexMount.types,
    plugins: [ResearchPlugin({ fixture: OPENALEX_FIXTURE })],
    skills: [ResearchSkill.key],
    scripted: ScriptedScene.play(research),
  })),
  args: {
    layout: [[{ type: StoryRole.Chat, data: { suggestions: [RESEARCH_QUESTION] } satisfies ChatModuleData }]],
  },
  play: async ({ canvasElement }) => {
    await submitPrompt(canvasElement, RESEARCH_QUESTION);
    await waitFor(
      async () => {
        await expect(canvasElement.textContent).toContain(
          '"Refined Concrete Tuna" (2017), cited 72 times, by 3 authors',
        );
        await expect(canvasElement.textContent).toContain('"Awesome Metal Computer" (2015), cited 51 times');
      },
      { timeout: 60_000 },
    );
  },
};
