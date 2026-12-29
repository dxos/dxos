//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React, { useCallback, useMemo } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import * as Hooks from '@dxos/app-framework/Hooks';
import { withPluginManager } from '@dxos/app-framework/testing';
import { Tag, Type } from '@dxos/echo';
import { makeOpenAlexService } from '@dxos/echo-orm/testing';
import { AccessToken, Connection } from '@dxos/link';
import { ClientPlugin, initializeIdentity } from '@dxos/plugin-client/testing';
import * as ColumnBrowser from '@dxos/plugin-explorer/ColumnBrowser';
import { translations as explorerTranslations } from '@dxos/plugin-explorer/translations';
import * as OpenAlexConnection from '@dxos/plugin-openalex/OpenAlexConnection';
import * as OpenAlexMount from '@dxos/plugin-openalex/OpenAlexMount';
import * as OpenAlexPlugin from '@dxos/plugin-openalex/OpenAlexPlugin';
import { translations } from '@dxos/plugin-openalex/translations';
import * as OrmCapabilities from '@dxos/plugin-orm/OrmCapabilities';
import * as OrmPlugin from '@dxos/plugin-orm/OrmPlugin';
import * as CorePlugins from '@dxos/plugin-testing/CorePlugins';
import * as StorybookPlugin from '@dxos/plugin-testing/StorybookPlugin';
import { useSpaces } from '@dxos/react-client/echo';
import { Loading, withLayout, withTheme } from '@dxos/react-ui/testing';
import { TagIndex } from '@dxos/schema';
import { Organization } from '@dxos/types';

import { ConnectionsPanel, SourceLayout } from '../testing/index.ts';

/** Rows of the OpenAlex in the page, which takes the requests of the public service and uses no network. */
const FIXTURE = { institutions: 33, authors: 330, works: 1_000 };

const ORGANIZATION = Type.getTypename(Organization.Organization);

/**
 * The space's connections beside plugin-explorer's views of it: adding an OpenAlex connection mounts the catalog into
 * the space, and deleting it takes the catalog out.
 */
const DefaultStory = () => {
  const [space] = useSpaces();
  const mounted = Hooks.useOptionalAtomCapability(OrmCapabilities.Mounted) ?? [];
  const db = space?.db;
  const source = useMemo(() => db && ColumnBrowser.createDatabaseSource(db, OpenAlexMount.types), [db]);
  const handleAdd = useCallback(() => {
    db?.add(OpenAlexConnection.make().connection);
  }, [db]);
  if (!space || !db || !source) {
    return <Loading data={{ space: !!space }} />;
  }

  return (
    <SourceLayout
      source={source}
      types={OpenAlexMount.types}
      typename={ORGANIZATION}
      aside={
        <ConnectionsPanel
          db={db}
          connectorId={OpenAlexConnection.CONNECTOR_ID}
          mounted={mounted.some(({ spaceId }) => spaceId === space.id)}
          onAdd={handleAdd}
          data-testid='openalex.mounted'
        />
      }
    />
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
          types: [...OpenAlexMount.types, Connection.Connection, AccessToken.AccessToken, Tag.Tag, TagIndex.TagIndex],
          onClientInitialized: ({ client }) => initializeIdentity(client),
        }),
        OpenAlexPlugin.make({ fetch: makeOpenAlexService(FIXTURE).fetch }),
        OrmPlugin.make(),
      ],
    }),
  ],
  parameters: {
    layout: 'fullscreen',
    translations: [...translations, ...explorerTranslations],
  },
};

export default meta;

type Story = StoryObj<typeof meta>;

/** A connection attaches the mount and deleting it detaches it, over a recorded OpenAlex in the page. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const cards = () => canvasElement.querySelectorAll('[data-testid="object-card"]');
    const status = await canvas.findByTestId('openalex.mounted', undefined, { timeout: 30_000 });
    await expect(status).toHaveTextContent('Not mounted');
    await expect(cards()).toHaveLength(0);

    await userEvent.click(await canvas.findByRole('button', { name: 'Add connection' }));
    await waitFor(() => expect(status).toHaveTextContent('Mounted into the space'), { timeout: 30_000 });
    await waitFor(() => expect(cards().length).toBeGreaterThan(0), { timeout: 30_000 });

    // A row of OpenAlex cannot be written to, and takes a star still.
    const [first] = await canvas.findAllByTestId('object-card');
    await userEvent.click(within(first).getByRole('button', { name: /menu/i }));
    await userEvent.click(await within(document.body).findByTestId('object-card.star'));
    await within(first).findByTestId('object-card.starred', undefined, { timeout: 30_000 });

    // An author's employer is a row of OpenAlex too, which the browser reads by its address.
    const columns = () => canvas.getAllByTestId('column-browser.column');
    const cardsOf = (column: HTMLElement) =>
      within(column).findAllByTestId('object-card', undefined, { timeout: 30_000 });
    await userEvent.click((await cardsOf(columns()[0]))[0]);
    await waitFor(() => expect(columns()).toHaveLength(2));
    await userEvent.click((await cardsOf(columns()[1]))[0]);
    await waitFor(() => expect(columns()).toHaveLength(3));
    await expect(columns()[2]).toHaveAttribute('data-source', 'ref:organization');
    await expect(await cardsOf(columns()[2])).toHaveLength(1);
    await expect(within(columns()[2]).queryByTestId('column-browser.note')).toBeNull();

    // A click on a type's box frames it.
    await userEvent.click(canvas.getByTestId('source-layout.tab.schema'));
    const boxes = await canvas.findAllByTestId('schema-diagram.entity');
    const [box] = boxes.filter((element) => element.dataset.typename === ORGANIZATION);
    const { width } = box.getBoundingClientRect();
    await userEvent.click(box);
    await waitFor(() => expect(box.getBoundingClientRect().width).toBeGreaterThan(width));

    // A type's box opens the browser at that type.
    const buttons = await canvas.findAllByTestId('schema-diagram.browse');
    const [person] = buttons.filter((button) => button.closest('[data-typename="org.dxos.type.person"]'));
    await userEvent.click(person);
    await expect(canvas.getByTestId('source-layout.tab.browser')).toHaveAttribute('aria-selected', 'true');
    await waitFor(() =>
      expect(canvasElement.querySelector('[data-testid="column-browser.column"]')).toHaveAttribute(
        'data-source',
        'type:org.dxos.type.person',
      ),
    );

    await userEvent.click(await canvas.findByRole('button', { name: 'Delete connection' }));
    await waitFor(() => expect(status).toHaveTextContent('Not mounted'), { timeout: 30_000 });
    await waitFor(() => expect(cards()).toHaveLength(0), { timeout: 30_000 });
  },
};
