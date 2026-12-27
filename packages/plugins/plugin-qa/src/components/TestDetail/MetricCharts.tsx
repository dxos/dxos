//
// Copyright 2026 DXOS.org
//

import React, { useMemo, useState } from 'react';

import { type History, type Metrics } from '@dxos/qa';
import * as Layout from '@dxos/react-ui/Layout';
import { useTranslation } from '@dxos/react-ui/Theme';

import { QaNamespace } from '../../namespace.ts';
import { RunChart, TrendHeadline } from '../RunChart/index.ts';
import { pointsOf } from './change.ts';

const HEIGHT = 132;

export type MetricChartsProps = {
  /** Newest first. */
  entries: History['entries'];
  /** What to chart, with what its numbers mean. */
  metrics: Metrics;
  stage?: string;
  selectedId?: string;
  onSelectRun: (runId: string) => void;
};

/** A chart over the runs for each metric of a test, or of one stage of it, with one crosshair through them all. */
export const MetricCharts = ({ entries, metrics, stage, selectedId, onSelectRun }: MetricChartsProps) => {
  const { t } = useTranslation(QaNamespace.key);
  const [activeRunId, setActiveRunId] = useState<string>();
  const runs = useMemo(() => entries.map(({ run }) => run).reverse(), [entries]);
  const charts = useMemo(
    () => Object.entries(metrics).map(([name, info]) => ({ name, info, points: pointsOf(entries, name, stage) })),
    [entries, metrics, stage],
  );
  return (
    <Layout.Flex column gap='md'>
      {charts.map(({ name, info, points }) => (
        <Layout.Flex key={name} column gap='xs' data-testid='qa.detail.metric'>
          <Layout.Flex align='baseline' justify='between' gap='sm'>
            <h4 className='min-w-0 truncate text-sm' title={name}>
              {name}
            </h4>
            <TrendHeadline runs={runs} points={points} info={info} />
          </Layout.Flex>
          <RunChart
            label={t('charts.chart.label', { name: stage ?? t('detail.whole-test.label'), measure: name })}
            runs={runs}
            points={points}
            info={info}
            height={HEIGHT}
            activeRunId={activeRunId}
            onActiveRunChange={setActiveRunId}
            selectedRunId={selectedId}
            onSelectRun={onSelectRun}
          />
        </Layout.Flex>
      ))}
    </Layout.Flex>
  );
};

MetricCharts.displayName = 'MetricCharts';
