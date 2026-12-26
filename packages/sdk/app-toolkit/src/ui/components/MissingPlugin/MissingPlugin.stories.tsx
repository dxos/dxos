//
// Copyright 2026 DXOS.org
//

import { useAtomValue } from '@effect/atom-react/Hooks';
import { type Meta, type StoryObj } from '@storybook/react-vite';
import * as Effect from 'effect/Effect';
import React from 'react';
import { expect, waitFor, within } from 'storybook/test';

import * as ActivationEvents from '@dxos/app-framework/ActivationEvents';
import * as Plugin from '@dxos/app-framework/Plugin';
import * as PluginManagerProvider from '@dxos/app-framework/PluginManagerProvider';
import { makeOperationCapture, withPluginManager } from '@dxos/app-framework/testing';
import { DXN } from '@dxos/keys';
import { withLayout, withTheme } from '@dxos/react-ui/testing';
import { osTranslations } from '@dxos/ui-theme';

import { SettingsOperation } from '../../../operations/index.ts';
import * as MissingPlugin from './MissingPlugin.tsx';

const makePlugin = (key: string, name: string, dependsOn?: string[]) =>
  Plugin.make(Plugin.define(Plugin.makeMeta({ key: DXN.make(key), name, dependsOn })))();

const CANVAS = 'org.dxos.plugin.canvas';
const BROKEN = 'org.dxos.plugin.broken';
const CRASHING = 'org.dxos.plugin.crashing';
const REGISTRY = 'org.dxos.plugin.registry';

/** Turned on without trouble, and then its one module cannot start. */
const crashing = Plugin.make(
  Plugin.define(Plugin.makeMeta({ key: DXN.make(CRASHING), name: 'Crashing' })).pipe(
    Plugin.addModule({
      id: 'Crash',
      activatesOn: ActivationEvents.Startup,
      provides: [],
      activate: () => Effect.die(new Error('TEST: module failed')),
    }),
  ),
)();

/** Records the search the notice opens, as no plugin registry runs here. */
const capture = makeOperationCapture([SettingsOperation.OpenPluginRegistry]);

/** The notice until its plugin is on, as an article that waits for its renderer. */
const DefaultStory = (props: MissingPlugin.ArticleProps) => {
  const enabled = useAtomValue(PluginManagerProvider.usePluginManager().enabled);
  return props.plugin && enabled.includes(props.plugin) ? (
    <p className='p-4'>The plugin is enabled.</p>
  ) : (
    <MissingPlugin.Article {...props} />
  );
};

const meta = {
  title: 'sdk/app-toolkit/components/MissingPlugin',
  render: DefaultStory,
  decorators: [
    withTheme(),
    withLayout({ layout: 'column' }),
    withPluginManager(() => {
      capture.reset();
      return {
        plugins: [
          makePlugin(CANVAS, 'Canvas'),
          makePlugin(BROKEN, 'Broken', ['org.dxos.plugin.absent']),
          crashing,
          makePlugin(REGISTRY, 'Registry'),
        ],
        enabled: [REGISTRY],
        capabilities: (manager) => capture.wrap(manager),
      };
    }),
  ],
  parameters: {
    layout: 'fullscreen',
    // The app's own copy of these is plugin-theme's, which sits above this package.
    translations: [
      {
        'en-US': {
          [osTranslations]: {
            'missing-plugin.title': '{{plugin}} plugin not enabled',
            'missing-plugin.message': 'This needs the {{plugin}} plugin. Enable it to continue.',
            'missing-plugin.failed.message': 'The {{plugin}} plugin could not be enabled.',
            'missing-plugin.enable.label': 'Enable',
            'missing-plugin.unknown.title': 'Plugin not enabled',
            'missing-plugin.unknown.message': 'No enabled plugin can open this.',
            'missing-plugin.find.label': 'Find plugin',
          },
        },
      },
    ],
  },
} satisfies Meta<typeof DefaultStory>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = { args: { plugin: CANVAS } };

/** The plugin is not installed, so the notice offers to search the registry for it. */
export const NotInstalled: Story = {
  args: { plugin: 'org.dxos.plugin.kanban', title: 'Nothing here can open this' },
};

/** The button enables the plugin, and what waited for it takes the notice's place. */
export const Enables: Story = {
  args: { plugin: CANVAS },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText('Canvas plugin not enabled')).toBeVisible();
    (await canvas.findByTestId('missingPlugin.enable')).click();
    await expect(await canvas.findByText('The plugin is enabled.')).toBeVisible();
  },
};

/** A plugin that cannot start says so, and can be tried again. */
export const Fails: Story = {
  args: { plugin: BROKEN },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    (await canvas.findByTestId('missingPlugin.enable')).click();
    await expect(await canvas.findByText('The Broken plugin could not be enabled.')).toBeVisible();
    await expect(canvas.getByTestId('missingPlugin.enable')).toBeEnabled();
  },
};

/** A plugin that was turned on, and off again as its module failed, says so too. */
export const FailsToStart: Story = {
  args: { plugin: CRASHING },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    (await canvas.findByTestId('missingPlugin.enable')).click();
    await expect(await canvas.findByText('The Crashing plugin could not be enabled.')).toBeVisible();
    await expect(canvas.getByTestId('missingPlugin.enable')).toBeEnabled();
  },
};

/** With no plugin to name, the registry is opened with nothing filtered out. */
export const FindsUnnamed: Story = {
  args: { title: 'Nothing here can open this' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    (await canvas.findByTestId('missingPlugin.find')).click();
    await waitFor(() =>
      expect(capture.getCalls(SettingsOperation.OpenPluginRegistry).map(({ input }) => input)).toEqual([{}]),
    );
  },
};

/** Opens the registry at the plugin's name. */
export const Finds: Story = {
  args: { plugin: 'org.dxos.plugin.kanban', title: 'Nothing here can open this' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText('Nothing here can open this')).toBeVisible();
    await expect(canvas.queryByTestId('missingPlugin.enable')).toBeNull();
    canvas.getByTestId('missingPlugin.find').click();
    await waitFor(() =>
      expect(capture.getCalls(SettingsOperation.OpenPluginRegistry).map(({ input }) => input)).toEqual([
        { filter: 'kanban' },
      ]),
    );
  },
};
