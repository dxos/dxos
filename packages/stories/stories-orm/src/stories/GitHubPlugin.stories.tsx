//
// Copyright 2026 DXOS.org
//

import { useAtomValue } from '@effect/atom-react/Hooks';
import { type Meta, type StoryObj } from '@storybook/react-vite';
import React, { useCallback, useMemo, useState } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import * as Hooks from '@dxos/app-framework/Hooks';
import { withPluginManager } from '@dxos/app-framework/testing';
import { type Database, Filter, Obj, Ref, Tag, Type } from '@dxos/echo';
import { makeGitHubService } from '@dxos/echo-orm/testing';
import { AccessToken, Connection } from '@dxos/link';
import { ClientPlugin, initializeIdentity } from '@dxos/plugin-client/testing';
import * as ColumnBrowser from '@dxos/plugin-explorer/ColumnBrowser';
import * as SchemaDiagram from '@dxos/plugin-explorer/SchemaDiagram';
import { translations as explorerTranslations } from '@dxos/plugin-explorer/translations';
import * as GitHubMount from '@dxos/plugin-github/GitHubMount';
import * as GitHubPlugin from '@dxos/plugin-github/GitHubPlugin';
import { translations } from '@dxos/plugin-github/translations';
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
import { Issue, Repo } from '@dxos/types';

/** Rows of the GitHub in the page, which takes the requests of the public service and uses no network. */
const FIXTURE = { orgs: 6, users: 40, repositories: 120, issues: 1_500 };

/** Names no account: the service of the page answers to it alone, which shows the mount sends it. */
const PLACEHOLDER_TOKEN = 'not-a-real-token';

const REPO = Type.getTypename(Repo.Repo);

const ISSUE = Type.getTypename(Issue.Issue);

const CONNECTIONS = Filter.type(Connection.Connection, { connectorId: GitHubMount.CONNECTOR_ID });

/**
 * The space's connections beside plugin-explorer's views of it: adding a GitHub connection mounts GitHub into the
 * space, and deleting it takes GitHub out.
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

/** Stands in for the space's Connections settings, which add and delete the same objects after an OAuth flow. */
const Connections = ({ db, mounted }: ConnectionsProps) => {
  const connections = useQuery(db, CONNECTIONS);
  const handleAdd = useCallback(() => {
    const accessToken = Obj.make(AccessToken.AccessToken, { source: 'github.com', token: PLACEHOLDER_TOKEN });
    db.add(
      Obj.make(Connection.Connection, {
        name: 'GitHub',
        connectorId: GitHubMount.CONNECTOR_ID,
        accessToken: Ref.make(accessToken),
      }),
    );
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
          <Toolbar.Text data-testid='github.mounted'>{mounted ? 'Mounted into the space' : 'Not mounted'}</Toolbar.Text>
        </Toolbar.Root>
      </Panel.Footer>
    </Panel.Root>
  );
};

type SpaceViewsProps = { db: Database.Database };

/** The schema and the browser as plugin-explorer's article has them, side by side. */
const SpaceViews = ({ db }: SpaceViewsProps) => {
  const source = useMemo(() => ColumnBrowser.createDatabaseSource(db, GitHubMount.types), [db]);
  const counts = useAtomValue(source.counts);
  const [typename, setTypename] = useState(REPO);
  return (
    <>
      <Panel.Root>
        <Panel.Body>
          <SchemaDiagram.Root classNames='h-full' types={GitHubMount.types} counts={counts} onOpen={setTypename} />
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
  title: 'stories/stories-orm/GitHubPlugin',
  render: DefaultStory,
  decorators: [
    withTheme(),
    withLayout({ layout: 'fullscreen' }),
    withPluginManager({
      plugins: [
        ...CorePlugins.make(),
        StorybookPlugin.make({}),
        ClientPlugin.make({
          types: [...GitHubMount.types, Connection.Connection, AccessToken.AccessToken, Tag.Tag, TagIndex.TagIndex],
          onClientInitialized: ({ client }) => initializeIdentity(client),
        }),
        GitHubPlugin.make({ fetch: makeGitHubService(FIXTURE, { token: PLACEHOLDER_TOKEN }).fetch }),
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

/** A connection attaches the mount and deleting it detaches it, over a recorded GitHub in the page. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const cards = () => canvasElement.querySelectorAll('[data-testid="object-card"]');
    const status = await canvas.findByTestId('github.mounted', undefined, { timeout: 30_000 });
    await expect(status).toHaveTextContent('Not mounted');
    await expect(cards()).toHaveLength(0);

    await userEvent.click(await canvas.findByRole('button', { name: 'Add connection' }));
    await waitFor(() => expect(status).toHaveTextContent('Mounted into the space'), { timeout: 30_000 });
    // The first column is the repositories of the account, which the service answers only to the token.
    await waitFor(() => expect(cards().length).toBeGreaterThan(0), { timeout: 30_000 });

    // A repository's owner is a row of GitHub too, which the browser reads by its address.
    const columns = () => canvas.getAllByTestId('column-browser.column');
    const cardsOf = (column: HTMLElement) =>
      within(column).findAllByTestId('object-card', undefined, { timeout: 30_000 });
    await expect(columns()[0]).toHaveAttribute('data-source', `type:${REPO}`);
    await userEvent.click((await cardsOf(columns()[0]))[0]);
    await waitFor(() => expect(columns()).toHaveLength(2));
    await expect(await cardsOf(columns()[1])).not.toHaveLength(0);

    // A type's box opens the browser at that type.
    const buttons = await canvas.findAllByTestId('schema-diagram.browse');
    const [issue] = buttons.filter((button) => button.closest(`[data-typename="${ISSUE}"]`));
    await userEvent.click(issue);
    await waitFor(() =>
      expect(canvasElement.querySelector('[data-testid="column-browser.column"]')).toHaveAttribute(
        'data-source',
        `type:${ISSUE}`,
      ),
    );
    await waitFor(() => expect(cards().length).toBeGreaterThan(0), { timeout: 30_000 });

    await userEvent.click(await canvas.findByRole('button', { name: 'Delete connection' }));
    await waitFor(() => expect(status).toHaveTextContent('Not mounted'), { timeout: 30_000 });
    await waitFor(() => expect(cards()).toHaveLength(0), { timeout: 30_000 });
  },
};
