//
// Copyright 2026 DXOS.org
//

import React from 'react';

import { type Matrix, TestStatus } from '@dxos/qa';
import * as Layout from '@dxos/react-ui/Layout';
import { useTranslation } from '@dxos/react-ui/Theme';
import { mx } from '@dxos/ui-theme';

import { type DashboardView, type Day } from '#model';

import { QaNamespace } from '../../namespace.ts';
import { StatusMark } from '../StatusMark/index.ts';
import { heatClasses } from './GridCell.tsx';

const SCALE = [-3, -2, -1, 0, 1, 2, 3] as const;

export type GridFooterProps = {
  matrix: Matrix;
  /** Given when a column is a day. */
  days?: readonly Day[];
  view: DashboardView;
  tests: number;
  statuses: boolean;
  /** The columns are metrics, and nothing shown has any of its own. */
  noMetrics: boolean;
};

/** What is shown and how to read it. */
export const GridFooter = ({ matrix, days, view, tests, statuses, noMetrics }: GridFooterProps) => {
  const { t } = useTranslation(QaNamespace.key);
  const runs = days ? days.reduce((sum, day) => sum + day.runs.length, 0) : matrix.runs.length;
  return (
    <Layout.Flex align='center' gap='md' classNames='h-7 overflow-hidden px-3 text-xs whitespace-nowrap text-fg-muted'>
      <span className='tabular-nums'>
        {t('table.tests.label', { count: tests })} · {t('table.runs.label', { count: runs })}
        {days && ` · ${t('table.days.label', { count: days.length })}`}
        {view.onlyMain && ` · ${t('table.only-main.label')}`}
      </span>
      {matrix.truncated && <span className='text-orange-text'>{t('table.truncated.message')}</span>}
      {noMetrics && <span className='truncate'>{t('table.no-metrics.message')}</span>}
      <span className='grow' />
      {statuses ? (
        TestStatus.literals.map((status) => (
          <Layout.Flex key={status} asChild align='center' gap='xs'>
            <span>
              <StatusMark status={status} size='xs' />
              {t(`status.${status}.label`)}
            </span>
          </Layout.Flex>
        ))
      ) : (
        <Layout.Flex align='center' gap='xs'>
          <span>{t('table.legend.worse.label')}</span>
          {SCALE.map((heat) => (
            <span
              key={heat}
              className={mx('h-3 w-4 rounded-xs border border-separator-subtle', heatClasses(heat))}
              aria-hidden
            />
          ))}
          <span>{t('table.legend.better.label')}</span>
        </Layout.Flex>
      )}
      <span>{t('table.legend.blank.label')}</span>
    </Layout.Flex>
  );
};

GridFooter.displayName = 'GridFooter';
