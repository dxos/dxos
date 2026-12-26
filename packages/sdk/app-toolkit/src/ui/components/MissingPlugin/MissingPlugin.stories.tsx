//
// Copyright 2026 DXOS.org
//

import { useAtomValue } from '@effect/atom-react/Hooks';
import { type Meta, type StoryObj } from '@storybook/react-vite';
import * as Effect from 'effect/Effect';
import React from 'react';
import { expect, waitFor, within } from 'storybook/test';

import * as ActivationEvents from '@dxos/app-framework/ActivationEvents';
import * as ModuleImport from '@dxos/app-framework/ModuleImport';
import * as Plugin from '@dxos/app-framework/Plugin';
import * as PluginManagerProvider from '@dxos/app-framework/PluginManagerProvider';
import { makeOperationCapture, withPluginManager } from '@dxos/app-framework/testing';
import { DXN } from '@dxos/keys';
import { withLayout, withTheme } from '@dxos/react-ui/testing';
import { osTranslations } from '@dxos/ui-theme';

import { SettingsOperation } from '../../../operations/index.ts';
import * as MissingPlugin from './MissingPlugin.tsx';

type PluginOptions = {
  dependsOn?: string[];
  /** Starts the plugin's one module. */
  activate?: () => Effect.Effect<never[], Error>;
};

const makePlugin = (
  key: string,
  name: string,
  { dependsOn, activate = () => Effect.succeed([]) }: PluginOptions = {},
) =>
  Plugin.make(
    Plugin.define(Plugin.makeMeta({ key: DXN.make(key), name, dependsOn })).pipe(
      Plugin.addModule({ id: 'Main', activatesOn: ActivationEvents.Startup, provides: [], activate }),
    ),
  )();

const CANVAS = 'org.dxos.plugin.canvas';
const BROKEN = 'org.dxos.plugin.broken';
const CRASHING = 'org.dxos.plugin.crashing';
const REGISTRY = 'org.dxos.plugin.registry';
const OFFLINE = 'org.dxos.plugin.offline';

/** A module whose code cannot be fetched the first time, after which its plugin stays enabled. */
const makeOffline = () => {
  let attempts = 0;
  return makePlugin(OFFLINE, 'Offline', {
    activate: () =>
      Effect.suspend(() =>
        ++attempts === 1
          ? Effect.fail(new ModuleImport.ModuleImportError({ context: { id: OFFLINE, source: 'module' } }))
          : Effect.succeed([]),
      ),
  });
};

/** Records the search the notice opens, as no plugin registry runs here. */
const capture = makeOperationCapture([SettingsOperation.OpenPluginRegistry]);

/** The notice until its plugin has started, as an article that waits for its renderer. */
const DefaultStory = (props: MissingPlugin.ArticleProps) => {
  const active = useAtomValue(PluginManagerProvider.usePluginManager().active);
  return props.plugin && active.some((module) => module.startsWith(`${props.plugin}.`)) ? (
    <p className='p-4'>The plugin has started.</p>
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
          makePlugin(BROKEN, 'Broken', { dependsOn: ['org.dxos.plugin.absent'] }),
          makePlugin(CRASHING, 'Crashing', { activate: () => Effect.die(new Error('TEST: module failed')) }),
          makeOffline(),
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
            'missing-plugin.message': 'Enable it to open this item.',
            'missing-plugin.failed.title': '{{plugin}} plugin failed to start',
            'missing-plugin.failed.message': 'Try again. If it still fails, reload the app.',
            'missing-plugin.enable.label': 'Enable',
            'missing-plugin.retry.label': 'Try again',
            'missing-plugin.unknown.title': 'Plugin required',
            'missing-plugin.unknown.message': 'Install or enable a plugin that supports this type of item.',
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
  args: { plugin: 'org.dxos.plugin.kanban', title: "This item can't be opened" },
};

/** The button enables the plugin, and what waited for it takes the notice's place. */
export const Enables: Story = {
  args: { plugin: CANVAS },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText('Canvas plugin not enabled')).toBeVisible();
    (await canvas.findByTestId('missingPlugin.enable')).click();
    await expect(await canvas.findByText('The plugin has started.')).toBeVisible();
  },
};

/** A plugin that cannot start says so, and can be tried again. */
export const Fails: Story = {
  args: { plugin: BROKEN },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    (await canvas.findByTestId('missingPlugin.enable')).click();
    await expect(await canvas.findByText('Broken plugin failed to start')).toBeVisible();
    await expect(canvas.getByTestId('missingPlugin.enable')).toBeEnabled();
  },
};

/** A plugin that was turned on says so too when its module fails, whether or not that turned it off again. */
export const FailsToStart: Story = {
  args: { plugin: CRASHING },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    (await canvas.findByTestId('missingPlugin.enable')).click();
    await expect(await canvas.findByText('Crashing plugin failed to start')).toBeVisible();
    await expect(canvas.getByTestId('missingPlugin.enable')).toBeEnabled();
  },
};

/** Trying again starts a plugin that failed and is still enabled. */
export const StartsOnRetry: Story = {
  args: { plugin: OFFLINE },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    (await canvas.findByTestId('missingPlugin.enable')).click();
    await expect(await canvas.findByText('Offline plugin failed to start')).toBeVisible();
    (await canvas.findByRole('button', { name: 'Try again' })).click();
    await expect(await canvas.findByText('The plugin has started.')).toBeVisible();
  },
};

/** With no plugin to name, the registry is opened with nothing filtered out. */
export const FindsUnnamed: Story = {
  args: { title: "This item can't be opened" },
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
  args: { plugin: 'org.dxos.plugin.kanban', title: "This item can't be opened" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText("This item can't be opened")).toBeVisible();
    await expect(canvas.queryByTestId('missingPlugin.enable')).toBeNull();
    canvas.getByTestId('missingPlugin.find').click();
    await waitFor(() =>
      expect(capture.getCalls(SettingsOperation.OpenPluginRegistry).map(({ input }) => input)).toEqual([
        { filter: 'kanban' },
      ]),
    );
  },
};
