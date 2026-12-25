//
// Copyright 2026 DXOS.org
//

import React from 'react';

import { type MetricInfo, type RunSummary } from '@dxos/qa';
import * as Icon from '@dxos/react-ui/Icon';
import { Flex } from '@dxos/react-ui/Layout';
import { useTranslation } from '@dxos/react-ui/Theme';
import { mx } from '@dxos/ui-theme';

import { type TrendDirection, formatValue, trendOf } from '#model';

import { QaNamespace } from '../../namespace.ts';
import { StatusMark } from '../StatusMark/index.ts';
import { type RunPoint, shortDate } from './RunChart.tsx';
import { RECENT_RUNS, baselineOf, changeOf, formatChange } from './series.ts';

const CHANGE: Record<TrendDirection, string> = {
  better: 'text-green-text',
  worse: 'text-red-text font-medium',
  flat: 'text-fg-muted',
};

export type TrendHeadlineProps = {
  runs: readonly RunSummary[];
  points: readonly (RunPoint | null)[];
  info: MetricInfo;
  size?: 'md' | 'lg';
};

/** The latest value, and how far it is from what the earlier runs measured. */
export const TrendHeadline = ({ runs, points, info, size = 'md' }: TrendHeadlineProps) => {
  const { t } = useTranslation(QaNamespace.key);
  const values = points.map((point) => point?.value);
  const lastIndex = values.findLastIndex((value) => value !== undefined);
  const latest = points[lastIndex];
  if (latest?.value === undefined) {
    return null;
  }

  const { direction } = trendOf(values, info);
  const baseline = baselineOf(values, info);
  const change = baseline && changeOf(latest.value, baseline.median, info);
  const text = change === undefined ? undefined : formatChange(change, info);
  const icon =
    direction === 'flat' || change === undefined
      ? undefined
      : change > 0
        ? 'ph--trend-up--bold'
        : 'ph--trend-down--bold';
  return (
    <Flex gap='xs' align='baseline' classNames='shrink-0 whitespace-nowrap'>
      {lastIndex < runs.length - 1 ? (
        <span className='text-xs text-fg-muted'>
          {t('trends.last-seen.label', { date: shortDate(runs[lastIndex].run.startedAt) })}
        </span>
      ) : (
        text && (
          <span
            className={mx('flex items-center gap-1 self-center text-xs tabular-nums', CHANGE[direction])}
            title={t('trends.baseline-title.label', {
              value: formatValue(baseline?.median, info),
              count: RECENT_RUNS,
            })}
          >
            {icon && <Icon.Icon icon={icon} size='xs' />}
            {t(`trends.${direction}.label`, { change: text })}
          </span>
        )
      )}
      {latest.status !== 'passed' && (
        <span className='self-center'>
          <StatusMark status={latest.status} size='xs' />
        </span>
      )}
      <span className={mx('font-medium', size === 'lg' ? 'text-xl' : 'text-base')}>
        {formatValue(latest.value, info)}
      </span>
    </Flex>
  );
};

TrendHeadline.displayName = 'TrendHeadline';
