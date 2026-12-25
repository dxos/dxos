//
// Copyright 2026 DXOS.org
//

import React, { type ReactNode, useMemo, useState } from 'react';

import { type MetricInfo } from '@dxos/qa';
import * as Button from '@dxos/react-ui/Button';
import { Flex, Grid } from '@dxos/react-ui/Layout';
import * as ScrollArea from '@dxos/react-ui/ScrollArea';
import * as Status from '@dxos/react-ui/Status';
import { useTranslation } from '@dxos/react-ui/Theme';
import { mx } from '@dxos/ui-theme';

import {
  type DashboardProps,
  FIXED_MEASURES,
  type Measure,
  type ResultNode,
  infoOf,
  metricNames,
  trendOf,
} from '#model';

import { QaNamespace } from '../../namespace.ts';
import { RunCommit } from '../Commits/index.ts';
import { RunChart, type RunContextSeries, type RunPoint, shortDate } from './RunChart.tsx';
import { seriesOf } from './series.ts';
import { TrendHeadline } from './TrendHeadline.tsx';

/** Fewer charts get more height, so a small group fills the pane it has. */
const chartHeight = (count: number): number => (count <= 1 ? 440 : count <= 6 ? 220 : 148);

/** More muted lines than this are a tangle, and their names no longer fit beside them. */
const MAX_CONTEXT = 8;

type ChartSpec = {
  id: string;
  title: string;
  variant?: string;
  measure: Measure;
  info: MetricInfo;
  points: (RunPoint | null)[];
  context?: RunContextSeries[];
  /** What a click in the chart selects a run of. */
  target: ResultNode;
  /** Where the title leads, when the chart is of something else than the node shown. */
  drill?: string;
};

const pointsOf = (node: ResultNode, measure: Measure): (RunPoint | null)[] => {
  const values = seriesOf(node, measure);
  return node.cells.map((cell, index) => cell && { status: cell.status, value: values[index] });
};

/** More charts than this are not read, and drawing hundreds takes seconds. */
const MAX_CHARTS = 24;

export type ResultsChartsProps = Pick<DashboardProps, 'matrix' | 'view'> & {
  tree: readonly ResultNode[];
  /** What the charts are of; every root of the tree when absent. */
  node?: ResultNode;
  runId?: string;
  onChoose: (id: string) => void;
  /** A run chosen in the chart of a node, or none again. */
  onSelectRun: (runId: string | undefined, node?: ResultNode) => void;
};

/** Tests over time: a chart per child of a node, per metric, or of the score. */
export const ResultsCharts = ({ matrix, view, tree, node, runId, onChoose, onSelectRun }: ResultsChartsProps) => {
  const { t } = useTranslation(QaNamespace.key);
  const [activeRunId, setActiveRunId] = useState<string>();
  const [shownAll, setShownAll] = useState<string>();
  // Status has no line of its own; the score is the number behind it.
  const measure: Measure = view.axis !== 'runs' || view.measure === 'status' ? 'score' : view.measure;

  const measureLabel = (measure: Measure) =>
    FIXED_MEASURES.some((fixed) => fixed === measure)
      ? t(`measure.${measure === 'status' ? 'score' : measure}.label`)
      : measure;

  const charts = useMemo((): ChartSpec[] => {
    const chartOf = (target: ResultNode, measure: Measure) => ({
      target,
      measure,
      info: infoOf(measure, matrix.metrics),
      points: pointsOf(target, measure),
    });
    const partsOf = (parts: readonly ResultNode[]) =>
      parts.map((child) => ({
        ...chartOf(child, measure),
        id: child.id,
        title: child.name,
        ...(child.hasVariants && child.variant ? { variant: child.variant } : {}),
        drill: child.id,
      }));
    // Everything at once has no values of its own, so whatever the axis there is a chart per root.
    if (!node) {
      return partsOf(tree);
    }
    switch (view.axis) {
      case 'metrics':
        return node.type === 'group'
          ? []
          : ['score', 'durationMs', ...metricNames({ ...node, children: [] })].map((name) => ({
              ...chartOf(node, name),
              id: name,
              title: measureLabel(name),
            }));
      case 'score':
        return [
          {
            ...chartOf(node, 'score'),
            id: node.id,
            title: measureLabel('score'),
            context: node.children.slice(0, MAX_CONTEXT).map((child) => ({
              id: child.id,
              label: child.name,
              values: seriesOf(child, 'score'),
            })),
          },
        ];
      case 'runs':
        return node.children.length === 0
          ? [{ ...chartOf(node, measure), id: node.id, title: measureLabel(measure) }]
          : partsOf(node.children);
    }
  }, [tree, node, view.axis, measure, matrix.metrics, t]);

  const run = matrix.runs.find(({ run }) => run.id === runId);
  const isLarge = charts.length === 1;
  const nodeId = node?.id ?? '';
  const shown = useMemo(() => {
    if (shownAll === nodeId || charts.length <= MAX_CHARTS) {
      return charts;
    }
    const sizeOf = ({ points, info }: ChartSpec) =>
      Math.abs(
        trendOf(
          points.map((point) => point?.value),
          info,
        ).change ?? 0,
      );
    // What is left out must be what moved the least.
    return [...charts].sort((left, right) => sizeOf(right) - sizeOf(left)).slice(0, MAX_CHARTS);
  }, [charts, shownAll, nodeId]);

  return (
    <ScrollArea.Root orientation='vertical'>
      <ScrollArea.Viewport>
        <Flex column gap='md' classNames='p-4'>
          <Flex gap='md' align='center' justify='between' wrap classNames='min-h-6 text-xs text-fg-muted'>
            {run ? (
              <Flex gap='xs' align='center' classNames='min-w-0'>
                <span className='h-3 w-0.5 shrink-0 bg-focus' />
                <span className='whitespace-nowrap text-fg'>
                  {t('charts.selected-run.label', { date: shortDate(run.run.startedAt) })}
                </span>
                <span className='font-mono'>{run.source.commit.slice(0, 7)}</span>
                <span className='truncate'>{run.source.branch ?? t('charts.unnamed-branch.label')}</span>
                <RunCommit source={run.source} classNames='truncate whitespace-nowrap' />
                <Button.Root
                  variant='ghost'
                  size='xs'
                  iconOnly
                  icon='ph--x--regular'
                  label={t('charts.clear-run.label')}
                  onClick={() => onSelectRun(undefined)}
                />
              </Flex>
            ) : (
              !isLarge && <Tally charts={charts} />
            )}
            <Legend />
          </Flex>
          {charts.length === 0 ? (
            <Status.Empty icon='ph--chart-line--regular'>{t('charts.no-metrics.message')}</Status.Empty>
          ) : (
            <Grid gap='md' classNames={mx(!isLarge && 'grid-cols-[repeat(auto-fill,minmax(min(20rem,100%),1fr))]')}>
              {shown.map((chart) => (
                <ChartCard key={chart.id} chart={chart} runs={matrix.runs} onDrill={onChoose}>
                  <RunChart
                    label={t('charts.chart.label', { name: chart.title, measure: measureLabel(chart.measure) })}
                    runs={matrix.runs}
                    points={chart.points}
                    info={chart.info}
                    context={chart.context}
                    height={chartHeight(charts.length)}
                    activeRunId={activeRunId}
                    onActiveRunChange={setActiveRunId}
                    selectedRunId={runId}
                    onSelectRun={(id) => onSelectRun(id, chart.target)}
                  />
                </ChartCard>
              ))}
            </Grid>
          )}
          {shown.length < charts.length && (
            <Flex align='center' gap='sm' classNames='text-sm text-fg-muted'>
              <span>{t('charts.left-out.message', { shown: shown.length, count: charts.length })}</span>
              <Button.Root variant='ghost' label={t('charts.show-all.label')} onClick={() => setShownAll(nodeId)} />
            </Flex>
          )}
        </Flex>
      </ScrollArea.Viewport>
    </ScrollArea.Root>
  );
};

ResultsCharts.displayName = 'ResultsCharts';

type ChartCardProps = {
  chart: ChartSpec;
  runs: DashboardProps['matrix']['runs'];
  onDrill: (id: string) => void;
  children: ReactNode;
};

const ChartCard = ({ chart, runs, onDrill, children }: ChartCardProps) => {
  const { direction } = trendOf(
    chart.points.map((point) => point?.value),
    chart.info,
  );
  const { drill } = chart;
  const title = (
    <>
      <span className='truncate'>{chart.title}</span>
      {chart.variant && <span className='shrink-0 font-normal text-fg-muted'>· {chart.variant}</span>}
    </>
  );
  return (
    <Flex
      column
      gap='xs'
      classNames={mx(
        'min-w-0 rounded-md border p-3',
        direction === 'worse' ? 'border-red-border/60' : 'border-separator',
      )}
      data-trend={direction}
    >
      <Flex gap='sm' align='baseline' justify='between' classNames='h-7'>
        {drill === undefined ? (
          <h3 className='flex min-w-0 items-baseline gap-1.5 text-sm font-medium'>{title}</h3>
        ) : (
          <h3 className='min-w-0 text-sm font-medium'>
            <button
              type='button'
              className='flex max-w-full items-baseline gap-1.5 hover:underline dx-focus-ring-inset'
              onClick={() => onDrill(drill)}
            >
              {title}
            </button>
          </h3>
        )}
        <TrendHeadline runs={runs} points={chart.points} info={chart.info} />
      </Flex>
      {children}
    </Flex>
  );
};

/** How many of the charts below moved, so a regression under the fold is still announced. */
const Tally = ({ charts }: { charts: readonly ChartSpec[] }) => {
  const { t } = useTranslation(QaNamespace.key);
  const counts = { worse: 0, better: 0, flat: 0 };
  for (const { points, info } of charts) {
    counts[
      trendOf(
        points.map((point) => point?.value),
        info,
      ).direction
    ]++;
  }
  return (
    <Flex gap='sm'>
      {counts.worse > 0 && (
        <span className='font-medium text-red-text'>{t('charts.count-worse.label', { count: counts.worse })}</span>
      )}
      {counts.better > 0 && (
        <span className='text-green-text'>{t('charts.count-better.label', { count: counts.better })}</span>
      )}
      {counts.flat > 0 && <span>{t('charts.count-steady.label', { count: counts.flat })}</span>}
    </Flex>
  );
};

const LEGEND = [
  { key: 'trend', mark: <path d='M0 7H14' className='stroke-blue-text' strokeWidth={2} /> },
  { key: 'variance', mark: <rect x={0} y={3} width={14} height={8} className='fill-fg opacity-15' /> },
  { key: 'baseline', mark: <path d='M0 7H14' className='stroke-fg-muted' strokeDasharray='4 2' /> },
  { key: 'failed', mark: <path d='M3 3L11 11M11 3L3 11' className='stroke-red-text' strokeWidth={2} /> },
  { key: 'flaky', mark: <path d='M7 2L12 7L7 12L2 7Z' className='stroke-orange-text' strokeWidth={2} /> },
  { key: 'missing', mark: <circle cx={7} cy={7} r={2.5} className='stroke-fg-muted' /> },
] as const;

const Legend = () => {
  const { t } = useTranslation(QaNamespace.key);
  return (
    <Flex gap='md' align='center' classNames='ms-auto'>
      {LEGEND.map(({ key, mark }) => (
        <Flex key={key} gap='xs' align='center'>
          <svg width={14} height={14} aria-hidden='true' className='fill-none'>
            {mark}
          </svg>
          {t(`charts.legend-${key}.label`)}
        </Flex>
      ))}
    </Flex>
  );
};
