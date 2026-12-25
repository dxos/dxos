//
// Copyright 2026 DXOS.org
//

import React, { useMemo } from 'react';

import { type Database, Filter } from '@dxos/echo';
import { useObject, useQuery } from '@dxos/echo-react';
import { Connection } from '@dxos/link';
import { QaService } from '@dxos/qa';
import * as Panel from '@dxos/react-ui/Panel';
import * as Status from '@dxos/react-ui/Status';
import { useTranslation } from '@dxos/react-ui/Theme';

import { QaDashboard } from '#components';
import { type Design } from '#model';

import { getEndpoint, isQaConnection } from '../../connection.ts';
import { QaNamespace } from '../../namespace.ts';

export type DashboardArticleProps = { role?: string; design: Design; db: Database.Database };

/** A dashboard, read with the space's connection to the QA service. */
export const DashboardArticle = ({ role, design, db }: DashboardArticleProps) => {
  const { t } = useTranslation(QaNamespace.key);
  const connection = useQuery(db, Filter.type(Connection.Connection)).find(isQaConnection);
  const [snapshot] = useObject(connection);
  const [accessToken] = useObject(snapshot?.accessToken);
  const { url, token } = (accessToken && getEndpoint(accessToken)) ?? {};
  const client = useMemo(
    () => (url !== undefined && token !== undefined ? QaService.makeClient({ url, token }) : undefined),
    [url, token],
  );
  return (
    <Panel.Root role={role}>
      <Panel.Body classNames='flex' data-testid='qa.dashboard'>
        {client ? (
          <QaDashboard key={design} client={client} design={design} />
        ) : (
          <Status.Empty icon='ph--plugs--regular'>{t('dashboard.not-connected.message')}</Status.Empty>
        )}
      </Panel.Body>
    </Panel.Root>
  );
};

DashboardArticle.displayName = 'DashboardArticle';

export default DashboardArticle;
