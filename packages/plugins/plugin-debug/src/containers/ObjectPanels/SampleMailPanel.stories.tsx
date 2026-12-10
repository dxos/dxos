//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import * as Effect from 'effect/Effect';
import React from 'react';
import { expect, userEvent, within } from 'storybook/test';

import { withPluginManager } from '@dxos/app-framework/testing';
import { Feed, Filter, Tag } from '@dxos/echo';
import { useQuery } from '@dxos/echo-react';
import { ClientPlugin, initializeIdentity } from '@dxos/plugin-client/testing';
import * as Mailbox from '@dxos/plugin-inbox/Mailbox';
import { SpacePlugin } from '@dxos/plugin-space/testing';
import * as CorePlugins from '@dxos/plugin-testing/CorePlugins';
import * as StorybookPlugin from '@dxos/plugin-testing/StorybookPlugin';
import { useSpaces } from '@dxos/react-client/echo';
import { Loading, withLayout } from '@dxos/react-ui/testing';
import { TagIndex } from '@dxos/schema';
import { Message } from '@dxos/types';

import * as DebugPlugin from '#meta';
import { translations } from '#translations';

import { DebugNamespace } from '../../namespace.ts';
import { SampleMailPanel } from './SampleMailPanel.tsx';

const DefaultStory = () => {
  const [space] = useSpaces();
  const [mailbox] = useQuery(space?.db, Filter.type(Mailbox.Mailbox));
  if (!mailbox) {
    return <Loading />;
  }

  return <SampleMailPanel object={mailbox} />;
};

const meta = {
  title: 'plugins/plugin-debug/containers/SampleMailPanel',
  render: DefaultStory,
  decorators: [
    withLayout({ layout: 'column' }),
    withPluginManager(() => ({
      plugins: [
        ...CorePlugins.make(),
        StorybookPlugin.make({}),
        ClientPlugin.make({
          types: [Feed.Feed, Mailbox.Mailbox, Message.Message, Tag.Tag, TagIndex.TagIndex],
          onClientInitialized: ({ client }) =>
            Effect.gen(function* () {
              const { defaultSpace } = yield* initializeIdentity(client);
              defaultSpace.db.add(Mailbox.make({ name: 'Inbox' }));
            }),
        }),
        // Resolves the space an operation is invoked in.
        SpacePlugin.make({}),
        // Contributes the `AddSampleMail` handler the panel invokes.
        DebugPlugin.make(),
      ],
    })),
  ],
  parameters: {
    layout: 'fullscreen',
    translations,
  },
} satisfies Meta<typeof DefaultStory>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Pick a count and a dataset, then add the mail to the mailbox's feed. */
export const Default: Story = {};

/** Adds the default count of Inbox triage mail and waits for the toast that reports it. */
export const AddsMail: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const add = await canvas.findByTestId('debug.sampleMail.add', undefined, { timeout: 20_000 });
    await userEvent.click(add);
    // Toasts render in a viewport outside the story canvas, and may still be animating in when found.
    const page = within(canvasElement.ownerDocument.body);
    const toast = await page.findByTestId(`${DebugNamespace.key}/sample-mail`, undefined, { timeout: 20_000 });
    await expect(toast).toHaveAttribute('data-state', 'open');
  },
};
