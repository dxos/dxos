//
// Copyright 2026 DXOS.org
//

import React from 'react';

import * as Button from '@dxos/react-ui/Button';
import { useTranslation } from '@dxos/react-ui/Theme';
import * as Typography from '@dxos/react-ui/Typography';

import { QaNamespace } from '../../namespace.ts';

export type UpdatedProps = {
  /** When the results shown were read, in ms. */
  at: number;
  refreshing: boolean;
  /** Why the results are not newer than they are. */
  problem?: string;
  onRefresh: () => void;
};

/** How old the results shown are, and a way to read them again. */
export const Updated = ({ at, refreshing, problem, onRefresh }: UpdatedProps) => {
  const { t } = useTranslation(QaNamespace.key);
  return (
    <>
      <span
        className='shrink-0 whitespace-nowrap text-xs text-fg-muted'
        title={problem}
        data-testid='qa.dashboard.updated'
      >
        {problem ? (
          <span className='text-orange-text'>{t('dashboard.stale.label')}</span>
        ) : (
          t('dashboard.updated.label')
        )}{' '}
        <Typography.Timestamp date={at} variant='relative' justNow={t('dashboard.just-now.label')} />
      </span>
      <Button.Root
        variant='ghost'
        iconOnly
        icon='ph--arrow-clockwise--regular'
        spin={refreshing}
        disabled={refreshing}
        label={t('dashboard.refresh.label')}
        onClick={onRefresh}
      />
    </>
  );
};

Updated.displayName = 'Updated';
