//
// Copyright 2026 DXOS.org
//

import { useAtomValue } from '@effect/atom-react/Hooks';
import React, { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';

import { type Database, Filter, type Type } from '@dxos/echo';
import { Connection } from '@dxos/link';
import * as ColumnBrowser from '@dxos/plugin-explorer/ColumnBrowser';
import * as SchemaDiagram from '@dxos/plugin-explorer/SchemaDiagram';
import { useQuery } from '@dxos/react-client/echo';
import * as Button from '@dxos/react-ui/Button';
import * as Layout from '@dxos/react-ui/Layout';
import * as Panel from '@dxos/react-ui/Panel';
import * as Tabs from '@dxos/react-ui/Tabs';
import * as Toolbar from '@dxos/react-ui/Toolbar';

import { type GraphqlExample, type GraphqlSession, GraphqlView } from './GraphqlView.tsx';

const VIEWS = ['schema', 'browser', 'graphql'] as const;

export type SourceView = (typeof VIEWS)[number];

const isView = (value: string): value is SourceView => VIEWS.some((view) => view === value);

export type SourceLayoutProps = {
  source: ColumnBrowser.Source;
  /** The types the schema draws. */
  types: Type.AnyEntity[];
  /** The type the browser opens on, until a box of the schema opens another. */
  typename?: string;
  /** The view shown first. */
  defaultView?: SourceView;
  /** Beside the views, at the start. */
  aside?: ReactNode;
  /** Under the views. */
  status?: ReactNode;
  /** Adds a view that asks the source in GraphQL, of the database the source is mounted into. */
  graphql?: { db: Database.Database; examples: readonly GraphqlExample[] };
} & Pick<ColumnBrowser.RootProps, 'limit' | 'searchDebounceMs'>;

/**
 * The views of a mounted source as the stories of this package show them: a toolbar of tabs over the schema and the
 * column browser, where a box of the schema opens the browser at its type.
 */
export const SourceLayout = ({
  source,
  types,
  typename: typenameProp,
  defaultView = 'browser',
  aside,
  status,
  graphql,
  limit,
  searchDebounceMs,
}: SourceLayoutProps) => {
  const counts = useAtomValue(source.counts);
  const [view, setView] = useState<SourceView>(defaultView);
  // A tab that is not shown is unmounted, so what the reader typed in the GraphQL tab is kept here.
  const graphqlSession = useRef<GraphqlSession>({});
  const [typename, setTypename] = useState(typenameProp);
  useEffect(() => setTypename(typenameProp), [typenameProp]);
  const handleOpen = useCallback((typename: string) => {
    setTypename(typename);
    setView('browser');
  }, []);

  const views = (
    <Tabs.Root asChild value={view} onValueChange={(value) => isView(value) && setView(value)}>
      <Panel.Root>
        <Panel.Header>
          <Toolbar.Root>
            <Tabs.List aria-label='View'>
              <Tabs.Trigger value='schema' label='Ontology' data-testid='source-layout.tab.schema' />
              <Tabs.Trigger value='browser' label='Browser' data-testid='source-layout.tab.browser' />
              {graphql && <Tabs.Trigger value='graphql' label='GraphQL' data-testid='source-layout.tab.graphql' />}
            </Tabs.List>
          </Toolbar.Root>
        </Panel.Header>
        <Panel.Body>
          <Tabs.Content value='schema' classNames='contents'>
            <SchemaDiagram.Root classNames='h-full' types={types} counts={counts} onOpen={handleOpen} />
          </Tabs.Content>
          <Tabs.Content value='browser' classNames='contents'>
            <ColumnBrowser.Root
              classNames='h-full'
              source={source}
              typename={typename}
              limit={limit}
              searchDebounceMs={searchDebounceMs}
            />
          </Tabs.Content>
          {graphql && (
            <Tabs.Content value='graphql' classNames='contents'>
              <GraphqlView db={graphql.db} types={types} examples={graphql.examples} session={graphqlSession} />
            </Tabs.Content>
          )}
        </Panel.Body>
        {status && <Panel.Footer classNames='border-t border-separator'>{status}</Panel.Footer>}
      </Panel.Root>
    </Tabs.Root>
  );

  if (!aside) {
    return views;
  }

  return (
    <Layout.Grid cols={['18rem', 'fill']} classNames='size-full divide-x divide-separator'>
      {aside}
      {views}
    </Layout.Grid>
  );
};

export type ConnectionsPanelProps = {
  'db': Database.Database;
  'connectorId': string;
  /** Whether the source of the connector is mounted into the space. */
  'mounted': boolean;
  /** Adds the connection, as the space's Connections settings do after their flow. */
  'onAdd': () => void;
  'data-testid'?: string;
};

/** Stands in for the space's Connections settings: adding a connection mounts its source, deleting it unmounts it. */
export const ConnectionsPanel = ({ db, connectorId, mounted, onAdd, 'data-testid': testId }: ConnectionsPanelProps) => {
  const connections = useQuery(db, Filter.type(Connection.Connection, { connectorId }));
  const handleRemove = useCallback(() => {
    connections.forEach((connection) => db.remove(connection));
  }, [db, connections]);

  return (
    <Panel.Root>
      <Panel.Header>
        <Toolbar.Root>
          <Button.Root disabled={connections.length > 0} onClick={onAdd}>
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
          <Toolbar.Text data-testid={testId}>{mounted ? 'Mounted into the space' : 'Not mounted'}</Toolbar.Text>
        </Toolbar.Root>
      </Panel.Footer>
    </Panel.Root>
  );
};
