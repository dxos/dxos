//
// Copyright 2026 DXOS.org
//

import React from 'react';

import { type Matrix, type RunSummary, TestStatus } from '@dxos/qa';
import * as Button from '@dxos/react-ui/Button';
import * as Layout from '@dxos/react-ui/Layout';
import { useTranslation } from '@dxos/react-ui/Theme';
import * as Tooltip from '@dxos/react-ui/Tooltip';
import { mx } from '@dxos/ui-theme';

import { type Axis, FIXED_MEASURES, type Measure, formatValue, infoOf } from '#model';

import { QaNamespace } from '../../namespace.ts';
import { RunCommit } from '../Commits/index.ts';
import { type GridColumn, HEADER_HEIGHT, TREND_WIDTH } from './columns.ts';
import { runDate, runDateTime, runDay, runMonth, shortCommit } from './format.ts';

const RunDetails = ({ summary }: { summary: RunSummary }) => {
  const { t } = useTranslation(QaNamespace.key);
  return (
    <Layout.Flex column gap='xs' classNames='p-1 tabular-nums'>
      <span>
        {summary.run.name} · {runDateTime(summary)}
      </span>
      <span className='font-mono'>
        {shortCommit(summary, 10)} {summary.source.branch}
      </span>
      <RunCommit source={summary.source} />
      <Layout.Grid cols={['auto', 1]} gap='xs' grow={false}>
        {TestStatus.literals.map((status) => (
          <React.Fragment key={status}>
            <span>{t(`status.${status}.label`)}</span>
            <span className='text-end'>{summary.counts[status]}</span>
          </React.Fragment>
        ))}
        <span>{t('measure.score.label')}</span>
        <span className='text-end'>{formatValue(summary.score, infoOf('score', {}))}</span>
        <span>{t('measure.durationMs.label')}</span>
        <span className='text-end'>{formatValue(summary.durationMs, infoOf('durationMs', {}))}</span>
      </Layout.Grid>
    </Layout.Flex>
  );
};

export type GridHeaderProps = {
  axis: Axis;
  runs: Matrix['runs'];
  columns: readonly GridColumn[];
  runIndex: number;
  selectedRunIndex?: number;
  treeWidth: number;
  /** What the trend column follows. */
  trend: Measure;
  onExpandAll: () => void;
  onCollapseAll: () => void;
};

export const GridHeader = ({
  axis,
  runs,
  columns,
  runIndex,
  selectedRunIndex,
  treeWidth,
  trend,
  onExpandAll,
  onCollapseAll,
}: GridHeaderProps) => {
  const { t } = useTranslation(QaNamespace.key);
  const current = runs.at(runIndex);
  // A status has no size, so its trend is of the score behind it.
  const followed = trend === 'status' ? 'score' : trend;
  return (
    <Layout.Flex
      role='row'
      aria-rowindex={1}
      classNames='sticky top-0 z-20 min-w-full border-b border-separator bg-base-surface text-xs text-fg-muted'
      style={{ height: HEADER_HEIGHT }}
    >
      <Layout.Flex
        role='columnheader'
        align='center'
        gap='xs'
        classNames='sticky start-0 z-10 shrink-0 bg-inherit ps-2 pe-2'
        style={{ width: treeWidth }}
      >
        <Button.Root
          variant='ghost'
          size='sm'
          iconOnly
          icon='ph--arrows-out-line-vertical--regular'
          label={t('results-grid.expand-all.label')}
          onClick={onExpandAll}
        />
        <Button.Root
          variant='ghost'
          size='sm'
          iconOnly
          icon='ph--arrows-in-line-vertical--regular'
          label={t('results-grid.collapse-all.label')}
          onClick={onCollapseAll}
        />
        {/* Every column reads one run here, so the run is named once, beside them. */}
        {axis !== 'runs' && current && (
          <Tooltip.Trigger asChild content={<RunDetails summary={current} />}>
            <span className='ms-auto truncate tabular-nums'>
              {runDate(current)} · <span className='font-mono'>{shortCommit(current)}</span>
            </span>
          </Tooltip.Trigger>
        )}
      </Layout.Flex>
      <Layout.Flex
        role='columnheader'
        align='end'
        classNames='sticky z-10 shrink-0 border-e border-separator bg-inherit pb-1.5'
        style={{ width: TREND_WIDTH, insetInlineStart: treeWidth }}
      >
        <span className='truncate' title={t('results-grid.trend.description')}>
          {t('results-grid.trend.label', {
            measure: FIXED_MEASURES.some((name) => name === followed) ? t(`measure.${followed}.label`) : followed,
          })}
        </span>
      </Layout.Flex>
      {columns.map((column) => {
        const summary = runs.at(column.runIndex);
        if (column.type === 'run' && summary) {
          const narrow = column.measure === 'status';
          const before = runs.slice(0, column.runIndex).at(-1);
          // A narrow column has room for the day alone, so the month is named where it starts.
          const month = before && runMonth(before) === runMonth(summary) ? undefined : runMonth(summary);
          return (
            <Tooltip.Trigger key={column.id} asChild content={<RunDetails summary={summary} />}>
              <div
                role='columnheader'
                aria-current={column.runIndex === selectedRunIndex ? 'true' : undefined}
                className={mx(
                  'flex shrink-0 flex-col justify-end pb-1 leading-3.5 whitespace-nowrap tabular-nums',
                  'aria-[current=true]:bg-selected-surface aria-[current=true]:text-fg',
                  narrow ? 'items-center' : 'items-end pe-2',
                )}
                style={{ width: column.width }}
              >
                {narrow && <span>{month}</span>}
                <span>{narrow ? runDay(summary) : runDate(summary)}</span>
                <span className='font-mono text-[10px] text-fg-muted'>{shortCommit(summary, narrow ? 4 : 7)}</span>
              </div>
            </Tooltip.Trigger>
          );
        }
        const fixed = FIXED_MEASURES.some((name) => name === column.measure);
        return (
          <div
            key={column.id}
            role='columnheader'
            className={mx(
              'flex shrink-0 items-end pb-1.5',
              column.type === 'bar'
                ? 'ps-10'
                : column.type === 'change'
                  ? 'ps-4'
                  : column.measure === 'status'
                    ? 'justify-center'
                    : 'justify-end pe-2',
            )}
            style={{ width: column.width }}
          >
            <span className='truncate' title={column.measure}>
              {column.type === 'change'
                ? t('results-grid.change.label')
                : fixed
                  ? t(`measure.${column.measure}.label`)
                  : column.measure}
            </span>
          </div>
        );
      })}
    </Layout.Flex>
  );
};

GridHeader.displayName = 'GridHeader';
