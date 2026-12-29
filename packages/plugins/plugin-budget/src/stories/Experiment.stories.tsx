//
// Copyright 2026 DXOS.org
//

import { useAtomValue } from '@effect/atom-react/Hooks';
import { type Meta, type StoryObj } from '@storybook/react-vite';
import * as Option from 'effect/Option';
import React, { type ReactNode, useCallback, useMemo, useState } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import * as Budget from '@dxos/compute/Budget';
import { Obj } from '@dxos/echo';
import {
  ToolWidget,
  type ToolWidgetProps,
  assistantRegistry,
  translations as assistantTranslations,
} from '@dxos/react-ui-assistant';
import { MarkdownBlock, WidgetStateProvider, createWidgetStateStore } from '@dxos/react-ui-feed';
import { TaskList } from '@dxos/react-ui-task';
import { translations as taskTranslations } from '@dxos/react-ui-task/translations';
import * as Button from '@dxos/react-ui/Button';
import * as Layout from '@dxos/react-ui/Layout';
import { withLayout, withTheme } from '@dxos/react-ui/testing';
import { type ContentBlock, Task } from '@dxos/types';

import { BudgetChip, BudgetStrip, CostBadge } from '#components';
import { MockServices } from '#testing';
import { translations } from '#translations';

const SESSION = 'echo://mock/session';

const store = createWidgetStateStore();

const call = (id: string, displayName: string, code: string): ContentBlock.ToolCall => ({
  _tag: 'toolCall',
  toolCallId: id,
  name: 'eval',
  input: JSON.stringify({ code }),
  providerExecuted: false,
  displayName,
  displayIcon: 'ph--code--regular',
});

const result = (id: string, value: string): ContentBlock.ToolResult => ({
  _tag: 'toolResult',
  toolCallId: id,
  name: 'eval',
  result: value,
  providerExecuted: false,
});

/** One scripted step of the agent: the run it adds to the thread, and the calls its code makes to paid services. */
type Step = {
  prose: string;
  calls: { id: string; title: string; code: string; services: { name: string; seconds?: number }[] }[];
};

const STEPS: Step[] = [
  {
    prose: 'Looking up what competitors charge, and the weather for the shoot.',
    calls: [
      {
        id: 'tc-1',
        title: 'Search competitor pricing',
        code: "const hits = await services.search('espresso grinder price');",
        services: [{ name: 'search' }, { name: 'search' }, { name: 'web-scraper' }],
      },
      {
        id: 'tc-2',
        title: 'Read the task list',
        code: 'const tasks = await db.query(Task).run();',
        services: [{ name: 'database' }],
      },
      {
        id: 'tc-3',
        title: 'Check the forecast',
        code: "await services.weather.forecast('Lisbon');",
        services: [{ name: 'weather' }],
      },
    ],
  },
  {
    prose: 'Generating the trailer clips.',
    calls: [
      {
        id: 'tc-4',
        title: 'Generate trailer clips',
        code: "await services.video.generate({ prompt: 'latte art, slow motion', seconds: 8 });",
        services: [
          { name: 'video', seconds: 8 },
          { name: 'video', seconds: 6 },
        ],
      },
    ],
  },
  {
    prose: 'Generating a longer cut.',
    calls: [
      {
        id: 'tc-5',
        title: 'Generate the long cut',
        code: "await services.video.generate({ prompt: 'roastery tour', seconds: 30 });",
        services: [{ name: 'video', seconds: 30 }],
      },
    ],
  },
];

const recordsFor = (steps: readonly Step[], tasks: readonly string[]): Budget.CostRecord[] =>
  steps.flatMap(({ calls }) =>
    calls.flatMap(({ id, services }) =>
      services.map(({ name, seconds }) =>
        MockServices.call(name, { seconds, toolCallId: id, subject: SESSION, tasks, timestamp: 0 }),
      ),
    ),
  );

/** The steps as a document and the runs its tags name by index. */
const threadFor = (steps: readonly Step[]): { text: string; data: ContentBlock.Any[][] } => ({
  text: steps.map(({ prose }, index) => `${prose}\n\n<toolkit data="${index}"></toolkit>`).join('\n\n'),
  data: steps.map(({ calls }) => calls.flatMap(({ id, title, code }) => [call(id, title, code), result(id, 'ok')])),
});

/** A task's chip, reading its budget from its annotation, as the plugin's task aspect does. */
const TaskChip = ({ task, records }: { task: Task.Task; records: readonly Budget.CostRecord[] }) => {
  const budget = Option.getOrUndefined(useAtomValue(Budget.atom(task)));
  const handleChange = useCallback((next: Budget.Budget | undefined) => Budget.set(task, next), [task]);
  return (
    <BudgetChip status={Budget.status(budget, Budget.spent(records, task))} budget={budget} onChange={handleChange} />
  );
};

const Panel = ({ title, children }: { title: string; children: ReactNode }) => (
  <Layout.Flex column classNames='rounded-sm border border-separator-subtle overflow-hidden'>
    <span className='px-3 py-2 text-sm text-fg-muted border-b border-separator-subtle'>{title}</span>
    {children}
  </Layout.Flex>
);

/**
 * The three aspects together against mocked priced services: each step the agent takes adds a run whose calls cost
 * something, the run's rows show it, and the conversation's strip and the delegated task's chip both move.
 */
const DefaultStory = ({ initialSteps, limitUsd }: { initialSteps: number; limitUsd: number }) => {
  const [stepCount, setStepCount] = useState(initialSteps);
  const [budget, setBudget] = useState<Budget.Budget | undefined>({ limitUsd });
  const tasks = useMemo(() => {
    const trailer = Task.make({ title: 'Cut the launch trailer', status: 'started', priority: 'high' });
    Budget.set(trailer, { limitUsd: 5 });
    return [
      trailer,
      Task.make({ title: 'Research competitor pricing', status: 'todo' }),
      Task.make({ title: 'Write release notes', status: 'todo' }),
    ];
  }, []);
  const steps = STEPS.slice(0, stepCount);
  const thread = useMemo(() => threadFor(STEPS.slice(0, stepCount)), [stepCount]);
  const records = useMemo(() => recordsFor(steps, [Obj.getURI(tasks[0])]), [steps, tasks]);

  // The host's slots, filled here as the plugin's tool-call and tool-run aspects fill them in the app.
  const registry = useMemo(
    () => ({
      ...assistantRegistry,
      toolkit: {
        ...assistantRegistry.toolkit,
        Component: (props: ToolWidgetProps) => (
          <ToolWidget
            {...props}
            renderCallAspect={(toolCallId) => (
              <CostBadge lines={Budget.lines(Budget.forToolCall(records, toolCallId))} />
            )}
            renderRunAspect={(toolCallIds) => (
              <CostBadge
                lines={Budget.lines(toolCallIds.flatMap((toolCallId) => Budget.forToolCall(records, toolCallId)))}
              />
            )}
          />
        ),
      },
    }),
    [records],
  );

  return (
    <Layout.Grid cols={[2, 1]} gap='md' classNames='dx-fill p-4'>
      <Panel title='Conversation'>
        <WidgetStateProvider store={store}>
          <div className='dx-container-type-inline-size grow p-3'>
            <MarkdownBlock {...thread} registry={registry} />
          </div>
        </WidgetStateProvider>
        <Layout.Flex column classNames='m-2 rounded-sm border border-separator-subtle dx-group-surface'>
          <BudgetStrip
            status={Budget.status(budget, Budget.spent(records, SESSION))}
            budget={budget}
            onChange={setBudget}
          />
          <Layout.Flex align='center' justify='between' classNames='px-3 py-2 border-t border-separator-subtle'>
            <span className='text-fg-subtle'>Ask anything…</span>
            <Button.Root
              disabled={stepCount >= STEPS.length}
              onClick={() => setStepCount((count) => count + 1)}
              data-testid='experiment.next-step'
            >
              Run next step
            </Button.Root>
          </Layout.Flex>
        </Layout.Flex>
      </Panel>
      <Panel title='Tasks'>
        <TaskList.Root
          tasks={tasks}
          groupByStatus={false}
          renderAspect={(task) => <TaskChip task={task} records={records} />}
        >
          <TaskList.Content />
        </TaskList.Root>
      </Panel>
    </Layout.Grid>
  );
};

const meta = {
  title: 'plugins/plugin-budget/Experiment',
  render: DefaultStory,
  decorators: [withTheme(), withLayout({ layout: 'fullscreen' })],
  parameters: { layout: 'fullscreen', translations: [...translations, ...assistantTranslations, ...taskTranslations] },
} satisfies Meta<typeof DefaultStory>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: { initialSteps: 2, limitUsd: 10 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // The first run's three calls: two searches, a scrape, a free read and a forecast.
    const [run] = await canvas.findAllByTestId('assistant.tool-run');
    await waitFor(() => expect(within(run).getByTestId('budget.cost-badge.amount')).toHaveTextContent('$0.26'));
  },
};

/** The next step's long clip carries the conversation past its limit and the delegated task past its own. */
export const OverBudget: Story = {
  args: { initialSteps: 2, limitUsd: 5 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByTestId('experiment.next-step'));
    await waitFor(() => expect(canvas.getByTestId('budget.strip')).toHaveAttribute('data-level', 'exceeded'));
    await expect(canvas.getByTestId('budget.chip')).toHaveAttribute('data-level', 'exceeded');
  },
};
