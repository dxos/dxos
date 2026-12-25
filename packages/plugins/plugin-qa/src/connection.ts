//
// Copyright 2026 DXOS.org
//

import * as Predicate from 'effect/Predicate';

import * as GraphPath from '@dxos/app-toolkit/GraphPath';
import { Database } from '@dxos/echo';
import { type AccessToken, type Connection } from '@dxos/link';
import { QaService } from '@dxos/qa';

// Not from `#model`, whose index of flows must not load with the app.
import { type Design, DESIGNS } from './model/design.ts';
import { QaNamespace } from './namespace.ts';

/** Stored as `Connection.connectorId`. */
export const QA_CONNECTOR_ID = 'org.dxos.plugin.qa.connector';

export const isQaConnection = (connection: Pick<Connection.Connection, 'connectorId'>): boolean =>
  connection.connectorId === QA_CONNECTOR_ID;

/** The service a credential is for: its address is the token's `account`, as a connection has no field for one. */
export const getEndpoint = ({
  account,
  token,
}: Pick<AccessToken.AccessToken, 'account' | 'token'>): QaService.ClientOptions | undefined =>
  account ? { url: account, token } : undefined;

const clients = new Map<string, QaService.Client>();

/** One client for each endpoint, because what it has read is kept by client. */
export const clientOf = ({ url, token }: QaService.ClientOptions): QaService.Client => {
  const key = JSON.stringify([url, token]);
  const client = clients.get(key) ?? QaService.makeClient({ url, token });
  clients.set(key, client);
  return client;
};

/** The type of every dashboard's node, and of the subject it carries. */
export const DASHBOARD_NODE_TYPE = `${QaNamespace.key}.dashboard`;

/** Each dashboard's node id, which must equal its URL key: a singleton's path ends in its key. */
export const SEGMENTS: Record<Design, string> = {
  overview: 'testing',
  tests: 'testing-tests',
  flows: 'testing-flows',
  demos: 'testing-demos',
};

/** Where a dashboard is in the navigation tree of a space. */
export const getDashboardPath = (spaceId: string, design: Design): string =>
  GraphPath.getSpacePath(
    spaceId,
    GraphPath.GroupSegments.development,
    SEGMENTS.overview,
    ...(design === 'overview' ? [] : [SEGMENTS[design]]),
  );

/** What a dashboard's node carries in place of an object: which design, and the space whose connection it reads. */
export type DashboardSubject = { type: typeof DASHBOARD_NODE_TYPE; design: Design; db: Database.Database };

export const isDashboardSubject = (data: unknown): data is DashboardSubject =>
  Predicate.isObject(data) &&
  data.type === DASHBOARD_NODE_TYPE &&
  DESIGNS.some((design) => design === data.design) &&
  Database.isDatabase(data.db);
