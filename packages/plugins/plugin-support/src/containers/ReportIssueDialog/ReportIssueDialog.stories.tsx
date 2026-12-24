//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import * as Effect from 'effect/Effect';
import React from 'react';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';

import * as Capability from '@dxos/app-framework/Capability';
import * as Plugin from '@dxos/app-framework/Plugin';
import { withPluginManager } from '@dxos/app-framework/testing';
import { DXN } from '@dxos/keys';
import type * as Observability from '@dxos/observability/Observability';
import { ClientPlugin, initializeIdentity } from '@dxos/plugin-client/testing';
import * as ObservabilityCapabilities from '@dxos/plugin-observability/ObservabilityCapabilities';
import * as CorePlugins from '@dxos/plugin-testing/CorePlugins';
import { Config } from '@dxos/react-client';
import * as Dialog from '@dxos/react-ui/Dialog';
import { withLayout, withTheme } from '@dxos/react-ui/testing';

import SupportConfig from '#meta';
import { translations } from '#translations';
import { SupportCapabilities } from '#types';

import type * as ReportOutbox from '../../outbox/ReportOutbox.ts';
import { ReportIssueDialog } from './ReportIssueDialog.tsx';

const requested = fn<(url: string, body: BodyInit | null | undefined) => void>();

const SERVICE_URL = 'https://support.invalid';

const enqueued = fn<(options: ReportOutbox.EnqueueOptions) => void>();

const StoryOutboxPlugin = Plugin.define(
  Plugin.makeMeta({ key: DXN.make('org.dxos.story.reportOutbox'), name: 'Story Report Outbox' }),
).pipe(
  Plugin.addModule({
    id: 'report-outbox',
    provides: [SupportCapabilities.ReportOutbox],
    activate: () =>
      Effect.succeed([
        Capability.contribute(SupportCapabilities.ReportOutbox, {
          enqueue: (options) => Effect.sync(() => enqueued(options)),
        }),
      ]),
  }),
  Plugin.make,
);

const observability = {
  support: {
    uploadLogs: async () => 'logs/1',
    exportLogs: async () => new Blob(['{}'], { type: 'application/gzip' }),
    flushLogs: async () => {},
    sessionContext: () => ({ distinctId: 'story', widgetSessionId: 'w-1' }),
  },
} as unknown as Observability.Observability;

const StoryObservabilityPlugin = Plugin.define(
  Plugin.makeMeta({ key: DXN.make('org.dxos.story.reportObservability'), name: 'Story Observability' }),
).pipe(
  Plugin.addModule({
    id: 'observability',
    provides: [ObservabilityCapabilities.Observability],
    activate: () => Effect.succeed([Capability.contribute(ObservabilityCapabilities.Observability, observability)]),
  }),
  Plugin.make,
);

/** The module Composer runs, storing reports in the client's own SQLite. */
const RealOutboxPlugin = Plugin.define(
  Plugin.makeMeta({ key: DXN.make('org.dxos.story.realReportOutbox'), name: 'Real Report Outbox' }),
).pipe(Plugin.addModule(Plugin.getModule(SupportConfig, 'ReportOutbox')), Plugin.make);

const withOutbox = (outbox: Plugin.Plugin) =>
  withPluginManager({
    plugins: [
      ...CorePlugins.make(),
      ClientPlugin.make({
        config: new Config({
          version: 1,
          runtime: {
            app: { env: { DX_DISCORD_SERVICE_URL: SERVICE_URL, DX_IMAGE_SERVICE_URL: `${SERVICE_URL}/image` } },
          },
        }),
        onClientInitialized: ({ client }) => initializeIdentity(client).pipe(Effect.asVoid),
      }),
      StoryObservabilityPlugin(),
      outbox,
    ],
  });

/** Ticks the screenshot, types one line and presses Enter. */
const report = async (canvasElement: HTMLElement) => {
  const body = within(canvasElement.ownerDocument.body);
  const title = await body.findByTestId('title', undefined, { timeout: 6_000 });
  await waitFor(() => expect(title).toHaveFocus());
  // Alerts until the identity is ready.
  await waitFor(() => expect(body.queryByRole('alert')).toBeNull(), { timeout: 6_000 });
  await userEvent.click(await body.findByTestId('image'));
  await userEvent.click(title);
  await userEvent.type(title, 'Sidebar flickers{Enter}');
};

const DefaultStory = () => (
  <Dialog.Root open>
    <p>The view behind the dialog.</p>
    <ReportIssueDialog />
  </Dialog.Root>
);

const meta = {
  title: 'plugins/plugin-support/containers/ReportIssueDialog',
  component: ReportIssueDialog,
  render: DefaultStory,
  decorators: [withTheme(), withLayout({ layout: 'fullscreen' })],
  parameters: { layout: 'fullscreen', translations },
} satisfies Meta<typeof ReportIssueDialog>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {
  decorators: [withOutbox(StoryOutboxPlugin())],
};

export const Submit: Story = {
  tags: ['test'],
  decorators: [withOutbox(StoryOutboxPlugin())],
  play: async ({ canvasElement }) => {
    enqueued.mockClear();
    await report(canvasElement);
    await waitFor(() => expect(enqueued).toHaveBeenCalledTimes(1), { timeout: 4_000 });
    const [{ payload, screenshot }] = enqueued.mock.calls[0];
    await expect(payload).toMatchObject({ title: 'Sidebar flickers', body: 'Sidebar flickers', includeLogs: true });
    await expect((await screenshot)?.type).toBe('image/jpeg');
  },
};

/** The whole path through the client's SQLite to the support service, which is stubbed. */
export const Files: Story = {
  tags: ['test'],
  decorators: [withOutbox(RealOutboxPlugin())],
  beforeEach: () => {
    const original = window.fetch;
    window.fetch = async (input, init) => {
      const url = input instanceof Request ? input.url : String(input);
      if (!url.startsWith(SERVICE_URL)) {
        return original(input, init);
      }
      requested(url, init?.body);
      return Response.json(
        url.startsWith(`${SERVICE_URL}/issue/files`)
          ? { url: `https://uploads.invalid/${new URL(url).searchParams.get('name')}` }
          : { reportId: 'r-1', issueId: 'i-1', issueIdentifier: 'DX-1', issueUrl: 'https://linear.invalid/DX-1' },
      );
    };
    return () => {
      window.fetch = original;
    };
  },
  play: async ({ canvasElement }) => {
    requested.mockClear();
    await report(canvasElement);
    const issue = await waitFor(
      () => {
        const call = requested.mock.calls.find(([url]) => url === `${SERVICE_URL}/issue`);
        if (!call) {
          throw new Error('no issue filed');
        }
        return JSON.parse(String(call[1]));
      },
      { timeout: 6_000 },
    );
    await expect(issue).toMatchObject({
      title: 'Sidebar flickers',
      screenshotUrl: 'https://uploads.invalid/screenshot.jpg',
      logUrl: 'https://uploads.invalid/composer-logs.ndjson.gz',
    });
    const upload = requested.mock.calls.find(([url]) => url.endsWith('screenshot.jpg'))?.[1];
    // Decodes only if the picture came back from the database intact.
    const picture = await createImageBitmap(upload instanceof Blob ? upload : new Blob());
    await expect(picture.width).toBeGreaterThan(0);
  },
};
