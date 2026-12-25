//
// Copyright 2026 DXOS.org
//

import * as Predicate from 'effect/Predicate';

import { Database } from '@dxos/echo';
import { type AccessToken, type Connection } from '@dxos/link';
import { type QaService } from '@dxos/qa';

import { type Design, DESIGNS } from '#model';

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

/** The type of every dashboard's node, and of the subject it carries. */
export const DASHBOARD_NODE_TYPE = `${QaNamespace.key}.dashboard`;

/** What a dashboard's node carries in place of an object: which design, and the space whose connection it reads. */
export type DashboardSubject = { type: typeof DASHBOARD_NODE_TYPE; design: Design; db: Database.Database };

export const isDashboardSubject = (data: unknown): data is DashboardSubject =>
  Predicate.isObject(data) &&
  data.type === DASHBOARD_NODE_TYPE &&
  DESIGNS.some((design) => design === data.design) &&
  Database.isDatabase(data.db);
