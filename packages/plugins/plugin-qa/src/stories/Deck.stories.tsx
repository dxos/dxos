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
import gridUrl from './assets/grid.webp';
import trendsUrl from './assets/trends.webp';
import triageUrl from './assets/triage.webp';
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
  ['Kind', 'Unit, browser, storybook, e2e or performance. A filter and an icon, not a place.'],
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
            src={triageUrl}
            alt='The test results that need someone'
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
            <b key='view'>Test results</b>,
            'Only what needs someone, by what it needs',
          ],
          ['How do my package’s tests do?', <b key='view'>All tests</b>, 'Every test against every run'],
          ['Is it getting slower, and which part?', <b key='view'>Trends</b>, 'A chart for each part or metric'],
          ['What happened in this run?', <b key='view'>The detail</b>, 'One test: history, commits, stages, budgets'],
        ]}
      />
    ),
  },
  { title: 'The words', content: <Words /> },
  {
    title: 'Test results: what needs someone',
    content: (
      <ScreenshotSlide
        src={triageUrl}
        alt='The test results that need someone'
        notes={[
          ['Broken now', 'With the commit that did it, or how many it can be.'],
          ['Flaky and worse', 'How often it is flaky, or how far it moved and in which stage.'],
          ['Healthy', 'Everything else, folded away by package.'],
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
    title: 'All tests: every test against every run',
    content: (
      <ScreenshotSlide
        src={gridUrl}
        alt='The grid of all tests'
        notes={[
          ['Rows are the tree', 'What went wrong is open, and the rest is one quiet row.'],
          ['Columns are runs', 'Or the metrics of one run, or the score alone.'],
          ['Cells are a measure', 'Status, score, duration or any metric.'],
        ]}
      />
    ),
  },
  {
    title: 'Trends: is it getting worse?',
    content: (
      <ScreenshotSlide
        src={trendsUrl}
        alt='The charts of the stages of one test'
        notes={[
          ['A dot is a run', 'Point at one to see its commit, and click to select it.'],
          ['A line is the trend', 'It turns red or green where it leaves what was normal.'],
          ['The band is the variance', 'A dot inside it is noise.'],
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
          ['History', 'Click a run to see that one instead.'],
          ['Stages', 'When each began, how long it took and whether it is changing.'],
          ['Budgets', 'Which targets and limits were missed, and by how much.'],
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
            'Open “Test results”',
            'It is in the space’s tree, with “All tests” and “Trends” under it. No object is created.',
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
