//
// Copyright 2026 DXOS.org
//

import React, { Fragment } from 'react';

import { type Matrix, type RunSummary, TestStatus } from '@dxos/qa';
import * as Button from '@dxos/react-ui/Button';
import * as Layout from '@dxos/react-ui/Layout';
import { useTranslation } from '@dxos/react-ui/Theme';
import * as Tooltip from '@dxos/react-ui/Tooltip';
import { mx } from '@dxos/ui-theme';

import { type Day, FIXED_MEASURES, type Measure, formatValue, infoOf } from '#model';

import { QaNamespace } from '../../namespace.ts';
import { RunCommit } from '../Commits/index.ts';
import { CURRENT_WIDTH, type GridColumn, HEADER_HEIGHT, nameParts } from './columns.ts';
import { runDate, runDateTime, runDay, runFullDate, runMonth, runWeekday, shortCommit } from './format.ts';

const RunDetails = ({ summary, day }: { summary: RunSummary; day?: Day }) => {
  const { t } = useTranslation(QaNamespace.key);
  return (
    <Layout.Flex column gap='xs' classNames='p-1 tabular-nums'>
      {day ? (
        <span>
          {runFullDate(summary)} · {t('table.runs.label', { count: day.runs.length })}
        </span>
      ) : (
        <>
          <span>
            {summary.run.name} · {runDateTime(summary)}
          </span>
          <span className='font-mono'>
            {shortCommit(summary, 10)} {summary.source.branch}
          </span>
          <RunCommit source={summary.source} />
        </>
      )}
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
  runs: Matrix['runs'];
  /** Given when a column is a day. */
  days?: readonly Day[];
  columns: readonly GridColumn[];
  selectedRunIndex?: number;
  treeWidth: number;
  /** What the column beside the names shows. */
  current: Measure;
  onExpandAll: () => void;
  onCollapseAll: () => void;
};

export const GridHeader = ({
  runs,
  days,
  columns,
  selectedRunIndex,
  treeWidth,
  current: measure,
  onExpandAll,
  onCollapseAll,
}: GridHeaderProps) => {
  const { t } = useTranslation(QaNamespace.key);
  // A status has no size, so the number is of the score behind it.
  const followed = measure === 'status' ? 'score' : measure;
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
          label={t('table.expand-all.label')}
          onClick={onExpandAll}
        />
        <Button.Root
          variant='ghost'
          size='sm'
          iconOnly
          icon='ph--arrows-in-line-vertical--regular'
          label={t('table.collapse-all.label')}
          onClick={onCollapseAll}
        />
      </Layout.Flex>
      <Layout.Flex
        role='columnheader'
        align='end'
        classNames='sticky z-10 shrink-0 border-e border-separator bg-inherit ps-2 pb-1.5'
        style={{ width: CURRENT_WIDTH, insetInlineStart: treeWidth }}
      >
        <span className='truncate' title={t('table.current.description')}>
          {FIXED_MEASURES.some((name) => name === followed) ? t(`measure.${followed}.label`) : followed}
        </span>
      </Layout.Flex>
      {columns.map((column) => {
        const summary = column.runIndex === undefined ? undefined : runs[column.runIndex];
        const day = column.runIndex === undefined ? undefined : days?.[column.runIndex];
        if (summary) {
          const narrow = column.measure === 'status';
          const before = runs.slice(0, column.runIndex).at(-1);
          // A narrow column has room for the day alone, so the month is named where it starts.
          const month = before && runMonth(before) === runMonth(summary) ? undefined : runMonth(summary);
          return (
            <Tooltip.Trigger key={column.id} asChild content={<RunDetails summary={summary} day={day} />}>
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
                {day ? (
                  <span className='text-[10px] text-fg-muted'>{runWeekday(summary)}</span>
                ) : (
                  <span className='font-mono text-[10px] text-fg-muted'>{shortCommit(summary, narrow ? 4 : 7)}</span>
                )}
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
              column.measure === 'status' ? 'justify-center' : 'justify-end pe-2',
            )}
            style={{ width: column.width }}
          >
            <span className='text-end leading-3.5'>
              {fixed
                ? t(`measure.${column.measure}.label`)
                : nameParts(column.measure).map((part, index) => (
                    <Fragment key={index}>
                      {index > 0 && <wbr />}
                      {part}
                    </Fragment>
                  ))}
            </span>
          </div>
        );
      })}
    </Layout.Flex>
  );
};

GridHeader.displayName = 'GridHeader';
