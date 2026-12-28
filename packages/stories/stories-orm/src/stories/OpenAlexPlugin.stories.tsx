//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import type * as Atom from 'effect/reactivity/Atom';
import React, { useMemo } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import * as Hooks from '@dxos/app-framework/Hooks';
import { withPluginManager } from '@dxos/app-framework/testing';
import { type Database, Type } from '@dxos/echo';
import { makeOpenAlexService } from '@dxos/echo-orm/testing';
import { ClientPlugin, initializeIdentity } from '@dxos/plugin-client/testing';
import * as ColumnBrowser from '@dxos/plugin-explorer/ColumnBrowser';
import * as SchemaDiagram from '@dxos/plugin-explorer/SchemaDiagram';
import { translations as explorerTranslations } from '@dxos/plugin-explorer/translations';
import * as OpenAlexCapabilities from '@dxos/plugin-openalex/OpenAlexCapabilities';
import * as OpenAlexMount from '@dxos/plugin-openalex/OpenAlexMount';
import * as OpenAlexPlugin from '@dxos/plugin-openalex/OpenAlexPlugin';
import * as Settings from '@dxos/plugin-openalex/Settings';
import { translations } from '@dxos/plugin-openalex/translations';
import * as CorePlugins from '@dxos/plugin-testing/CorePlugins';
import * as StorybookPlugin from '@dxos/plugin-testing/StorybookPlugin';
import { useSpaces } from '@dxos/react-client/echo';
import { Form } from '@dxos/react-ui-form';
import { translations as formTranslations } from '@dxos/react-ui-form/translations';
import * as Layout from '@dxos/react-ui/Layout';
import * as Panel from '@dxos/react-ui/Panel';
import { Loading, withLayout, withTheme } from '@dxos/react-ui/testing';
import * as Toolbar from '@dxos/react-ui/Toolbar';
import { Organization } from '@dxos/types';

/** Rows of the OpenAlex in the page, which takes the requests of the public service and uses no network. */
const FIXTURE = { institutions: 33, authors: 330, works: 1_000 };

const ORGANIZATION = Type.getTypename(Organization.Organization);

/**
 * The plugin's setting beside plugin-explorer's views of the space: turning the switch on mounts OpenAlex into the
 * space, and turning it off takes it out.
 */
const DefaultStory = () => {
  const [space] = useSpaces();
  const settingsAtom = Hooks.useOptionalCapability(OpenAlexCapabilities.SettingsAtom);
  const mounted = Hooks.useOptionalAtomCapability(OpenAlexCapabilities.Mounted) ?? [];
  if (!space || !settingsAtom) {
    return <Loading data={{ space: !!space, settings: !!settingsAtom }} />;
  }

  return (
    <Layout.Grid cols={3} classNames='size-full divide-x divide-separator'>
      <Panel.Root>
        <Panel.Body>
          <SettingsForm atom={settingsAtom} />
        </Panel.Body>
        <Panel.Footer classNames='border-t border-separator'>
          <Toolbar.Root>
            <Toolbar.Text data-testid='openalex.mounted'>
              {mounted.includes(space.id) ? 'Mounted into the space' : 'Not mounted'}
            </Toolbar.Text>
          </Toolbar.Root>
        </Panel.Footer>
      </Panel.Root>
      <Panel.Root>
        <Panel.Body>
          <SchemaDiagram.Root classNames='h-full' types={OpenAlexMount.types} />
        </Panel.Body>
      </Panel.Root>
      <SpaceBrowser db={space.db} />
    </Layout.Grid>
  );
};

type SettingsFormProps = { atom: Atom.Writable<Settings.Settings> };

/** As plugin-settings draws the plugin's settings. */
const SettingsForm = ({ atom }: SettingsFormProps) => {
  const { settings, updateSettings } = Hooks.useSettingsState(atom);
  return (
    <Form.Root
      schema={Settings.Settings}
      variant='settings'
      values={settings}
      onValuesChanged={(values) => updateSettings(() => values)}
    >
      <Form.Viewport scroll>
        <Form.Content>
          <Form.FieldSet label='OpenAlex'>
            <Form.Fields />
          </Form.FieldSet>
        </Form.Content>
      </Form.Viewport>
    </Form.Root>
  );
};

type SpaceBrowserProps = { db: Database.Database };

/** As plugin-explorer's Browser view reads a space. */
const SpaceBrowser = ({ db }: SpaceBrowserProps) => {
  const source = useMemo(() => ColumnBrowser.createDatabaseSource(db, OpenAlexMount.types), [db]);
  return (
    <Panel.Root>
      <Panel.Body>
        <ColumnBrowser.Root classNames='h-full' source={source} typename={ORGANIZATION} />
      </Panel.Body>
    </Panel.Root>
  );
};

const meta: Meta = {
  title: 'stories/stories-orm/OpenAlexPlugin',
  render: DefaultStory,
  decorators: [
    withTheme(),
    withLayout({ layout: 'fullscreen' }),
    withPluginManager({
      plugins: [
        ...CorePlugins.make(),
        StorybookPlugin.make({}),
        ClientPlugin.make({
          types: OpenAlexMount.types,
          onClientInitialized: ({ client }) => initializeIdentity(client),
        }),
        OpenAlexPlugin.make({ fetch: makeOpenAlexService(FIXTURE).fetch }),
      ],
    }),
  ],
  // The setting outlives a story in local storage.
  beforeEach: () => localStorage.removeItem(OpenAlexPlugin.meta.profile.key),
  parameters: {
    layout: 'fullscreen',
    translations: [...translations, ...explorerTranslations, ...formTranslations],
  },
};

export default meta;

type Story = StoryObj<typeof meta>;

/** The switch attaches the mount and detaches it, over a recorded OpenAlex in the page. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const cards = () => canvasElement.querySelectorAll('[data-testid="object-card"]');
    const status = await canvas.findByTestId('openalex.mounted', undefined, { timeout: 30_000 });
    await expect(status).toHaveTextContent('Not mounted');
    await expect(cards()).toHaveLength(0);

    const toggle = await canvas.findByRole('switch');
    await userEvent.click(toggle);
    await waitFor(() => expect(status).toHaveTextContent('Mounted into the space'), { timeout: 30_000 });
    await waitFor(() => expect(cards().length).toBeGreaterThan(0), { timeout: 30_000 });

    await userEvent.click(toggle);
    await waitFor(() => expect(status).toHaveTextContent('Not mounted'), { timeout: 30_000 });
    await waitFor(() => expect(cards()).toHaveLength(0), { timeout: 30_000 });
  },
};
