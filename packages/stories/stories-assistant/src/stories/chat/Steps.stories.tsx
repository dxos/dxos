//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import { expect, waitFor, within } from 'storybook/test';

import { ScriptedLanguageModel } from '@dxos/ai/testing';
import * as AppSurface from '@dxos/app-toolkit/AppSurface';
import { Steps, Supervisor } from '@dxos/assistant';
import { Filter, Ref } from '@dxos/echo';
import * as AssistantSkill from '@dxos/plugin-assistant/AssistantSkill';
import * as Markdown from '@dxos/plugin-document/Markdown';
import * as MarkdownSkill from '@dxos/plugin-document/MarkdownSkill';
import * as Sandbox from '@dxos/plugin-sandbox/Sandbox';
import * as Cell from '@dxos/storybook-testing/Cell';
import * as ModuleContainer from '@dxos/storybook-testing/ModuleContainer';
import * as StoryHarness from '@dxos/storybook-testing/StoryHarness';

import HELLO_WORKER_SPEC from '../../../fixtures/hello-worker/SPEC.mdl?raw';
import { type ChatModuleData, StoryRole } from '../../modules/index.ts';
import { createDecorators, storyParameters, submitPrompt } from '../../testing/index.ts';

const { text, reasoning, toolCall } = ScriptedLanguageModel;

/**
 * Steps and the supervisor: a prompt first reaches a planning turn that can only change steps, then a worker turn
 * does them. The steps sit above the prompt and change as the agent works; an open step keeps it going after its
 * reply, and a blocked one waits for the reader. See `packages/core/compute/assistant/docs/HARNESS.mdl`.
 */
const meta: Meta<typeof ModuleContainer.Root> = {
  title: 'stories/stories-assistant/chat/Steps',
  render: ModuleContainer.Root,
  parameters: storyParameters,
};

export default meta;

type Story = StoryObj<typeof meta>;

/** The prompts the demo sends, in order: a plan, then news that unblocks one step and withdraws another. */
const PROMPTS = {
  plan: 'Plan the product launch.',
  news: 'The price is $29. And cancel the webinar.',
} as const;

const add = (title: string, status?: Steps.Status) =>
  toolCall(Steps.STEP_ADD, { title, ...(status ? { status } : {}) });
const startWork = () => toolCall(Supervisor.START_WORK, {});
const update = (id: string, status: Steps.Status, note?: string) =>
  toolCall(Steps.STEP_UPDATE, { id, status, ...(note ? { note } : {}) });

/**
 * The agent's model calls in order. Each prompt starts in supervisor mode, which plans it into steps and hands over
 * with `start_work`; the same turn then does the steps in worker mode.
 */
const CALLS: readonly ScriptedLanguageModel.ScriptedTurn[] = [
  // Supervisor, for the plan.
  {
    delay: '1500 millis',
    parts: [
      reasoning('A launch needs an announcement and a price. A webinar is optional.'),
      add('Draft the announcement post'),
      add('Update the pricing page'),
      add('Book the launch webinar', 'backlog'),
    ],
  },
  { delay: '1200 millis', parts: [startWork()] },
  // Worker, in the same turn.
  { delay: '1500 millis', parts: [update('s1', 'started')] },
  { delay: '2500 millis', parts: [text('Drafting the announcement.'), update('s1', 'done', 'Draft is ready.')] },
  { delay: '1500 millis', parts: [update('s2', 'started')] },
  { delay: '2 seconds', parts: [update('s2', 'blocked', 'Needs the final price.')] },
  {
    delay: '1200 millis',
    parts: [text('The announcement is drafted. The pricing page needs the final price. What is it?')],
  },
  // Supervisor, for the news.
  {
    delay: '1500 millis',
    parts: [update('s2', 'todo', 'The price is $29.'), update('s3', 'cancelled', 'Withdrawn by the reader.')],
  },
  { delay: '1200 millis', parts: [startWork()] },
  // Worker, in the same turn.
  { delay: '1500 millis', parts: [update('s2', 'started')] },
  { delay: '2500 millis', parts: [update('s2', 'done', 'The page shows $29.')] },
  { delay: '1200 millis', parts: [text('The pricing page shows $29. The launch is ready.')] },
];

/** How many model calls the conversation already holds: each left one assistant message with content. */
const callsSoFar = ({ prompt }: ScriptedLanguageModel.ScriptedRequest): number =>
  prompt.content.filter((message) => message.role === 'assistant' && message.content.length > 0).length;

const script: ScriptedLanguageModel.ScriptedTurnGenerator = (request) => {
  // Side calls (chat naming) offer no tools.
  if (!request.tools.includes(Steps.STEP_ADD)) {
    return { parts: [text('Launch plan')] };
  }
  return CALLS[callsSoFar(request)] ?? { parts: [text('Nothing more to do.')] };
};

const PROMPTED_CHAT = {
  type: StoryRole.Chat,
  data: { suggestions: Object.values(PROMPTS) } satisfies ChatModuleData,
};

const decorators = createDecorators({
  scripted: script,
  assistantSettings: { steps: true, supervisor: true },
});

const stepStatuses = (canvasElement: HTMLElement): string[] =>
  [...canvasElement.querySelectorAll('[data-testid="taskList.step.status"]')].map((status) => status.textContent ?? '');

/** Send the two prompts offered above the composer, one after the other, and watch the steps change. */
export const Default: Story = {
  decorators,
  args: {
    layout: [[PROMPTED_CHAT], [AppSurface.deckCompanion('trace')]],
  },
  tags: ['!test'],
};

/**
 * Scripted (offline): the plan becomes three steps, the worker finishes one and is blocked on another, and the
 * reader's news unblocks that one and cancels the third.
 */
export const Scripted: Story = {
  decorators,
  args: {
    layout: [[StoryRole.Chat]],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await submitPrompt(canvasElement, PROMPTS.plan);
    // The supervisor only plans: the steps appear before any work is done.
    await waitFor(() => expect(stepStatuses(canvasElement)).toEqual(['To Do', 'To Do', 'Backlog']), {
      timeout: 30_000,
    });
    // The step the agent is at work on spins.
    await waitFor(
      () => expect(canvasElement.querySelector('[data-testid="taskList.step.status"] [data-spin]')).toBeTruthy(),
      { timeout: 30_000 },
    );
    // The worker ends with one step done and one waiting on the reader; neither holds the agent.
    await waitFor(() => expect(stepStatuses(canvasElement)).toEqual(['Done', 'Blocked', 'Backlog']), {
      timeout: 60_000,
    });
    await canvas.findAllByText(/What is it\?/, {}, { timeout: 30_000 });

    await submitPrompt(canvasElement, PROMPTS.news);
    await waitFor(() => expect(stepStatuses(canvasElement)).toEqual(['Done', 'Done', 'Cancelled']), {
      timeout: 60_000,
    });
    await canvas.findAllByText(/The launch is ready/, {}, { timeout: 30_000 });
    await expect(canvas.getByTestId('assistant.chat-tasks.progress')).toHaveTextContent('3 of 3 done');
  },
};

/** What {@link Live} offers above its prompt. */
const BUILD_REQUEST = 'Build what the spec describes, in a sandbox.';

const SPEC_NAME = 'Hello Worker spec';

/**
 * A real model and a real coding sandbox on EDGE: the chat starts beside a spec of a Cloudflare Worker, and the agent
 * builds it. The supervisor turn can only record steps, so the steps it states are coarse; once it hands over, the
 * worker reads the spec and states its features as steps, then does them in the sandbox.
 *
 * Live AI and a live sandbox, so it is excluded from CI `test` runs (`tags: ['!test']`); it needs a reachable EDGE
 * (`config.remote`).
 */
export const Live: Story = {
  decorators: createDecorators({
    assistantSettings: { steps: true, supervisor: true },
    skills: [AssistantSkill.key, MarkdownSkill.key, Sandbox.SKILL_KEY],
    lazyPlugins: async () => {
      const SandboxPlugin = await import('@dxos/plugin-sandbox/SandboxPlugin');
      return { plugins: [SandboxPlugin.make()], types: [Sandbox.Sandbox] };
    },
    onInit: async ({ space }) => {
      const spec = space.db.add(Markdown.make({ name: SPEC_NAME, content: HELLO_WORKER_SPEC }));
      await space.db.flush();
      StoryHarness.addToRootCollection(space, [spec]);
      return [
        [Cell.article(spec)],
        [{ type: StoryRole.Chat, data: { suggestions: [BUILD_REQUEST] } satisfies ChatModuleData }],
        [AppSurface.deckCompanion('trace')],
      ];
    },
    onChatCreated: async ({ db, binder }) => {
      const documents = await db.query(Filter.type(Markdown.Document)).run();
      await binder.bind({ objects: documents.map((document) => Ref.make(document)) });
    },
  }),
  tags: ['!test'],
};
