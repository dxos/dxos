//
// Copyright 2026 DXOS.org
//

import React, { type RefObject, useEffect, useState } from 'react';

import { type Matrix } from '@dxos/qa';
import * as Layout from '@dxos/react-ui/Layout';
import { useTranslation } from '@dxos/react-ui/Theme';
import * as Tooltip from '@dxos/react-ui/Tooltip';

import {
  FIXED_MEASURES,
  type FlatNode,
  type Measure,
  type ResultNode,
  formatValue,
  infoOf,
  medianOf,
  valueOf,
} from '#model';

import { QaNamespace } from '../../namespace.ts';
import { RunCommit } from '../Commits/index.ts';
import { type GridColumn } from './columns.ts';
import { runDateTime, shortCommit } from './format.ts';

const OPEN_DELAY = 250;

/** A cell, or a name that is cut off, which has no column. */
type Target = { row: number; column?: number; rect: DOMRect };

/** The row and column a grid event happened on. */
export const cellAt = (target: EventTarget | null): { row?: number; column?: number; element?: Element } => {
  if (!(target instanceof Element)) {
    return {};
  }
  const element = target.closest('[data-column]') ?? undefined;
  const row = target.closest('[data-index]')?.getAttribute('data-index');
  const column = element?.getAttribute('data-column');
  return {
    ...(row ? { row: Number(row) } : {}),
    ...(column ? { column: Number(column) } : {}),
    ...(element ? { element } : {}),
  };
};

type CellDetailsProps = { matrix: Matrix; node: ResultNode; column: GridColumn };

const CellDetails = ({ matrix, node, column }: CellDetailsProps) => {
  const { t } = useTranslation(QaNamespace.key);
  const summary = matrix.runs.at(column.runIndex);
  if (!summary) {
    return null;
  }
  const cell = node.cells[column.runIndex] ?? null;
  const measures: Measure[] = [...new Set<Measure>(['score', 'durationMs', column.measure])].filter(
    (measure) => measure !== 'status',
  );
  return (
    <Layout.Flex column gap='xs' classNames='p-1 tabular-nums'>
      <span className='font-medium'>{node.name}</span>
      <span>
        {runDateTime(summary)} · <span className='font-mono'>{shortCommit(summary)}</span>
      </span>
      <RunCommit source={summary.source} />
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
                <span>{formatValue(valueOf(cell, measure), info)}</span>
                <span>
                  {t('results-grid.usually.label', {
                    value: formatValue(medianOf(node.cells.map((cell) => valueOf(cell, measure))), info),
                  })}
                </span>
              </React.Fragment>
            );
          })}
        </Layout.Grid>
      ) : (
        <span>{t('results-grid.not-run.label')}</span>
      )}
    </Layout.Flex>
  );
};

export type CellTooltipProps = {
  viewportRef: RefObject<HTMLElement | null>;
  matrix: Matrix;
  rows: readonly FlatNode[];
  columns: readonly GridColumn[];
};

/** One tooltip for the whole grid: a tooltip per cell would be a thousand state machines on screen. */
export const CellTooltip = ({ viewportRef, matrix, rows, columns }: CellTooltipProps) => {
  const [target, setTarget] = useState<Target>();

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) {
      return;
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    let over: Element | undefined;
    const close = () => {
      clearTimeout(timer);
      over = undefined;
      setTarget(undefined);
    };
    const handleOver = (event: PointerEvent) => {
      const { row, column, element: cell } = cellAt(event.target);
      const name = event.target instanceof Element ? event.target.closest('[data-name]') : null;
      const element = cell ?? (name && name.scrollWidth > name.clientWidth ? name : undefined);
      if (element && element === over) {
        return;
      }
      close();
      if (row === undefined || !element) {
        return;
      }
      over = element;
      timer = setTimeout(() => setTarget({ row, column, rect: element.getBoundingClientRect() }), OPEN_DELAY);
    };
    viewport.addEventListener('pointerover', handleOver);
    viewport.addEventListener('pointerleave', close);
    viewport.addEventListener('pointerdown', close);
    viewport.addEventListener('scroll', close, { passive: true });
    return () => {
      clearTimeout(timer);
      viewport.removeEventListener('pointerover', handleOver);
      viewport.removeEventListener('pointerleave', close);
      viewport.removeEventListener('pointerdown', close);
      viewport.removeEventListener('scroll', close);
    };
  }, [viewportRef]);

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
        {column ? <CellDetails matrix={matrix} node={node} column={column} /> : node.name}
      </Tooltip.Content>
    </Tooltip.Root>
  );
};

CellTooltip.displayName = 'CellTooltip';
