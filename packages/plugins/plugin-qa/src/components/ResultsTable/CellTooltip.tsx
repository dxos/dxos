//
// Copyright 2026 DXOS.org
//

import React, { type RefObject } from 'react';

import { type Matrix } from '@dxos/qa';
import * as Layout from '@dxos/react-ui/Layout';
import { useTranslation } from '@dxos/react-ui/Theme';
import * as Tooltip from '@dxos/react-ui/Tooltip';

import {
  type Day,
  FIXED_MEASURES,
  type FlatNode,
  type Measure,
  type ResultNode,
  combinationOf,
  formatValue,
  infoOf,
  medianOf,
  runOfDay,
  valueOf,
} from '#model';

import { QaNamespace } from '../../namespace.ts';
import { RunCommit } from '../Commits/index.ts';
import { type GridColumn, cellIndexOf } from './columns.ts';
import { runDateTime, runFullDate, shortCommit } from './format.ts';
import { useHoveredCell } from './useHoveredCell.ts';

type CellDetailsProps = { matrix: Matrix; days?: readonly Day[]; node: ResultNode; column: GridColumn };

const CellDetails = ({ matrix, days, node, column }: CellDetailsProps) => {
  const { t } = useTranslation(QaNamespace.key);
  const index = cellIndexOf(node, column);
  const newest = matrix.runs[index];
  if (!newest) {
    return null;
  }
  const day = days?.[index];
  // Of a day, the run whose status the cell shows; a group has no one run.
  const summary = day ? node.row && runOfDay(day, node.row) : newest;
  const cell = node.cells[index] ?? null;
  const measures: Measure[] = [...new Set<Measure>(['score', 'durationMs', column.measure])].filter(
    (measure) => measure !== 'status',
  );
  return (
    <Layout.Flex column gap='xs' classNames='p-1 tabular-nums'>
      <span className='font-medium'>{node.name}</span>
      {day && (
        <span>
          {runFullDate(newest)} · {t('table.runs.label', { count: day.runs.length })}
        </span>
      )}
      {summary && (
        <>
          <span>
            {runDateTime(summary)} · <span className='font-mono'>{shortCommit(summary)}</span>
          </span>
          <RunCommit source={summary.source} />
        </>
      )}
      {cell ? (
        <Layout.Grid cols={['auto', 'auto', 'auto']} gap='xs' grow={false}>
          <span>{t('measure.status.label')}</span>
          <span className='col-span-2'>
            {t(`status.${cell.status}.label`)}
            {cell.counts && ` (${cell.counts[cell.status]})`}
          </span>
          {measures.map((measure) => {
            const info = infoOf(measure, matrix.metrics);
            return (
              <React.Fragment key={measure}>
                <span>
                  {FIXED_MEASURES.some((fixed) => fixed === measure) ? t(`measure.${measure}.label`) : measure}
                </span>
                <span>
                  {formatValue(valueOf(cell, measure), info)}
                  {isCombined(node, index, measure) && ` ${t(`table.combined-${combinationOf(measure, info)}.label`)}`}
                </span>
                <span>
                  {t('table.usually.label', {
                    value: formatValue(medianOf(node.cells.map((cell) => valueOf(cell, measure))), info),
                  })}
                </span>
              </React.Fragment>
            );
          })}
        </Layout.Grid>
      ) : (
        <span>{t('table.not-run.label')}</span>
      )}
    </Layout.Flex>
  );
};

/** Whether a test's value is made of its stages', and not its own. */
const isCombined = ({ type, row, children }: ResultNode, index: number, measure: Measure): boolean =>
  type === 'test' &&
  children.length > 0 &&
  !FIXED_MEASURES.some((fixed) => fixed === measure) &&
  !(measure in (row?.cells[index]?.metrics ?? {}));

export type CellTooltipProps = {
  viewportRef: RefObject<HTMLElement | null>;
  matrix: Matrix;
  /** Given when a column is a day. */
  days?: readonly Day[];
  rows: readonly FlatNode[];
  columns: readonly GridColumn[];
};

/** One tooltip for the whole grid: a tooltip per cell would be a thousand state machines on screen. */
export const CellTooltip = ({ viewportRef, matrix, days, rows, columns }: CellTooltipProps) => {
  const target = useHoveredCell(viewportRef);
  const node = target && rows.at(target.row)?.node;
  if (!target || !node) {
    return null;
  }
  const column = target.column === undefined ? undefined : columns.at(target.column);
  return (
    <Tooltip.Root
      key={`${target.row}/${target.column}`}
      open
      positioning={{ placement: 'bottom', getAnchorRect: () => target.rect }}
    >
      <Tooltip.Content>
        {column ? <CellDetails matrix={matrix} days={days} node={node} column={column} /> : node.name}
      </Tooltip.Content>
    </Tooltip.Root>
  );
};

CellTooltip.displayName = 'CellTooltip';
