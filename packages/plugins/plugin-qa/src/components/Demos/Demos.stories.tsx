//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import * as Effect from 'effect/Effect';
import React, { useEffect, useMemo, useState } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import * as Service from '@dxos/compute/Service';
import * as ServiceStub from '@dxos/compute/ServiceStub';
import { type Artifact, type QaService, type RunReport } from '@dxos/qa';
import { makeMemoryClient, seedDemos, seedReports } from '@dxos/qa/testing';
import { withLayout, withTheme } from '@dxos/react-ui/testing';

import { translations } from '#translations';

import { CHAPTER_MS, drawStill, recordVideo } from '../../testing/recording.ts';
import { seedFlows } from '../../testing/seed.ts';
import { CommitsProvider } from '../Commits/index.ts';
import { QaDashboard } from '../Dashboard/index.ts';
import { DEMOS_PAGE } from '../queries.ts';
import { Demos } from './Demos.tsx';
import { type DemosLayout } from './layout.ts';

const reports = seedReports();
const recorded = seedDemos(reports);

const artifact = (kind: Artifact['kind'], name: string, url: string): Artifact => ({
  name,
  kind,
  contentType: 'application/octet-stream',
  sha256: name,
  size: 184_000,
  url,
});

/** The seeded demos with the files they lack; the last keeps none, as one sent without them does. */
const withFiles = (video: string): RunReport[] =>
  recorded.map((report, index) => ({
    ...report,
    tests: report.tests.map((test) => {
      const chapters = (test.stages ?? []).map(({ name }) => name);
      return index === recorded.length - 1
        ? test
        : {
            ...test,
            // The video drawn has a chapter a second.
            stages: test.stages?.map((stage, chapter) => ({ ...stage, offsetMs: chapter * CHAPTER_MS })),
            artifacts: [
              artifact('video', 'video.webm', video),
              artifact('screenshot', 'poster.png', drawStill(chapters, 0.5)),
            ],
          };
    }),
  }));

const useVideo = (): string | undefined => {
  const [video, setVideo] = useState<string>();
  useEffect(
    () =>
      Effect.runCallback(recordVideo(recorded[0].tests[0].stages?.map(({ name }) => name) ?? ['demo']), {
        onExit: (exit) => {
          if (exit._tag === 'Success') {
            setVideo(exit.value);
          }
        },
      }),
    [],
  );
  return video;
};

type StoryArgs = { layout?: DemosLayout };

const Recorded = ({ video, layout: initial = 'cards' }: StoryArgs & { video: string }) => {
  const [layout, setLayout] = useState(initial);
  const [chosenId, setChosenId] = useState<string>();
  const client = useMemo(() => makeMemoryClient([...reports, ...withFiles(video)]), [video]);
  const { demos } = useMemo(() => Effect.runSync(client.listDemos({})), [client]);
  const runs = useMemo(() => demos.map(({ run }) => run), [demos]);
  return (
    <CommitsProvider client={client} runs={runs}>
      <Demos
        demos={demos}
        flows={seedFlows}
        layout={layout}
        onLayoutChange={setLayout}
        chosenId={chosenId}
        onChosenChange={setChosenId}
      />
    </CommitsProvider>
  );
};

const DefaultStory = (args: StoryArgs) => {
  const video = useVideo();
  return video ? <Recorded {...args} video={video} /> : <p className='p-4'>Recording a video…</p>;
};

/** The dashboard over a service, which is what reads page by page and says why there is nothing. */
const ServiceStory = ({ client }: { client: QaService.Reader }) => (
  <QaDashboard client={client} design='demos' flows={seedFlows} />
);

const meta = {
  title: 'plugins/plugin-qa/components/Demos',
  render: DefaultStory,
  decorators: [withTheme(), withLayout({ layout: 'fullscreen', classNames: 'flex bg-base-surface' })],
  parameters: { layout: 'fullscreen', translations },
} satisfies Meta<StoryArgs>;

export default meta;

type Story = StoryObj<typeof meta>;

const [{ path }] = recorded[0].tests;
const NEWEST = path[path.length - 1];

export const Cards: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const cards = await canvas.findAllByTestId('qa.demos.card', undefined, { timeout: 10_000 });
    await expect(cards).toHaveLength(recorded.length);
    await expect(cards[0]).toHaveTextContent(NEWEST);
    await userEvent.click(canvas.getByRole('radio', { name: 'List' }));
    await expect((await canvas.findAllByTestId('qa.demos.row'))[0]).toHaveTextContent(NEWEST);
    await userEvent.click(canvas.getByRole('radio', { name: 'Cards' }));
    await expect(await canvas.findAllByTestId('qa.demos.card')).toHaveLength(recorded.length);
  },
};

export const List: Story = { args: { layout: 'list' } };

/** The chosen demo beside the others, with its chapters and its page. */
export const Player: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click((await canvas.findAllByTestId('qa.demos.card', undefined, { timeout: 10_000 }))[0]);
    const chapters = await canvas.findByRole('group', { name: 'Chapters' });
    await expect(within(chapters).getAllByRole('button')).toHaveLength(recorded[0].tests[0].stages?.length ?? 0);
    await expect(canvas.getByRole('link', { name: 'Open the demo’s page' })).toHaveAttribute(
      'href',
      recorded[0].run.url,
    );
  },
};

/** The same, from the list. */
export const PlayerFromList: Story = {
  args: { layout: 'list' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const rows = await canvas.findAllByTestId('qa.demos.row', undefined, { timeout: 10_000 });
    await userEvent.click(rows[rows.length - 1]);
    await expect(await canvas.findByText('The recording is not in the QA service.')).toBeInTheDocument();
  },
};

/** More than one page: the older ones are read when asked for. The results are never read. */
export const Older: Story = {
  render: () => (
    <ServiceStory
      client={{
        ...makeMemoryClient([
          ...reports,
          ...Array.from({ length: DEMOS_PAGE + 5 }, (_, index): RunReport => {
            const startedAt = new Date(Date.parse(recorded[0].run.startedAt) - index * 3_600_000).toISOString();
            const id = `demo-${index}`;
            return { ...recorded[0], id, run: { ...recorded[0].run, id, startedAt } };
          }),
        ]),
        getMatrix: () => Effect.never,
      }}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: 'Show older' }));
    await waitFor(() => expect(canvas.getAllByRole('option')).toHaveLength(DEMOS_PAGE + 5));
    await expect(canvas.queryByRole('button', { name: 'Show older' })).toBeNull();
  },
};

export const Empty: Story = {
  render: () => <ServiceStory client={makeMemoryClient(reports)} />,
  play: async ({ canvasElement }) => {
    await expect(await within(canvasElement).findByText(/No demos yet/)).toBeInTheDocument();
  },
};

/** The service deployed is from before there was a list of demos. */
export const OlderService: Story = {
  render: () => (
    <ServiceStory
      client={{
        ...makeMemoryClient(reports),
        listDemos: () =>
          Effect.fail(
            new Service.CallError({
              cause: new ServiceStub.ResponseError({ context: { status: 404, code: 'member-not-found' } }),
            }),
          ),
      }}
    />
  ),
  play: async ({ canvasElement }) => {
    await expect(await within(canvasElement).findByText(/has no list of demos/)).toBeInTheDocument();
  },
};
