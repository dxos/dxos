//
// Copyright 2026 DXOS.org
//

import React from 'react';

import * as Layout from '@dxos/react-ui/Layout';
import * as Status from '@dxos/react-ui/Status';
import { useTranslation } from '@dxos/react-ui/Theme';

import { QaNamespace } from '../../namespace.ts';

/** Stands for a dashboard until its code, its connection and its results are there. */
export const DashboardLoading = () => {
  const { t } = useTranslation(QaNamespace.key);
  return (
    <Layout.Flex
      column
      grow
      gap='md'
      classNames='p-4'
      role='status'
      aria-label={t('dashboard.loading.label')}
      data-testid='qa.dashboard.loading'
    >
      <Status.Skeleton classNames='w-1/3' />
      <Status.Skeleton classNames='h-24' />
      <Status.Skeleton />
      <Status.Skeleton />
      <Status.Skeleton />
      <Status.Skeleton />
    </Layout.Flex>
  );
};

DashboardLoading.displayName = 'DashboardLoading';
