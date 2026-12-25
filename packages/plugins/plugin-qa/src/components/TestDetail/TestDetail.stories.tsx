//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import * as Effect from 'effect/Effect';
import React, { useEffect, useMemo, useState } from 'react';
import { expect, userEvent, within } from 'storybook/test';

import * as Service from '@dxos/compute/Service';
import { type Artifact, type QaService, REPORT_FORMAT, type RunReport, type TestResult, testId } from '@dxos/qa';
import { makeMemoryClient, seedReports } from '@dxos/qa/testing';
import { withLayout, withTheme } from '@dxos/react-ui/testing';

import { type Selection } from '#model';
import { translations } from '#translations';

import { QaNamespace } from '../../namespace.ts';
import { TestDetailPanel } from './TestDetailPanel.tsx';
import { testDetailTranslations } from './translations.ts';

const PROJECTS = testId({ path: ['@dxos/composer-app', 'Projects with tasks'], variant: 'chromium' });
const DOCUMENT = testId({ path: ['@dxos/composer-app', 'Large document'], variant: 'chromium' });
const REPLY = testId({ path: ['@dxos/composer-e2e', 'Inbox', 'sends a reply'], variant: 'webkit' });
const UNIT = testId({ path: ['@dxos/echo', 'Query', 'filters by type'] });
const CURSOR = testId({ path: ['@dxos/echo-client', 'Replication', 'resumes from a stored cursor'] });
const RECORDED = testId({ path: ['@dxos/composer-e2e', 'Demo', 'opens a space'], variant: 'chromium' });

const REPLY_ERROR = {
  message: [
    "TimeoutError: locator('[data-testid=inbox.send]') was not visible after 5000ms",
    'Call log:',
    "  - waiting for locator('[data-testid=inbox.send]') to be visible",
    '  - 12 × locator resolved to hidden <button data-testid="inbox.send" aria-disabled="true">Send</button>',
  ].join('\n'),
  stack: [
    '    at InboxPage.send (packages/e2e/composer-e2e/src/playwright/inbox-page.ts:88:31)',
    '    at packages/e2e/composer-e2e/src/playwright/inbox.spec.ts:42:17',
  ].join('\n'),
};

const seeded = makeMemoryClient(
  seedReports().map((report) => ({
    ...report,
    tests: report.tests.map((test) =>
      testId(test) === REPLY && test.error ? { ...test, line: 42, error: REPLY_ERROR } : test,
    ),
  })),
);

const CHAPTERS = ['boot', 'create a space', 'open the space'];
const CHAPTER_MS = 1000;
const FRAME = { width: 480, height: 270 };

const draw = (canvas: HTMLCanvasElement, chapter: number, progress: number) => {
  const context = canvas.getContext('2d');
  if (context) {
    context.fillStyle = ['#1e3a5f', '#1f4d3a', '#4a2f5c'][chapter] ?? '#333';
    context.fillRect(0, 0, FRAME.width, FRAME.height);
    context.fillStyle = '#fff';
    context.font = '28px sans-serif';
    context.fillText(`${chapter + 1}. ${CHAPTERS[chapter]}`, 32, 140);
    context.fillRect(0, FRAME.height - 6, FRAME.width * progress, 6);
  }
};

const makeCanvas = () => Object.assign(document.createElement('canvas'), FRAME);

const makeScreenshot = (chapter: number): string => {
  const canvas = makeCanvas();
  draw(canvas, chapter, (chapter + 1) / CHAPTERS.length);
  return canvas.toDataURL('image/png');
};

/** Records a canvas, so the story has a video to seek and the repository has no binary. */
const recordVideo = Effect.callback<string>((resume) => {
  const canvas = makeCanvas();
  draw(canvas, 0, 0);
  const recorder = new MediaRecorder(canvas.captureStream(20));
  const chunks: Blob[] = [];
  const started = performance.now();
  const timer = setInterval(() => {
    const progress = (performance.now() - started) / (CHAPTERS.length * CHAPTER_MS);
    if (progress >= 1) {
      clearInterval(timer);
      recorder.stop();
    } else {
      draw(canvas, Math.floor(progress * CHAPTERS.length), progress);
    }
  }, 40);
  recorder.ondataavailable = ({ data }) => chunks.push(data);
  recorder.onstop = () => resume(Effect.succeed(URL.createObjectURL(new Blob(chunks, { type: recorder.mimeType }))));
  recorder.start();
  return Effect.sync(() => clearInterval(timer));
});

const artifact = (kind: Artifact['kind'], name: string, size: number, url?: string, stage?: string): Artifact => ({
  name,
  kind,
  contentType: 'application/octet-stream',
  sha256: name,
  size,
  ...(url ? { url } : {}),
  ...(stage ? { stage } : {}),
});

const recordedReports = (video: string): RunReport[] => {
  const reports = seedReports().filter(({ shard }) => shard === 'tests');
  return reports.slice(-8).map((report, index): RunReport => {
    const test: TestResult = {
      path: ['@dxos/composer-e2e', 'Demo', 'opens a space'],
      variant: 'chromium',
      kind: 'e2e',
      file: 'packages/e2e/composer-e2e/src/playwright/demo.spec.ts',
      line: 12,
      status: 'passed',
      durationMs: CHAPTERS.length * CHAPTER_MS + index * 20,
      score: 1,
      metrics: {},
      stages: CHAPTERS.map((name, chapter) => ({
        name,
        status: 'passed',
        offsetMs: chapter * CHAPTER_MS,
        durationMs: CHAPTER_MS,
        metrics: {},
      })),
      artifacts: [
        artifact('video', 'video.webm', 184_000, video),
        ...CHAPTERS.map((name, chapter) =>
          artifact('screenshot', `${chapter}.png`, 21_000, makeScreenshot(chapter), name),
        ),
        artifact('autocue', 'opens-a-space.autocue', 2_400_000, 'https://example.com/demo'),
        artifact('trace', 'trace.zip', 1_310_000, 'https://example.com/trace.zip'),
        artifact('log', 'console.log', 5_200),
      ],
    };
    return { ...report, format: REPORT_FORMAT, tests: [test] };
  });
};

type DefaultStoryProps = { client: QaService.Reader; selection: Selection };

const DefaultStory = ({ client, selection: initial }: DefaultStoryProps) => {
  const [selection, setSelection] = useState<Selection | undefined>(initial);
  // Closing would leave the story blank, so it returns to where it began.
  return (
    <TestDetailPanel
      client={client}
      selection={selection ?? initial}
      onSelectionChange={(next) => setSelection(next ?? initial)}
    />
  );
};

const useRecordedVideo = (): string | undefined => {
  const [video, setVideo] = useState<string>();
  useEffect(() => {
    const controller = new AbortController();
    Effect.runCallback(recordVideo, {
      signal: controller.signal,
      onExit: (exit) => {
        if (exit._tag === 'Success') {
          setVideo(exit.value);
        }
      },
    });
    return () => controller.abort();
  }, []);
  return video;
};

const RecordedStory = (props: DefaultStoryProps) => {
  const video = useRecordedVideo();
  const client = useMemo(() => video && makeMemoryClient(recordedReports(video)), [video]);
  return client ? (
    <DefaultStory {...props} client={client} />
  ) : (
    <p className='grow bg-base-surface p-4'>Recording a video…</p>
  );
};

const makeFailingClient = (failures: number): QaService.Reader => {
  let left = failures;
  return {
    ...seeded,
    getHistory: (query) =>
      Effect.suspend(() => (left-- > 0 ? Effect.fail(new Service.CallError()) : seeded.getHistory(query))).pipe(
        Effect.delay('400 millis'),
      ),
  };
};

const meta = {
  title: 'plugins/plugin-qa/components/TestDetail',
  render: DefaultStory,
  decorators: [withTheme(), withLayout({ layout: 'fullscreen' })],
  args: { client: seeded, selection: { testId: PROJECTS } },
  parameters: {
    layout: 'fullscreen',
    translations: [...translations, { 'en-US': { [QaNamespace.key]: testDetailTranslations } }],
  },
} satisfies Meta<typeof DefaultStory>;

export default meta;

type Story = StoryObj<typeof meta>;

/** One stage has been getting slower for two weeks. */
export const Regressed: Story = {};

export const RegressedStage: Story = { args: { selection: { testId: PROJECTS, stage: 'open project' } } };

export const Improved: Story = { args: { selection: { testId: DOCUMENT } } };

export const Failing: Story = { args: { selection: { testId: REPLY } } };

/** The commits it started failing with stand out, and a fold opens to the ones in it. */
export const FailingCommits: Story = {
  tags: ['!dev'],
  args: { selection: { testId: REPLY } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText('It started failing with one of these 4 commits.')).toBeInTheDocument();
    const commits = canvas.getByTestId('qa.detail.commits');
    await expect(commits.querySelectorAll('[data-suspect=true]')).toHaveLength(4);
    const before = commits.children.length;
    await userEvent.click(within(commits).getByRole('button', { name: /^100 commits/ }));
    await expect(commits.children).toHaveLength(before + 99);
    // The one suspect with a run, by its place: a date would depend on the time zone.
    const [, run] = within(commits).getAllByRole('button', { name: /: Failed$/ });
    await userEvent.click(run);
    await expect(run).toHaveAttribute('aria-pressed', 'true');
  },
};

/** It failed for a few runs and passes now. */
export const Fixed: Story = { args: { selection: { testId: CURSOR } } };

/** Nothing but a duration and a history. */
export const Unit: Story = { args: { selection: { testId: UNIT } } };

export const WithVideo: Story = { args: { selection: { testId: RECORDED } }, render: RecordedStory };

export const NotInRun: Story = { args: { selection: { testId: UNIT, runId: 'another' } } };

export const Loading: Story = { args: { client: { ...seeded, getHistory: () => Effect.never } } };

/** The first read fails, and the retry succeeds. */
export const Failure: Story = {
  render: (args) => {
    const [client] = useState(() => makeFailingClient(1));
    return <DefaultStory {...args} client={client} />;
  },
};

/** The history is there and the run's reports are not. */
export const RunUnavailable: Story = {
  args: { client: { ...seeded, getRun: () => Effect.fail(new Service.CallError()) } },
};
