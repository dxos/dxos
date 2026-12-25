//
// Copyright 2026 DXOS.org
//

import React, { memo, useMemo } from 'react';

import { type Matrix } from '@dxos/qa';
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
  infoOf,
  medianOf,
  trendOf,
  valueOf,
} from '#model';

import { QaNamespace } from '../../namespace.ts';
import { FlowStateLabel, NodeIcon, NodeName, isUntested } from '../NodeLabel/index.ts';
import { Sparkline } from '../Sparkline/index.ts';
import { type GridColumn, ROW_HEIGHT, TREND_WIDTH } from './columns.ts';
import { CellContent, ScoreBar, TroubleBadge } from './GridCell.tsx';
import { domainOf } from './heat.ts';

const INDENT = 14;

const SPARKLINE_WIDTH = 54;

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
  trend: Measure;
  metrics: Matrix['metrics'];
};

export const GridRow = memo(
  ({
    id,
    index,
    node,
    flowState,
    depth,
    open,
    active,
    selected,
    selectedRunIndex,
    runIndex,
    treeWidth,
    columns,
    trend: trendMeasure,
    metrics,
  }: GridRowProps) => {
    const { t } = useTranslation(QaNamespace.key);
    const { values, info, trend, domain } = useMemo(() => {
      const info = infoOf(trendMeasure, metrics);
      const values = node.cells.map((cell) => valueOf(cell, trendMeasure));
      return { values, info, trend: trendOf(values, info), domain: domainOf(values, info) };
    }, [node, trendMeasure, metrics]);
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
    const hasChange = columns.some(({ type }) => type === 'change');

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
          </Layout.Flex>
          <Layout.Flex
            align='center'
            gap='xs'
            role='gridcell'
            classNames='sticky z-10 shrink-0 border-e border-separator bg-inherit text-xs'
            style={{ width: TREND_WIDTH, insetInlineStart: treeWidth }}
          >
            {values.some((value) => value !== undefined) && (
              <Sparkline
                values={values}
                info={info}
                direction={trend.direction}
                domain={domain}
                width={SPARKLINE_WIDTH}
                label={t(`table.trend.${trend.direction}.label`)}
              />
            )}
            {!hasChange && <TrendChange trend={trend} info={info} />}
          </Layout.Flex>
          {columns.map((column, columnIndex) => {
            const cell = node.cells[column.runIndex] ?? null;
            const inSelectedRun = column.type === 'run' && column.runIndex === selectedRunIndex;
            return (
              <div
                key={column.id}
                role='gridcell'
                data-column={columnIndex}
                className={mx('shrink-0 p-px text-xs', inSelectedRun && 'bg-selected-surface')}
                style={{ width: column.width }}
              >
                <div className={mx('h-full rounded-xs', selected && inSelectedRun && 'outline-2 outline-focus')}>
                  {column.type === 'bar' ? (
                    <ScoreBar cell={cell} typical={typical.get(column.measure)} />
                  ) : column.type === 'change' ? (
                    <span className='flex h-full items-center ps-4'>
                      <TrendChange trend={trend} info={info} />
                    </span>
                  ) : (
                    <CellContent
                      cell={cell}
                      measure={column.measure}
                      typical={typical.get(column.measure)}
                      metrics={metrics}
                      showSkipped={column.type === 'run'}
                    />
                  )}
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
