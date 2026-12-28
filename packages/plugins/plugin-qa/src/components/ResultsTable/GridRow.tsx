//
// Copyright 2026 DXOS.org
//

import React, { memo, useMemo } from 'react';

import { type Matrix } from '@dxos/qa';
import * as Button from '@dxos/react-ui/Button';
import * as Icon from '@dxos/react-ui/Icon';
import * as Layout from '@dxos/react-ui/Layout';
import { useTranslation } from '@dxos/react-ui/Theme';
import { mx } from '@dxos/ui-theme';

import {
  type FlowState,
  type Measure,
  type ResultNode,
  type Trend,
  formatChange,
  formatValue,
  infoOf,
  medianOf,
  trendOf,
  valueOf,
} from '#model';

import { QaNamespace } from '../../namespace.ts';
import { FlowStateLabel, NodeIcon, NodeName, isUntested } from '../NodeLabel/index.ts';
import { Sparkline } from '../Sparkline/index.ts';
import { CURRENT_WIDTH, type GridColumn, ROW_HEIGHT, cellIndexOf } from './columns.ts';
import { CellContent, TroubleBadge } from './GridCell.tsx';
import { domainOf } from './heat.ts';

const INDENT = 14;

const SPARKLINE_WIDTH = 48;

/** Whether the row can be shown alone: it has something under it, or is a flow, which says why it has not. */
export const canFocus = ({ children, flow }: ResultNode): boolean => children.length > 0 || flow !== undefined;

const TREND_ICON: Record<Trend['direction'], string> = {
  better: 'text-green-text',
  worse: 'text-red-text',
  flat: 'text-fg-subtle',
};

const TrendChange = ({ trend, info }: { trend: Trend; info: ReturnType<typeof infoOf> }) =>
  trend.direction === 'flat' || trend.change === undefined ? null : (
    <span className='flex items-center gap-0.5 tabular-nums text-fg'>
      <Icon.Icon
        icon={trend.change > 0 ? 'ph--arrow-up-right--bold' : 'ph--arrow-down-right--bold'}
        size='xs'
        classNames={TREND_ICON[trend.direction]}
      />
      {formatChange(trend.change, info)}
    </span>
  );

export type GridRowProps = {
  id: string;
  index: number;
  node: ResultNode;
  /** The row's result in every run, which the score and its trend are of, whatever the columns are. */
  runCells: ResultNode['cells'];
  /** On a flow's row. */
  flowState?: FlowState;
  depth: number;
  open: boolean;
  /** The row the arrow keys are on. */
  active: boolean;
  selected: boolean;
  selectedRunIndex?: number;
  runIndex: number;
  treeWidth: number;
  columns: readonly GridColumn[];
  /** What the column beside the name shows. */
  current: Measure;
  metrics: Matrix['metrics'];
};

export const GridRow = memo(
  ({
    id,
    index,
    node,
    runCells,
    flowState,
    depth,
    open,
    active,
    selected,
    selectedRunIndex,
    runIndex,
    treeWidth,
    columns,
    current: measure,
    metrics,
  }: GridRowProps) => {
    const { t } = useTranslation(QaNamespace.key);
    const { values, info, trend, domain } = useMemo(() => {
      const info = infoOf(measure, metrics);
      const values = runCells.map((cell) => valueOf(cell, measure));
      return { values, info, trend: trendOf(values, info), domain: domainOf(values, info) };
    }, [runCells, measure, metrics]);
    const typical = useMemo(
      () =>
        new Map(
          [...new Set(columns.map(({ measure }) => measure))].map((measure) => [
            measure,
            medianOf(node.cells.map((cell) => valueOf(cell, measure))),
          ]),
        ),
      [node, columns],
    );
    const hasChildren = node.children.length > 0;
    const latest = values.findLast((value) => value !== undefined);

    return (
      <Layout.Flex asChild>
        <div
          role='row'
          id={id}
          data-index={index}
          data-testid='qa.grid.row'
          aria-level={depth + 1}
          aria-rowindex={index + 2}
          aria-selected={selected}
          aria-expanded={hasChildren ? open : undefined}
          className={mx(
            'group/row min-w-full cursor-pointer select-none',
            'bg-base-surface hover:bg-hover-surface-subtle aria-selected:bg-selected-surface',
          )}
          style={{ height: ROW_HEIGHT }}
        >
          <Layout.Flex
            align='center'
            gap='xs'
            role='rowheader'
            classNames={mx(
              'sticky start-0 z-10 shrink-0 bg-inherit pe-2 text-sm',
              node.type === 'group' && 'font-medium',
              (node.type === 'stage' || isUntested(flowState)) && 'text-fg-muted',
              active &&
                'group-focus-visible/grid:outline-2 group-focus-visible/grid:-outline-offset-2 outline-focus-ring',
            )}
            style={{ width: treeWidth, paddingInlineStart: 6 + depth * INDENT }}
          >
            <span
              data-toggle={hasChildren ? '' : undefined}
              className='flex h-full w-5 shrink-0 items-center justify-center text-fg-muted'
            >
              {hasChildren && (
                <Icon.Icon icon={open ? 'ph--caret-down--regular' : 'ph--caret-right--regular'} size='xs' />
              )}
            </span>
            <NodeIcon node={node} />
            <span data-name='' className='min-w-0 truncate' title={node.packageName ?? node.flow?.title}>
              <NodeName node={node} />
            </span>
            <span className='grow' />
            <span className='flex shrink-0 gap-1 text-xs font-normal'>
              <FlowStateLabel state={flowState} />
              <TroubleBadge node={node} runIndex={runIndex} />
            </span>
            {canFocus(node) && (
              <span
                data-focus=''
                className={mx('shrink-0 opacity-0 group-hover/row:opacity-100', active && 'opacity-100')}
              >
                {/* Out of the tab order, since the grid is one stop and has a key for it. */}
                <Button.Root
                  variant='ghost'
                  size='xs'
                  iconOnly
                  tabIndex={-1}
                  icon='ph--crosshair-simple--regular'
                  label={t('table.focus.label', { name: node.name })}
                />
              </span>
            )}
          </Layout.Flex>
          <Layout.Flex
            align='center'
            gap='xs'
            role='gridcell'
            classNames='sticky z-10 shrink-0 border-e border-separator bg-inherit text-xs'
            style={{ width: CURRENT_WIDTH, insetInlineStart: treeWidth }}
          >
            {latest !== undefined && (
              <span className='w-11 shrink-0 text-end tabular-nums' data-testid='qa.grid.current'>
                {formatValue(latest, info)}
              </span>
            )}
            {/* One run is a value and not a trend. */}
            {values.filter((value) => value !== undefined).length > 1 && (
              <Sparkline
                values={values}
                info={info}
                direction={trend.direction}
                domain={domain}
                width={SPARKLINE_WIDTH}
                label={t(`table.trend.${trend.direction}.label`)}
              />
            )}
            <TrendChange trend={trend} info={info} />
          </Layout.Flex>
          {columns.map((column, columnIndex) => {
            const cell = node.cells[cellIndexOf(node, column)] ?? null;
            const inSelectedRun = column.runIndex !== undefined && column.runIndex === selectedRunIndex;
            return (
              <div
                key={column.id}
                role='gridcell'
                data-column={columnIndex}
                className={mx('shrink-0 p-px text-xs', inSelectedRun && 'bg-selected-surface')}
                style={{ width: column.width }}
              >
                <div className={mx('h-full rounded-xs', selected && inSelectedRun && 'outline-2 outline-focus')}>
                  <CellContent
                    cell={cell}
                    measure={column.measure}
                    typical={typical.get(column.measure)}
                    metrics={metrics}
                    showSkipped={column.runIndex !== undefined}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </Layout.Flex>
    );
  },
);

GridRow.displayName = 'GridRow';
