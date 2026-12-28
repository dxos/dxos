//
// Copyright 2026 DXOS.org
//

import { useAtomValue } from '@effect/atom-react/Hooks';
import { type Meta, type StoryObj } from '@storybook/react-vite';
import React, { useCallback, useMemo, useState } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import * as Hooks from '@dxos/app-framework/Hooks';
import { withPluginManager } from '@dxos/app-framework/testing';
import { type Database, Filter, Tag, Type } from '@dxos/echo';
import { makeOpenAlexService } from '@dxos/echo-orm/testing';
import { AccessToken, Connection } from '@dxos/link';
import { ClientPlugin, initializeIdentity } from '@dxos/plugin-client/testing';
import * as ColumnBrowser from '@dxos/plugin-explorer/ColumnBrowser';
import * as SchemaDiagram from '@dxos/plugin-explorer/SchemaDiagram';
import { translations as explorerTranslations } from '@dxos/plugin-explorer/translations';
import * as OpenAlexConnection from '@dxos/plugin-openalex/OpenAlexConnection';
import * as OpenAlexMount from '@dxos/plugin-openalex/OpenAlexMount';
import * as OpenAlexPlugin from '@dxos/plugin-openalex/OpenAlexPlugin';
import { translations } from '@dxos/plugin-openalex/translations';
import * as OrmCapabilities from '@dxos/plugin-orm/OrmCapabilities';
import * as OrmPlugin from '@dxos/plugin-orm/OrmPlugin';
import * as CorePlugins from '@dxos/plugin-testing/CorePlugins';
import * as StorybookPlugin from '@dxos/plugin-testing/StorybookPlugin';
import { useQuery, useSpaces } from '@dxos/react-client/echo';
import * as Button from '@dxos/react-ui/Button';
import * as Layout from '@dxos/react-ui/Layout';
import * as Panel from '@dxos/react-ui/Panel';
import { Loading, withLayout, withTheme } from '@dxos/react-ui/testing';
import * as Toolbar from '@dxos/react-ui/Toolbar';
import { TagIndex } from '@dxos/schema';
import { Organization } from '@dxos/types';

/** Rows of the OpenAlex in the page, which takes the requests of the public service and uses no network. */
const FIXTURE = { institutions: 33, authors: 330, works: 1_000 };

const ORGANIZATION = Type.getTypename(Organization.Organization);

const CONNECTIONS = Filter.type(Connection.Connection, { connectorId: OpenAlexConnection.CONNECTOR_ID });

/**
 * The space's connections beside plugin-explorer's views of it: adding an OpenAlex connection mounts the catalog into
 * the space, and deleting it takes the catalog out.
 */
const DefaultStory = () => {
  const [space] = useSpaces();
  const mounted = Hooks.useOptionalAtomCapability(OrmCapabilities.Mounted) ?? [];
  if (!space) {
    return <Loading data={{ space: !!space }} />;
  }

  return (
    <Layout.Grid cols={3} classNames='size-full divide-x divide-separator'>
      <Connections db={space.db} mounted={mounted.some(({ spaceId }) => spaceId === space.id)} />
      <SpaceViews db={space.db} />
    </Layout.Grid>
  );
};

type ConnectionsProps = { db: Database.Database; mounted: boolean };

/** Stands in for the space's Connections settings, which add and delete the same objects. */
const Connections = ({ db, mounted }: ConnectionsProps) => {
  const connections = useQuery(db, CONNECTIONS);
  const handleAdd = useCallback(() => {
    db.add(OpenAlexConnection.make().connection);
  }, [db]);
  const handleRemove = useCallback(() => {
    connections.forEach((connection) => db.remove(connection));
  }, [db, connections]);

  return (
    <Panel.Root>
      <Panel.Header>
        <Toolbar.Root>
          <Button.Root disabled={connections.length > 0} onClick={handleAdd}>
            Add connection
          </Button.Root>
          <Button.Root disabled={connections.length === 0} onClick={handleRemove}>
            Delete connection
          </Button.Root>
        </Toolbar.Root>
      </Panel.Header>
      <Panel.Body classNames='p-2'>
        {connections.map((connection) => (
          <p key={connection.id}>{connection.name}</p>
        ))}
      </Panel.Body>
      <Panel.Footer classNames='border-t border-separator'>
        <Toolbar.Root>
          <Toolbar.Text data-testid='openalex.mounted'>
            {mounted ? 'Mounted into the space' : 'Not mounted'}
          </Toolbar.Text>
        </Toolbar.Root>
      </Panel.Footer>
    </Panel.Root>
  );
};

type SpaceViewsProps = { db: Database.Database };

/** The schema and the browser as plugin-explorer's article has them, side by side. */
const SpaceViews = ({ db }: SpaceViewsProps) => {
  const source = useMemo(() => ColumnBrowser.createDatabaseSource(db, OpenAlexMount.types), [db]);
  const counts = useAtomValue(source.counts);
  const [typename, setTypename] = useState(ORGANIZATION);
  return (
    <>
      <Panel.Root>
        <Panel.Body>
          <SchemaDiagram.Root classNames='h-full' types={OpenAlexMount.types} counts={counts} onOpen={setTypename} />
        </Panel.Body>
      </Panel.Root>
      <Panel.Root>
        <Panel.Body>
          <ColumnBrowser.Root classNames='h-full' source={source} typename={typename} />
        </Panel.Body>
      </Panel.Root>
    </>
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
    const boxes = await canvas.findAllByTestId('schema-diagram.entity');
    const [box] = boxes.filter((element) => element.dataset.typename === ORGANIZATION);
    const { width } = box.getBoundingClientRect();
    await userEvent.click(box);
    await waitFor(() => expect(box.getBoundingClientRect().width).toBeGreaterThan(width));

    // A type's box opens the browser at that type.
    const buttons = await canvas.findAllByTestId('schema-diagram.browse');
    const [person] = buttons.filter((button) => button.closest('[data-typename="org.dxos.type.person"]'));
    await userEvent.click(person);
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
