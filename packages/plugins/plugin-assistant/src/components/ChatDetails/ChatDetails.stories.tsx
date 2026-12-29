//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React from 'react';

import { Model } from '@dxos/ai';
import { offeredTools } from '@dxos/assistant';
import { withLayout, withTheme } from '@dxos/react-ui/testing';
import { type ContentBlock, Message } from '@dxos/types';

import { translations } from '#translations';

import { ChatDetailsSection } from './ChatDetails.tsx';
import {
  type ComputeContextWindowInput,
  computeContextWindow,
  formatContextWindowSummary,
  toToolDefinition,
} from './context-window.ts';
import { ContextWindowGraphic } from './ContextWindowGraphic.tsx';

const harnessTools = offeredTools({ steps: true, supervisor: true, threads: true }).map(toToolDefinition);

const stats = (inputTokens: number, cacheReadTokens: number): ContentBlock.Any => ({
  _tag: 'stats',
  usage: { inputTokens, outputTokens: 640, totalTokens: inputTokens + 640, cacheReadTokens },
});

const evalCall = (id: string, code: string, output: string): Message.Message[] => [
  Message.make({
    sender: { role: 'assistant' },
    blocks: [
      {
        _tag: 'toolCall',
        toolCallId: id,
        name: 'eval',
        input: JSON.stringify({ title: 'Read a file', code }),
        providerExecuted: false,
      },
    ],
  }),
  Message.make({
    sender: { role: 'tool' },
    blocks: [{ _tag: 'toolResult', toolCallId: id, name: 'eval', result: output, providerExecuted: false }],
  }),
];

const instructions = ['# Project Instructions\nFollow AGENTS.md and keep edits focused.'];

const objects = [
  '- org.dxos.type.project echo://space/1 "DXOS Coding"',
  '- org.dxos.type.file echo://space/2 "image.png"',
];

const shortChat = computeContextWindow({
  model: Model.claudeSonnet5.id,
  instructions,
  skills: [
    { name: 'Assistant', text: '## Assistant\nBe concise and direct.' },
    { name: 'Dev Shell', text: '## Dev Shell\nRun commands and apply literal edits.' },
  ],
  objects,
  tools: harnessTools,
  messages: [
    Message.make({
      sender: { role: 'user' },
      blocks: [
        { _tag: 'text', text: 'Add a Context window section with a graphic of context window composition.' },
        { _tag: 'image', source: { type: 'http', url: 'https://example.com/image.png' } },
      ],
    }),
    ...evalCall('1', 'yield* sh(`rg ChatDetailsSection`)', 'ChatDetails.tsx\n'.repeat(120)),
    Message.make({
      sender: { role: 'assistant' },
      blocks: [{ _tag: 'text', text: 'Added the Context window section and composition bar.' }, stats(4_200, 3_100)],
    }),
  ],
});

/** Three turns of a coding agent in code mode, each reading 25 files. */
const toolHeavyInput = {
  model: Model.claudeSonnet5.id,
  instructions,
  // Together over the budget, so only the first two are stated whole.
  skills: ['Dev Shell', 'Project', 'Assistant'].map((name) => ({
    name,
    description: `How to use ${name}.`,
    text: `Use ${name} for the work it names. `.repeat(300),
  })),
  instructionsBudget: 24_000,
  objects,
  tools: harnessTools,
  messages: [
    ...['Find the slow query.', 'Fix it.', 'Now add a test.'].flatMap((prompt, turn) => [
      Message.make({ sender: { role: 'user' }, blocks: [{ _tag: 'text', text: prompt }] }),
      Message.make({
        sender: { role: 'user' },
        blocks: [
          {
            _tag: 'text',
            text: 'Mode: worker. Do the open steps, and mark each one as you go. Every tool is available now.',
            disposition: 'synthetic',
          },
        ],
      }),
      ...Array.from({ length: 25 }, (_, index) =>
        evalCall(
          `${turn}-${index}`,
          `const file = yield* readFile('src/query/module-${index}.ts');\nyield* print(file);`,
          `export const query${index} = (input: Input) => plan(input).filter(isIndexed);\n`.repeat(120),
        ),
      ).flat(),
      Message.make({ sender: { role: 'assistant' }, blocks: [{ _tag: 'text', text: 'Done, and checked.' }] }),
    ]),
    Message.make({ sender: { role: 'assistant' }, blocks: [stats(180_000, 176_000)] }),
  ],
} satisfies ComputeContextWindowInput;

const meta = {
  title: 'plugins/plugin-assistant/ContextWindowGraphic',
  component: ContextWindowGraphic,
  decorators: [withTheme(), withLayout({ layout: 'centered' })],
  parameters: { translations },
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
} satisfies Meta<typeof ContextWindowGraphic>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: { breakdown: shortChat },
};

/** Most of the window is tool results, which count as messages. */
export const ToolHeavy: Story = {
  args: { breakdown: computeContextWindow(toolHeavyInput) },
};
