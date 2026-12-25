//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import { expect, waitFor, within } from 'storybook/test';

import { ScriptedLanguageModel } from '@dxos/ai/testing';
import * as AppSurface from '@dxos/app-toolkit/AppSurface';
import { Goals, Supervisor } from '@dxos/assistant';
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
 * Goals and the supervisor: a prompt first reaches a planning turn that can only change goals, then a worker turn
 * does them. The goals sit above the prompt and change as the agent works; an open goal keeps it going after its
 * reply, and a blocked one waits for the reader. See `packages/core/compute/assistant/docs/HARNESS.mdl`.
 */
const meta: Meta<typeof ModuleContainer.Root> = {
  title: 'stories/stories-assistant/chat/Goals',
  render: ModuleContainer.Root,
  parameters: storyParameters,
};

export default meta;

type Story = StoryObj<typeof meta>;

/** The prompts the demo sends, in order: a plan, then news that unblocks one goal and withdraws another. */
const PROMPTS = {
  plan: 'Plan the product launch.',
  news: 'The price is $29. And cancel the webinar.',
} as const;

const add = (title: string, state?: Goals.State) => toolCall(Goals.GOAL_ADD, { title, ...(state ? { state } : {}) });
const startWork = () => toolCall(Supervisor.START_WORK, {});
const update = (id: string, state: Goals.State, note?: string) =>
  toolCall(Goals.GOAL_UPDATE, { id, state, ...(note ? { note } : {}) });

/**
 * The agent's model calls in order. Each prompt starts in supervisor mode, which plans it into goals and hands over
 * with `start_work`; the same turn then does the goals in worker mode.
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
  { delay: '1500 millis', parts: [update('g1', 'active')] },
  { delay: '2500 millis', parts: [text('Drafting the announcement.'), update('g1', 'completed', 'Draft is ready.')] },
  { delay: '1500 millis', parts: [update('g2', 'active')] },
  { delay: '2 seconds', parts: [update('g2', 'blocked', 'Needs the final price.')] },
  {
    delay: '1200 millis',
    parts: [text('The announcement is drafted. The pricing page needs the final price. What is it?')],
  },
  // Supervisor, for the news.
  {
    delay: '1500 millis',
    parts: [update('g2', 'todo', 'The price is $29.'), update('g3', 'cancelled', 'Withdrawn by the reader.')],
  },
  { delay: '1200 millis', parts: [startWork()] },
  // Worker, in the same turn.
  { delay: '1500 millis', parts: [update('g2', 'active')] },
  { delay: '2500 millis', parts: [update('g2', 'completed', 'The page shows $29.')] },
  { delay: '1200 millis', parts: [text('The pricing page shows $29. The launch is ready.')] },
];

/** How many model calls the conversation already holds: each left one assistant message with content. */
const callsSoFar = ({ prompt }: ScriptedLanguageModel.ScriptedRequest): number =>
  prompt.content.filter((message) => message.role === 'assistant' && message.content.length > 0).length;

const script: ScriptedLanguageModel.ScriptedTurnGenerator = (request) => {
  // Side calls (chat naming) offer no tools.
  if (!request.tools.includes(Goals.GOAL_ADD)) {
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
  assistantSettings: { goals: true, supervisor: true },
});

const goalStates = (canvasElement: HTMLElement): string[] =>
  [...canvasElement.querySelectorAll('[data-testid="assistant.chat-goals"] [data-testid="taskList.item.status"]')].map(
    (status) => status.textContent ?? '',
  );

/** Send the two prompts offered above the composer, one after the other, and watch the goals change. */
export const Default: Story = {
  decorators,
  args: {
    layout: [[PROMPTED_CHAT], [AppSurface.deckCompanion('trace')]],
  },
  tags: ['!test'],
};

/**
 * Scripted (offline): the plan becomes three goals, the worker finishes one and is blocked on another, and the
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
    // The supervisor only plans: the goals appear before any work is done.
    await waitFor(() => expect(goalStates(canvasElement)).toEqual(['To Do', 'To Do', 'Backlog']), { timeout: 30_000 });
    // The worker ends with one goal done and one waiting on the reader; neither holds the agent.
    await waitFor(() => expect(goalStates(canvasElement)).toEqual(['Done', 'Blocked', 'Backlog']), {
      timeout: 60_000,
    });
    await canvas.findAllByText(/What is it\?/, {}, { timeout: 30_000 });

    await submitPrompt(canvasElement, PROMPTS.news);
    await waitFor(() => expect(goalStates(canvasElement)).toEqual(['Done', 'Done', 'Cancelled']), {
      timeout: 60_000,
    });
    await canvas.findAllByText(/The launch is ready/, {}, { timeout: 30_000 });
    await expect(canvas.getByTestId('assistant.chat-goals.progress')).toHaveTextContent('3 of 3 done');
  },
};

/** What {@link Live} offers above its prompt. */
const BUILD_REQUEST = 'Build what the spec describes, in a sandbox.';

const SPEC_NAME = 'Hello Worker spec';

/**
 * A real model and a real coding sandbox on EDGE: the chat starts beside a spec of a Cloudflare Worker, and the agent
 * builds it. The supervisor turn can only record goals, so the goals it states are coarse; once it hands over, the
 * worker reads the spec and states its features as goals, then does them in the sandbox.
 *
 * Live AI and a live sandbox, so it is excluded from CI `test` runs (`tags: ['!test']`); it needs a reachable EDGE
 * (`config.remote`).
 */
export const Live: Story = {
  decorators: createDecorators({
    assistantSettings: { goals: true, supervisor: true },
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
