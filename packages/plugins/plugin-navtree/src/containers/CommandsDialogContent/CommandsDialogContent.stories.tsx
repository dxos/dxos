//
// Copyright 2025 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import * as Effect from 'effect/Effect';
import React from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import * as Capability from '@dxos/app-framework/Capability';
import * as Plugin from '@dxos/app-framework/Plugin';
import { withPluginManager } from '@dxos/app-framework/testing';
import * as AppGraphBuilder from '@dxos/app-graph/AppGraphBuilder';
import * as AppGraphNode from '@dxos/app-graph/AppGraphNode';
import * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import * as GraphNodeMatcher from '@dxos/graph/GraphNodeMatcher';
import * as CorePlugins from '@dxos/plugin-testing/CorePlugins';
import * as StorybookPlugin from '@dxos/plugin-testing/StorybookPlugin';
import * as Dialog from '@dxos/react-ui/Dialog';
import { withLayout } from '@dxos/react-ui/testing';

import * as NavTreePlugin from '#meta';
import { translations } from '#translations';

import { CommandsDialogContent } from './CommandsDialogContent.tsx';

/** A group whose one action does not match the group's own name. */
const StoryActionsPlugin = Plugin.define({
  profile: { key: 'org.dxos.test.commandsDialog', name: 'CommandsDialog story' },
}).pipe(
  Plugin.addModule(
    Capability.inlineModule(
      'commands-dialog-story-graph',
      { provides: [AppCapabilities.AppGraphBuilder] },
      Effect.fnUntraced(function* () {
        const extensions = yield* AppGraphBuilder.createExtension({
          id: 'storyActions',
          match: GraphNodeMatcher.whenRoot,
          actionGroups: () =>
            Effect.succeed([
              AppGraphNode.makeActionGroup({
                id: 'story-group',
                properties: { label: 'Zebra group' },
                actions: [
                  AppGraphNode.makeAction({
                    id: 'story-action',
                    properties: { label: 'Nested command' },
                    data: () => Effect.void,
                  }),
                ],
              }),
            ]),
        });
        return [Capability.contribute(AppCapabilities.AppGraphBuilder, extensions)];
      }),
    ),
  ),
  Plugin.make,
);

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
      plugins: [...CorePlugins.make(), StorybookPlugin.make({}), NavTreePlugin.make(), StoryActionsPlugin()],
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

/** Entering a group clears the query that found it, and the caret stays in the input. */
export const TestGroupClearsQuery: Story = {
  play: async () => {
    const body = within(document.body);
    const input = await body.findByRole('combobox');
    await waitFor(() => expect(input).toHaveFocus());
    await userEvent.type(input, 'zebra');
    await waitFor(() => expect(body.getAllByRole('option')).toHaveLength(1));
    await expect(input).toHaveAttribute('aria-controls', body.getByRole('listbox').id);
    await userEvent.click(body.getByRole('option', { name: /Zebra group/ }));
    await body.findByRole('option', { name: /Nested command/ });
    await expect(input).toHaveValue('');
    await expect(input).toHaveFocus();
  },
};
