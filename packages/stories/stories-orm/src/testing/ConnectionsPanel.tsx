//
// Copyright 2026 DXOS.org
//

import React, { useCallback } from 'react';

import { type Database, Filter } from '@dxos/echo';
import { Connection } from '@dxos/link';
import { useQuery } from '@dxos/react-client/echo';
import * as Button from '@dxos/react-ui/Button';
import * as Panel from '@dxos/react-ui/Panel';
import * as Toolbar from '@dxos/react-ui/Toolbar';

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
