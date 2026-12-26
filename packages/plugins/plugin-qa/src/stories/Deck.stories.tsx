//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React, { type ReactNode } from 'react';
import { expect, userEvent, within } from 'storybook/test';

import * as Icon from '@dxos/react-ui/Icon';
import { withLayout, withTheme } from '@dxos/react-ui/testing';

import { translations } from '#translations';

import commitsUrl from './assets/commits.webp';
import detailUrl from './assets/detail.webp';
import flowsUrl from './assets/flows.webp';
import metricsUrl from './assets/metrics.webp';
import overviewUrl from './assets/overview.webp';
import testsUrl from './assets/tests.webp';
import { Deck, ScreenshotSlide, type Slide } from './Deck.tsx';

const Table = ({ head, rows }: { head: readonly string[]; rows: readonly (readonly ReactNode[])[] }) => (
  <table className='w-full text-start text-xl'>
    <thead>
      <tr className='text-base text-fg-muted'>
        {head.map((title) => (
          <th key={title} scope='col' className='pb-3 text-start font-normal'>
            {title}
          </th>
        ))}
      </tr>
    </thead>
    <tbody>
      {rows.map((cells, row) => (
        <tr key={row} className='border-t border-separator'>
          {cells.map((cell, column) => (
            <td key={column} className='py-5 pe-8 align-top'>
              {cell}
            </td>
          ))}
        </tr>
      ))}
    </tbody>
  </table>
);

const TREE = [
  { icon: 'ph--package--regular', name: 'composer-e2e', word: 'Package', text: 'Owns its tests. Every root is one.' },
  { icon: 'ph--folder-simple--regular', name: 'Inbox', word: 'Suite', text: 'A describe block.' },
  { icon: 'ph--path--regular', name: 'sends a reply', word: 'Test', text: 'Passes, fails, is flaky or skipped.' },
  { icon: 'ph--arrow-elbow-down-right--regular', name: 'open message', word: 'Stage', text: 'A timed part of a test.' },
] as const;

const WORDS = [
  ['Kind', 'Unit, browser, storybook, e2e, performance or demo. A filter and an icon, not a place.'],
  ['Flow', 'What a person does in the app, as a spec tells it. Tests and demos belong to it.'],
  ['Variant', 'The same test in another browser or on more data.'],
  ['Run', 'One execution at one commit. Always the time axis.'],
  ['Measure', 'Status, score, duration or a metric. Score is how well, from 0 to 1.'],
  ['Trend', 'The last 5 runs against those before: worse, better or steady.'],
] as const;

const Words = () => (
  <div className='grid flex-1 grid-cols-2 gap-16'>
    <div>
      <h2 className='pb-4 text-base text-fg-muted'>Where a test is</h2>
      <ul className='flex flex-col gap-6'>
        {TREE.map(({ icon, name, word, text }, depth) => (
          <li key={word} style={{ paddingInlineStart: depth * 32 }}>
            <span className='flex items-center gap-2'>
              <Icon.Icon icon={icon} classNames='text-fg-muted' />
              <span className='font-semibold'>{name}</span>
            </span>
            <span className='ps-7 text-lg text-fg-muted'>
              {word}. {text}
            </span>
          </li>
        ))}
      </ul>
    </div>
    <div>
      <h2 className='pb-4 text-base text-fg-muted'>What is said about it</h2>
      <dl className='flex flex-col gap-4'>
        {WORDS.map(([word, text]) => (
          <div key={word}>
            <dt className='font-semibold'>{word}</dt>
            <dd className='text-lg text-fg-muted'>{text}</dd>
          </div>
        ))}
      </dl>
    </div>
  </div>
);

const Steps = ({ steps }: { steps: readonly (readonly [title: string, text: ReactNode])[] }) => (
  <ol className='flex flex-col gap-7'>
    {steps.map(([title, text], index) => (
      <li key={title} className='flex gap-6'>
        <span className='w-8 shrink-0 text-3xl font-semibold tabular-nums text-fg-muted'>{index + 1}</span>
        <div>
          <h2 className='font-semibold'>{title}</h2>
          <div className='text-fg-muted'>{text}</div>
        </div>
      </li>
    ))}
  </ol>
);

const Code = ({ children }: { children: string }) => (
  <pre className='mt-2 rounded-sm bg-group-surface p-3 font-mono text-base text-fg'>{children}</pre>
);

const SLIDES: Slide[] = [
  {
    title: 'QA: every test, every run',
    content: (
      <div className='flex dx-grow flex-col gap-6'>
        <p className='max-w-4xl text-fg-muted'>
          CI and your own machine push what their tests did to one service. This plugin shows it in Composer: what is
          broken now, what is getting worse, and since which commit.
        </p>
        <div className='dx-grow'>
          <img
            src={overviewUrl}
            alt='The overview of the test results'
            className='max-h-full max-w-full rounded-md border border-separator'
          />
        </div>
      </div>
    ),
  },
  {
    title: 'Four questions, four views',
    content: (
      <Table
        head={['You ask', 'You open', 'It shows']}
        rows={[
          [
            'Is something broken, and since when?',
            <b key='view'>Testing</b>,
            'An overview: what needs someone, and how the rest does',
          ],
          ['How do my package’s tests do?', <b key='view'>Tests</b>, 'Every test by package, by run or by metric'],
          [
            'Is what our specs promise tested?',
            <b key='view'>Flows</b>,
            'The same table by flow, with those no test covers',
          ],
          ['What happened in this run?', <b key='view'>The detail</b>, 'One test: history, commits, stages, budgets'],
        ]}
      />
    ),
  },
  { title: 'The words', content: <Words /> },
  {
    title: 'Testing: what needs someone',
    content: (
      <ScreenshotSlide
        src={overviewUrl}
        alt='The overview of the test results'
        notes={[
          ['Broken now', 'With the commit that did it, or how many it can be.'],
          ['Flaky and worse', 'How often it is flaky, or how far it moved and in which stage.'],
          ['Your board', 'Drag and resize the tiles. This browser remembers where you put them.'],
        ]}
      />
    ),
  },
  {
    title: 'What broke it: the commits in between',
    content: (
      <ScreenshotSlide
        tall
        src={commitsUrl}
        alt='The commits a failing test ran on, with the four that can have broken it marked'
        notes={[
          ['The suspects are in red', 'Every commit after the last run that passed, up to the first that failed.'],
          [
            'One, or one of several',
            'When every commit is tested there is one. Otherwise you see how many to look at.',
          ],
          ['Marks are runs', 'On the commit each one tested. Click its date to see that run.'],
          ['No guesses', 'If both runs tested the same commit, or the history has a gap, it says so.'],
        ]}
      />
    ),
  },
  {
    title: 'Tests: every test against every run',
    content: (
      <ScreenshotSlide
        src={testsUrl}
        alt='The tests by package in a table, with a column for each run'
        notes={[
          ['Rows are the code', 'Packages, suites and tests. The button on a row shows only that one.'],
          ['Score, then its trend', 'The latest score is always there. The trend joins it from the second run.'],
          ['Cells are a measure', 'Status, score, duration or any metric, in every run.'],
        ]}
      />
    ),
  },
  {
    title: 'By metric: how much does it cost now?',
    content: (
      <ScreenshotSlide
        src={metricsUrl}
        alt='The same tests with a column for each metric'
        notes={[
          ['Columns are metrics', 'The latest value of each. Switch at the start of the toolbar.'],
          ['Tint is the change', 'Red or green by how far a value is from the usual one of its row.'],
          ['Mostly performance', 'Other tests report a status and a duration, and no metrics.'],
        ]}
      />
    ),
  },
  {
    title: 'Flows: is what the specs promise tested?',
    content: (
      <ScreenshotSlide
        src={flowsUrl}
        alt='The flows of the specs in a table, those without a test or a run marked'
        notes={[
          ['Rows are the specs', 'Every flow a spec tells, under the package it is of.'],
          ['Gaps stay in sight', '“no test” has none yet, and “no runs” has one that never ran.'],
          ['Demos', 'A recorded walk through the flow, to watch where it belongs.'],
        ]}
      />
    ),
  },
  {
    title: 'The detail: one test, one run',
    content: (
      <ScreenshotSlide
        tall
        src={detailUrl}
        alt='The detail of a test that got slower'
        notes={[
          ['Stages', 'When each began, how long it took and whether it is changing. Choose one to look only at it.'],
          ['Budgets', 'Which targets and limits were missed, and by how much.'],
          ['Charts', 'One for each metric. A dot is a run, the line is the trend, and what is in the band is noise.'],
          ['What it left', 'Video, trace, log, and the commit and machine it ran on.'],
        ]}
      />
    ),
  },
  {
    title: 'How results get in',
    content: (
      <Steps
        steps={[
          ['Tests write reports', 'Vitest, Playwright and the performance harness all end in one format.'],
          [
            'CI pushes them',
            'Check and the performance nightly do it last. A failed push is a warning, never a red build.',
          ],
          [
            'So can you',
            <Code key='code'>
              {['moon run echo:test', 'DX_QA_URL=<address> DX_QA_TOKEN=<token that may write> pnpm qa:push'].join('\n')}
            </Code>,
          ],
        ]}
      />
    ),
  },
  {
    title: 'Connect it in Composer',
    content: (
      <Steps
        steps={[
          ['Turn on the QA plugin', 'In the plugin registry.'],
          ['Add a connection', 'In the space’s settings, under Connections, choose “QA service”.'],
          [
            'Paste a token',
            'One that may only read is enough. The address is filled in, and a wrong token is refused.',
          ],
          [
            'Open “Testing”',
            'It is under Development in the space’s tree, with “Tests” and “Flows” in it. No object is created.',
          ],
        ]}
      />
    ),
  },
  {
    title: 'The other half: test plans',
    content: (
      <div className='flex max-w-4xl flex-col gap-6'>
        <p>
          The plugin also keeps test plans that a person or an agent works through by hand. These are objects in the
          space, and need no service.
        </p>
        <Table
          head={['Object', 'What it is']}
          rows={[
            [<b key='name'>Test plan</b>, 'A list of cases, written by hand or made from a spec’s QA section'],
            [<b key='name'>Test case</b>, 'Steps to do, and what to expect of each'],
            [<b key='name'>Test run</b>, 'One pass through a plan, with a result and evidence for each case'],
          ]}
        />
      </div>
    ),
  },
];

/** What the plugin is for, in slides. The title sorts it before the plugin's other stories. */
const meta: Meta<typeof Deck> = {
  title: 'plugins/plugin-qa/about/Deck',
  component: Deck,
  decorators: [withTheme(), withLayout({ layout: 'fullscreen' })],
  parameters: { layout: 'fullscreen', translations, controls: { disable: true } },
  args: { slides: SLIDES },
};

export default meta;

type Story = StoryObj<typeof Deck>;

export const Default: Story = {};

/** The arrow keys walk the deck and stop at its ends. */
export const Keys: Story = {
  tags: ['!dev'],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.keyboard('{ArrowLeft}');
    await expect(canvas.getByRole('heading', { level: 1 })).toHaveTextContent(SLIDES[0].title);
    await userEvent.keyboard('{ArrowRight}');
    await expect(canvas.getByRole('heading', { level: 1 })).toHaveTextContent(SLIDES[1].title);
    await userEvent.keyboard(`{ArrowRight>${SLIDES.length}/}`);
    await expect(canvas.getByRole('heading', { level: 1 })).toHaveTextContent(SLIDES[SLIDES.length - 1].title);
  },
};
