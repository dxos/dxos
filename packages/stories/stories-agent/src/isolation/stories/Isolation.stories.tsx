//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import { translations as inboxTranslations } from '@dxos/plugin-inbox/translations';
import { translations as menuTranslations } from '@dxos/react-ui-menu/translations';
import { translations as taskTranslations } from '@dxos/react-ui-task/translations';
import { translations as traceTranslations } from '@dxos/react-ui-trace/translations';
import { withLayout, withTheme } from '@dxos/react-ui/testing';

import { Desk, DeskProvider, type DeskProviderProps } from '../components/index.ts';
import { PUBLICATION } from '../fixtures/index.ts';

type StoryArgs = Pick<DeskProviderProps, 'pace' | 'interval' | 'initial'>;

const DefaultStory = (props: StoryArgs) => (
  <DeskProvider {...props}>
    <Desk />
  </DeskProvider>
);

const meta = {
  title: 'stories/stories-agent/Isolation',
  render: DefaultStory,
  decorators: [withTheme(), withLayout({ layout: 'fullscreen' })],
  parameters: {
    layout: 'fullscreen',
    controls: { disable: true },
    translations: [...inboxTranslations, ...menuTranslations, ...taskTranslations, ...traceTranslations],
  },
} satisfies Meta<typeof DefaultStory>;

export default meta;

type Story = StoryObj<typeof meta>;

/** An advisory firm's desk for three clients. See the README in `src/isolation` for how to drive it. */
export const Default: Story = {};

const TIMEOUT = { timeout: 30_000 };

/** The desk, driven: a routed answer, an exception the operator resolves, the fan-out of a new rule, and a reset. */
export const Test: Story = {
  args: { pace: 0 },
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);
    const send = async () => userEvent.click(await canvas.findByTestId('desk.send', {}, TIMEOUT));
    const open = async (name: RegExp) => userEvent.click(canvas.getByRole('tab', { name }));

    await step('The rule routes an email and its client agent answers it', async () => {
      await send();
      await waitFor(
        () => expect(canvas.getByTestId('inbox.message.status').textContent).toBe('Reply drafted'),
        TIMEOUT,
      );
    });

    await step('An incident waits for the operator, who accepts the proposed reply', async () => {
      await send();
      await send();
      await waitFor(() => expect(canvas.getByRole('tab', { name: /Exceptions \(1\)/ })).toBeTruthy(), TIMEOUT);
      await open(/Exceptions/);
      await userEvent.click(await canvas.findByRole('button', { name: /Use the proposed reply/ }, TIMEOUT));
      await waitFor(() => expect(canvas.queryAllByTestId('desk.exceptions.item')).toHaveLength(0), TIMEOUT);
    });

    await step('An agent asks the Rules analyst, and its answer reaches the client', async () => {
      await open(/Master/);
      await send();
      await send();
      await userEvent.click(await canvas.findByText('A branch', {}, TIMEOUT));
      await waitFor(() => expect(canvas.getByText('Ask the Rules analyst')).toBeTruthy(), TIMEOUT);
      await waitFor(() => expect(canvas.getAllByTestId('desk.citation.rulebook')).toHaveLength(1), TIMEOUT);
      await userEvent.click(canvas.getByTestId('desk.clear'));
    });

    await step('A new rule gives every client an assessment of its own', async () => {
      await open(/Master/);
      await userEvent.click(canvas.getByTestId('desk.publish'));
      await waitFor(
        () => expect(within(canvas.getByTestId('desk.master')).getAllByText(PUBLICATION.title)).toHaveLength(3),
        TIMEOUT,
      );
    });

    await step('A reset starts from nothing', async () => {
      await userEvent.click(canvas.getByTestId('desk.reset'));
      await waitFor(() => expect(canvas.getByText('No tasks yet.')).toBeTruthy(), TIMEOUT);
      await expect(canvas.queryAllByTestId('inbox.message.row')).toHaveLength(0);
    });
  },
};
