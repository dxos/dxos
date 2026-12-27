//
// Copyright 2026 DXOS.org
//

import { useAtomValue } from '@effect/atom-react';
import * as Effect from 'effect/Effect';
import * as AsyncResult from 'effect/reactivity/AsyncResult';
import * as Atom from 'effect/reactivity/Atom';
import React, { Suspense, lazy, useCallback, useMemo } from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import * as LayoutOperation from '@dxos/app-toolkit/LayoutOperation';
import { type Database, Filter } from '@dxos/echo';
import { useObject, useQuery } from '@dxos/echo-react';
import { Connection } from '@dxos/link';
import { type QaService } from '@dxos/qa';
import * as Panel from '@dxos/react-ui/Panel';
import * as Status from '@dxos/react-ui/Status';
import { useTranslation } from '@dxos/react-ui/Theme';

import { type Design } from '#model';

// Not from `#components`, which would load every dashboard before anything could be shown.
import { DashboardLoading } from '../../components/Dashboard/DashboardLoading.tsx';
import { clientOf, getDashboardPath, getEndpoint, isQaConnection } from '../../connection.ts';
import { QaNamespace } from '../../namespace.ts';

const QaDashboard = lazy(() => import('#components').then(({ QaDashboard }) => ({ default: QaDashboard })));

const CONNECTIONS = Filter.type(Connection.Connection);

/** The client of the space's connection; until it is read there is none, which is not the same as having no connection. */
const useClient = (db: Database.Database): { client?: QaService.Reader; loading: boolean } => {
  const connection = useQuery(db, CONNECTIONS).find(isQaConnection);
  const answered = useAtomValue(useMemo(() => Atom.make(Effect.promise(() => db.query(CONNECTIONS).run())), [db]));
  const [snapshot] = useObject(connection);
  const [accessToken] = useObject(snapshot?.accessToken);
  const { url, token } = (accessToken && getEndpoint(accessToken)) ?? {};
  const client = useMemo(
    () => (url !== undefined && token !== undefined ? clientOf({ url, token }) : undefined),
    [url, token],
  );
  return { client, loading: connection ? !accessToken : AsyncResult.isInitial(answered) };
};

export type DashboardArticleProps = { role?: string; design: Design; db: Database.Database };

/** A dashboard, read with the space's connection to the QA service. */
export const DashboardArticle = ({ role, design, db }: DashboardArticleProps) => {
  const { t } = useTranslation(QaNamespace.key);
  const { client, loading } = useClient(db);
  const { invokePromise } = Hooks.useOperationInvoker();
  const handleOpen = useCallback(
    (design: Design) => void invokePromise(LayoutOperation.Open, { subject: [getDashboardPath(db.spaceId, design)] }),
    [invokePromise, db.spaceId],
  );
  return (
    <Panel.Root role={role}>
      <Panel.Body classNames='flex' data-testid='qa.dashboard'>
        {client ? (
          <Suspense fallback={<DashboardLoading />}>
            <QaDashboard key={design} client={client} design={design} onOpen={handleOpen} />
          </Suspense>
        ) : loading ? (
          <DashboardLoading />
        ) : (
          <Status.Empty icon='ph--plugs--regular'>{t('dashboard.not-connected.message')}</Status.Empty>
        )}
      </Panel.Body>
    </Panel.Root>
  );
};

DashboardArticle.displayName = 'DashboardArticle';

export default DashboardArticle;
