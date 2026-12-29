//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import { Obj, Ref } from '@dxos/echo';
import { AccessToken, Connection } from '@dxos/link';

/** Stored as `Connection.connectorId`; a space with such a connection has the catalog mounted. */
export const CONNECTOR_ID = 'org.dxos.plugin.openalex.connector';

/** Stored as `AccessToken.source`. */
export const SOURCE = 'openalex.org';

export type MakeProps = {
  name?: string;
  /** OpenAlex answers without one, within a smaller daily limit. */
  key?: string;
};

/** The connection of a space to OpenAlex, and its access token when a key is given. */
export const make = ({ name = 'OpenAlex', key }: MakeProps = {}) => {
  const token = key?.trim();
  const accessToken = token ? Obj.make(AccessToken.AccessToken, { source: SOURCE, token }) : undefined;
  const connection = Obj.make(Connection.Connection, {
    name,
    connectorId: CONNECTOR_ID,
    ...(accessToken && { accessToken: Ref.make(accessToken) }),
  });
  return { connection, accessToken };
};
