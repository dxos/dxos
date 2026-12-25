//
// Copyright 2026 DXOS.org
//

import React, { type ReactNode, useMemo, useState } from 'react';

import { type MetricInfo } from '@dxos/qa';
import * as Button from '@dxos/react-ui/Button';
import { Flex, Grid } from '@dxos/react-ui/Layout';
import * as Panel from '@dxos/react-ui/Panel';
import * as ScrollArea from '@dxos/react-ui/ScrollArea';
import * as Splitter from '@dxos/react-ui/Splitter';
import { useTranslation } from '@dxos/react-ui/Theme';
import { mx } from '@dxos/ui-theme';

import {
  type DashboardProps,
  FIXED_MEASURES,
  type Measure,
  type ResultNode,
  findNode,
  infoOf,
  metricNames,
  trendOf,
  viewTree,
} from '#model';

import { QaNamespace } from '../../namespace.ts';
import { RunCommit } from '../Commits/index.ts';
import { DashboardControls } from '../DashboardControls/index.ts';
import { RunChart, type RunContextSeries, type RunPoint, shortDate } from './RunChart.tsx';
import { seriesOf } from './series.ts';
import { TrendHeadline } from './TrendHeadline.tsx';
import { TrendTree } from './TrendTree.tsx';

const TREE_SIZE = 21;
const MIN_PANE = 14;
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

const pathTo = (nodes: readonly ResultNode[], id: string): ResultNode[] => {
  const next = nodes.find((node) => findNode([node], id));
  return next ? [next, ...(next.id === id ? [] : pathTo(next.children, id))] : [];
};

const testsOf = (nodes: readonly ResultNode[]): ResultNode[] =>
  nodes.flatMap((node) => (node.type === 'group' ? testsOf(node.children) : [node]));

/** Where to open when nothing is selected: the test that got worse the most, or else the first. */
const startingTest = (
  nodes: readonly ResultNode[],
  measure: Measure,
  { metrics }: DashboardProps['matrix'],
): ResultNode | undefined => {
  const info = infoOf(measure, metrics);
  const tests = testsOf(nodes);
  const [worst] = tests
    .flatMap((test) => {
      const { direction, change = 0 } = trendOf(seriesOf(test, measure), info);
      return direction === 'worse' ? [{ test, change: Math.abs(change) }] : [];
    })
    .sort((left, right) => right.change - left.change);
  return worst?.test ?? tests.at(0);
};

/** Tests over time: a tree of trends to choose from, and a chart per child, per metric, or of the score. */
export const ResultsTrends = ({ matrix, view, onViewChange, selection, onSelectionChange }: DashboardProps) => {
  const { t } = useTranslation(QaNamespace.key);
  const [chosenId, setChosenId] = useState<string>();
  // A selection names a test, so the run chosen while looking at a group has nowhere else to live.
  const [groupRunId, setGroupRunId] = useState<string>();
  const [activeRunId, setActiveRunId] = useState<string>();

  const tree = useMemo(() => viewTree(matrix, view), [matrix, view]);
  // Status has no line of its own; the score is the number behind it.
  const measure: Measure = view.axis !== 'runs' || view.measure === 'status' ? 'score' : view.measure;
  const selectedId = selection && (selection.stage ? `${selection.testId}/${selection.stage}` : selection.testId);
  const chosen = chosenId === undefined ? undefined : findNode(tree, chosenId);
  const around = (test: ResultNode | undefined): ResultNode | undefined =>
    // A test without stages is better seen beside its siblings, except by metric, which only a test has.
    test && test.children.length === 0 && view.axis === 'runs' ? (pathTo(tree, test.id).at(-2) ?? test) : test;
  // Selecting a run in a child's chart must not replace the charts around it; a selection from elsewhere does.
  const node =
    chosen && (selectedId === undefined || findNode([chosen], selectedId))
      ? chosen
      : around((selection && findNode(tree, selection.testId)) ?? startingTest(tree, measure, matrix));
  const runId = selection ? selection.runId : groupRunId;

  const select = (shown: ResultNode, target: ResultNode, nextRunId: string | undefined) => {
    setChosenId(shown.id);
    setGroupRunId(nextRunId);
    onSelectionChange(
      target.row && {
        testId: target.row.testId,
        ...(target.row.stage === undefined ? {} : { stage: target.row.stage }),
        ...(nextRunId === undefined ? {} : { runId: nextRunId }),
      },
    );
  };

  const handleChoose = (id: string) => {
    const next = findNode(tree, id);
    if (next) {
      select(next, next, runId);
    }
  };

  const measureLabel = (measure: Measure) =>
    FIXED_MEASURES.some((fixed) => fixed === measure)
      ? t(`measure.${measure === 'status' ? 'score' : measure}.label`)
      : measure;

  const charts = useMemo((): ChartSpec[] => {
    if (!node) {
      return [];
    }
    const chartOf = (target: ResultNode, measure: Measure) => ({
      target,
      measure,
      info: infoOf(measure, matrix.metrics),
      points: pointsOf(target, measure),
    });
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
          : node.children.map((child) => ({
              ...chartOf(child, measure),
              id: child.id,
              title: child.name,
              ...(child.hasVariants && child.variant ? { variant: child.variant } : {}),
              drill: child.id,
            }));
    }
  }, [node, view.axis, measure, matrix.metrics, t]);

  const path = node ? pathTo(tree, node.id) : [];
  const run = matrix.runs.find(({ run }) => run.id === runId);
  const isLarge = charts.length === 1;

  return (
    <Panel.Root classNames='bg-base-surface'>
      <Panel.Header>
        <DashboardControls matrix={matrix} view={view} onViewChange={onViewChange} divides='charts' />
      </Panel.Header>
      <Panel.Body asChild>
        <Splitter.Root orientation='horizontal' anchor='start' resizable defaultSize={TREE_SIZE} minSize={MIN_PANE}>
          <Splitter.Panel position='start'>
            <TrendTree
              tree={tree}
              metrics={matrix.metrics}
              measure={measure}
              measureLabel={measureLabel(measure)}
              currentId={node?.id}
              onCurrentChange={handleChoose}
            />
          </Splitter.Panel>
          <Splitter.ResizeTrigger aria-label={t('trends.resize.label')} />
          <Splitter.Panel position='end'>
            <ScrollArea.Root orientation='vertical'>
              <ScrollArea.Viewport>
                {node ? (
                  <Flex column gap='md' classNames='p-4'>
                    <Flex column gap='xs'>
                      <Flex gap='md' align='baseline' justify='between'>
                        <h2 className='min-w-0 truncate text-lg font-medium'>
                          {path.slice(0, -1).map((parent) => (
                            <span key={parent.id} className='font-normal text-fg-muted'>
                              {parent.name} ›{' '}
                            </span>
                          ))}
                          {node.name}
                          {node.variant && <span className='font-normal text-fg-muted'> · {node.variant}</span>}
                        </h2>
                        {!isLarge && view.axis === 'runs' && (
                          <TrendHeadline
                            runs={matrix.runs}
                            points={pointsOf(node, measure)}
                            info={infoOf(measure, matrix.metrics)}
                            size='lg'
                          />
                        )}
                      </Flex>
                      <Flex gap='md' align='center' justify='between' wrap classNames='min-h-6 text-xs text-fg-muted'>
                        {run ? (
                          <Flex gap='xs' align='center'>
                            <span className='h-3 w-0.5 bg-focus' />
                            <span className='text-fg'>
                              {t('trends.selected-run.label', { date: shortDate(run.run.startedAt) })}
                            </span>
                            <span className='font-mono'>{run.source.commit.slice(0, 7)}</span>
                            <span>{run.source.branch ?? t('trends.unnamed-branch.label')}</span>
                            <RunCommit source={run.source} classNames='truncate whitespace-nowrap' />
                            <Button.Root
                              variant='ghost'
                              size='xs'
                              iconOnly
                              icon='ph--x--regular'
                              label={t('trends.clear-run.label')}
                              onClick={() => {
                                setGroupRunId(undefined);
                                onSelectionChange(selection && { ...selection, runId: undefined });
                              }}
                            />
                          </Flex>
                        ) : (
                          !isLarge && <Tally charts={charts} />
                        )}
                        <Legend />
                      </Flex>
                    </Flex>
                    {charts.length === 0 ? (
                      <Message>{t('trends.no-metrics.message')}</Message>
                    ) : (
                      <Grid gap='md' classNames={mx(!isLarge && 'grid-cols-[repeat(auto-fill,minmax(20rem,1fr))]')}>
                        {charts.map((chart) => (
                          <ChartCard key={chart.id} chart={chart} runs={matrix.runs} onDrill={handleChoose}>
                            <RunChart
                              label={t('trends.chart.label', {
                                name: chart.title,
                                measure: measureLabel(chart.measure),
                              })}
                              runs={matrix.runs}
                              points={chart.points}
                              info={chart.info}
                              context={chart.context}
                              height={chartHeight(charts.length)}
                              activeRunId={activeRunId}
                              onActiveRunChange={setActiveRunId}
                              selectedRunId={runId}
                              onSelectRun={(id) => select(node, chart.target, id)}
                            />
                          </ChartCard>
                        ))}
                      </Grid>
                    )}
                  </Flex>
                ) : (
                  <Message>{t('trends.no-tests.message')}</Message>
                )}
              </ScrollArea.Viewport>
            </ScrollArea.Root>
          </Splitter.Panel>
        </Splitter.Root>
      </Panel.Body>
    </Panel.Root>
  );
};

ResultsTrends.displayName = 'ResultsTrends';

const Message = ({ children }: { children: ReactNode }) => (
  <Flex center role='status' classNames='p-8 text-sm text-fg-muted'>
    {children}
  </Flex>
);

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
        <span className='font-medium text-red-text'>{t('trends.count-worse.label', { count: counts.worse })}</span>
      )}
      {counts.better > 0 && (
        <span className='text-green-text'>{t('trends.count-better.label', { count: counts.better })}</span>
      )}
      {counts.flat > 0 && <span>{t('trends.count-steady.label', { count: counts.flat })}</span>}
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
          {t(`trends.legend-${key}.label`)}
        </Flex>
      ))}
    </Flex>
  );
};
