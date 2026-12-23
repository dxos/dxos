//
// Copyright 2025 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import { withPluginManager } from '@dxos/app-framework/testing';
import * as CorePlugins from '@dxos/plugin-testing/CorePlugins';
import * as StorybookPlugin from '@dxos/plugin-testing/StorybookPlugin';
import * as Dialog from '@dxos/react-ui/Dialog';
import { withLayout } from '@dxos/react-ui/testing';

import * as NavTreePlugin from '#meta';
import { translations } from '#translations';

import { CommandsDialogContent } from './CommandsDialogContent.tsx';

const DefaultStory = () => (
  <Dialog.Root defaultOpen>
    <CommandsDialogContent />
  </Dialog.Root>
);

const meta = {
  title: 'plugins/plugin-navtree/containers/CommandsDialogContent',
  component: CommandsDialogContent,
  render: DefaultStory,
  decorators: [
    withLayout({ layout: 'fullscreen' }),
    withPluginManager({
      plugins: [...CorePlugins.make(), StorybookPlugin.make({}), NavTreePlugin.make()],
    }),
  ],
  tags: ['test'],
  parameters: {
    layout: 'fullscreen',
    translations,
  },
} satisfies Meta<typeof CommandsDialogContent>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** The palette opens with the caret in the search input, not on the action bar's close button. */
export const TestAutoFocus: Story = {
  play: async () => {
    const body = within(document.body);
    const input = await body.findByRole('combobox');
    await waitFor(() => expect(input).toHaveFocus());
  },
};

/** Escape dismisses the palette even with a query typed. */
export const TestEscapeCloses: Story = {
  play: async () => {
    const body = within(document.body);
    const input = await body.findByRole('combobox');
    await waitFor(() => expect(input).toHaveFocus());
    await userEvent.type(input, 'set');
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(body.queryByRole('combobox')).toBeNull());
  },
};
