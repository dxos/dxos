//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';

import { type Goals } from '@dxos/assistant';
import { withLayout, withTheme } from '@dxos/react-ui/testing';

import { translations } from '#translations';

import { ChatGoals } from './ChatGoals.tsx';

const goal = (id: string, title: string, state: Goals.State, note?: string): Goals.Goal => ({
  id,
  title,
  state,
  refs: [],
  ...(note ? { note } : {}),
});

const meta = {
  title: 'plugins/plugin-assistant/components/ChatGoals',
  component: ChatGoals,
  decorators: [withTheme(), withLayout({ layout: 'centered', classNames: 'w-[32rem]' })],
  parameters: { translations },
} satisfies Meta<typeof ChatGoals>;

export default meta;

type Story = StoryObj<typeof meta>;

/** No goals: the list renders nothing, so a chat without goals looks as it did. */
export const Empty: Story = {
  args: { goals: [] },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelector('[data-testid="assistant.chat-goals"]')).toBeNull();
  },
};

/** One goal in every state, with notes on the ones that say why. */
export const EveryState: Story = {
  args: {
    goals: [
      goal('g1', 'Draft the announcement post', 'completed', 'Draft is ready.'),
      goal('g2', 'Update the pricing page', 'active'),
      goal('g3', 'Write the changelog', 'todo'),
      goal('g4', 'Ask legal about the terms', 'blocked', 'Waiting on a reply from legal.'),
      goal('g5', 'Book the launch webinar', 'backlog'),
      goal('g6', 'Record a teaser video', 'cancelled', 'Withdrawn by the reader.'),
      goal('g7', 'Translate the post', 'failed', 'The translation service was down.'),
    ],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('assistant.chat-goals.progress')).toHaveTextContent('3 of 7 done');
  },
};
