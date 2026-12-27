//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React from 'react';

import { Model } from '@dxos/ai';
import { withLayout, withTheme } from '@dxos/react-ui/testing';
import { Message } from '@dxos/types';

import { translations } from '#translations';

import { ChatDetailsSection } from './ChatDetails.tsx';
import { computeContextWindow, formatContextWindowSummary } from './context-window.ts';
import { ContextWindowGraphic } from './ContextWindowGraphic.tsx';

const sampleBreakdown = computeContextWindow({
  model: Model.claudeSonnet5.id,
  instructions: ['# Project Instructions\nFollow AGENTS.md and keep edits focused.'],
  skills: [
    { text: '## Assistant\nBe concise and direct.', toolCount: 6 },
    { text: '## Dev Shell\nRun commands and apply literal edits.', toolCount: 2 },
    { text: '## Project\nTrack work as tasks and artifacts.', toolCount: 12 },
  ],
  objects: ['- org.dxos.type.project echo://space/1 "DXOS Coding"', '- org.dxos.type.file echo://space/2 "image.png"'],
  messages: [
    Message.make({
      sender: { role: 'user' },
      blocks: [
        { _tag: 'text', text: 'Add a Context window section with a graphic of context window composition.' },
        { _tag: 'image', source: { type: 'http', url: 'https://example.com/image.png' } },
      ],
    }),
    Message.make({
      sender: { role: 'assistant' },
      blocks: [
        {
          _tag: 'toolCall',
          toolCallId: '1',
          name: 'devShell.runBash',
          input: '{"script":"rg ChatDetailsSection"}',
          providerExecuted: false,
        },
        {
          _tag: 'toolResult',
          toolCallId: '1',
          name: 'devShell.runBash',
          result: 'ChatDetails.tsx\n'.repeat(120),
          providerExecuted: false,
        },
        { _tag: 'text', text: 'Added the Context window section and composition bar.' },
        {
          _tag: 'stats',
          usage: {
            inputTokens: 48_200,
            outputTokens: 640,
            totalTokens: 48_840,
            cacheReadTokens: 36_500,
          },
        },
      ],
    }),
  ],
});

const meta = {
  title: 'plugins/plugin-assistant/ContextWindowGraphic',
  component: ContextWindowGraphic,
  decorators: [withTheme(), withLayout({ layout: 'centered' })],
  parameters: { translations },
} satisfies Meta<typeof ContextWindowGraphic>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: {
    breakdown: sampleBreakdown,
  },
  render: (args) => (
    <div className='w-[32rem] dx-group-surface border border-separator-subtle rounded-sm p-1'>
      <ChatDetailsSection
        icon='ph--chart-bar-horizontal--regular'
        title='Context window'
        count={formatContextWindowSummary(args.breakdown)}
        testId='assistant.details.context-window'
      >
        <ContextWindowGraphic {...args} />
      </ChatDetailsSection>
    </div>
  ),
};
