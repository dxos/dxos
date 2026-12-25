//
// Copyright 2026 DXOS.org
//

import React, {
  type KeyboardEvent,
  type MouseEvent,
  useCallback,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import * as Panel from '@dxos/react-ui/Panel';
import * as ScrollArea from '@dxos/react-ui/ScrollArea';
import * as Status from '@dxos/react-ui/Status';
import { useTranslation } from '@dxos/react-ui/Theme';

import {
  type DashboardProps,
  type FlowState,
  type ResultNode,
  type Selection,
  findSelection,
  flattenTree,
} from '#model';

import { QaNamespace } from '../../namespace.ts';
import { CellTooltip } from './CellTooltip.tsx';
import { HEADER_HEIGHT, ROW_HEIGHT, TREND_WIDTH, currentRunIndex, makeColumns, trendMeasure } from './columns.ts';
import { ancestorsOf, countTests, defaultExpanded, expandableIds } from './expansion.ts';
import { GridFooter } from './GridFooter.tsx';
import { GridHeader } from './GridHeader.tsx';
import { GridRow } from './GridRow.tsx';
import { cellAt } from './useHoveredCell.ts';
import { useRowWindow } from './useRowWindow.ts';

/** The tree's share of the frame, so a narrow pane still has room for runs. */
const treeWidthOf = (width: number): number => Math.round(Math.min(320, Math.max(168, width * 0.3)));

/** A group has no test, so it cannot be selected. */
const selectionOf = ({ row }: ResultNode): Selection | undefined =>
  row && { testId: row.testId, ...(row.stage === undefined ? {} : { stage: row.stage }) };

export type ResultsTableProps = Pick<DashboardProps, 'matrix' | 'view' | 'selection' | 'onSelectionChange'> & {
  /** The rows: what is under the node chosen beside the table, or everything. */
  tree: readonly ResultNode[];
  /** The run to mark, whether or not a test is selected in it. */
  runId?: string;
  flowStates?: ReadonlyMap<string, FlowState>;
};

/** Tests against runs, against the metrics of one run, or against the score alone. */
export const ResultsTable = ({
  matrix,
  view,
  tree,
  runId,
  flowStates,
  selection,
  onSelectionChange,
}: ResultsTableProps) => {
  const { t } = useTranslation(QaNamespace.key);
  const gridId = useId();
  const viewportRef = useRef<HTMLDivElement>(null);
  const [overrides, setOverrides] = useState<ReadonlyMap<string, boolean>>(() => new Map());
  const [activeId, setActiveId] = useState<string>();

  const { runs, metrics } = matrix;
  const runIndex = useMemo(() => currentRunIndex(matrix, runId), [matrix, runId]);
  const selectedRunIndex = runId === undefined ? undefined : runIndex;
  const selectedId = selection && findSelection(tree, selection)?.id;

  const tests = useMemo(() => countTests(tree), [tree]);
  const defaults = useMemo(() => defaultExpanded(tree, currentRunIndex(matrix)), [tree, matrix]);
  const expanded = useMemo(() => {
    const open = new Set(defaults);
    if (selectedId !== undefined) {
      ancestorsOf(tree, selectedId)?.forEach((id) => open.add(id));
    }
    overrides.forEach((value, id) => (value ? open.add(id) : open.delete(id)));
    return open;
  }, [defaults, overrides, tree, selectedId]);
  const rows = useMemo(() => flattenTree(tree, expanded), [tree, expanded]);
  const { first, last, width } = useRowWindow({ viewportRef, count: rows.length, rowHeight: ROW_HEIGHT });
  const treeWidth = treeWidthOf(width);
  // Runs read neither the current run nor the room, and new columns would render every row again.
  const isRuns = view.axis === 'runs';
  const columnRun = isRuns ? 0 : runIndex;
  const available = view.axis === 'score' ? width - treeWidth - TREND_WIDTH : 0;
  const columns = useMemo(
    () => makeColumns(runs, tree, view.axis, view.measure, columnRun, available),
    [runs, tree, view.axis, view.measure, columnRun, available],
  );

  // The newest run is at the end, so that is where a grid of runs starts.
  const columnsWidth = columns.reduce((total, column) => total + column.width, 0);
  useLayoutEffect(() => {
    if (viewportRef.current) {
      viewportRef.current.scrollLeft = isRuns ? viewportRef.current.scrollWidth : 0;
    }
  }, [isRuns, columnsWidth, treeWidth]);

  const revealRow = useCallback((index: number) => {
    const viewport = viewportRef.current;
    if (!viewport || index < 0) {
      return;
    }
    const top = index * ROW_HEIGHT;
    const visible = viewport.clientHeight - HEADER_HEIGHT;
    if (top < viewport.scrollTop) {
      viewport.scrollTop = top;
    } else if (top + ROW_HEIGHT > viewport.scrollTop + visible) {
      viewport.scrollTop = top + ROW_HEIGHT - visible;
    }
  }, []);

  useLayoutEffect(() => {
    if (selectedId !== undefined) {
      setActiveId(selectedId);
      revealRow(rows.findIndex(({ node }) => node.id === selectedId));
    }
    // Only a new selection moves the scroll; opening a group elsewhere must not.
  }, [selectedId, revealRow]);

  const toggle = useCallback((id: string, open: boolean) => {
    setOverrides((current) => new Map(current).set(id, open));
  }, []);
  const setAll = useCallback(
    (open: boolean) => setOverrides(new Map(expandableIds(tree).map((id) => [id, open]))),
    [tree],
  );

  const activate = (node: ResultNode, column?: number) => {
    const selected = selectionOf(node);
    if (!selected) {
      toggle(node.id, !expanded.has(node.id));
      return;
    }
    const clicked = column === undefined ? undefined : columns.at(column);
    const nextRunId = clicked?.type === 'run' ? runs[clicked.runIndex].run.id : runId;
    onSelectionChange({ ...selected, ...(nextRunId === undefined ? {} : { runId: nextRunId }) });
  };

  const handleClick = (event: MouseEvent) => {
    const { row, column } = cellAt(event.target);
    const node = row === undefined ? undefined : rows.at(row)?.node;
    if (!node) {
      return;
    }
    setActiveId(node.id);
    if (event.target instanceof Element && event.target.closest('[data-toggle]')) {
      toggle(node.id, !expanded.has(node.id));
    } else {
      activate(node, column);
    }
  };

  const handleKeyDown = (event: KeyboardEvent) => {
    // The header's buttons keep their own keys.
    if (event.target !== event.currentTarget) {
      return;
    }
    const index = rows.findIndex(({ node }) => node.id === activeId);
    const active = rows.at(index);
    const moveTo = (next: number) => {
      const clamped = Math.min(rows.length - 1, Math.max(0, next));
      setActiveId(rows.at(clamped)?.node.id);
      revealRow(clamped);
    };
    switch (event.key) {
      case 'ArrowDown':
        moveTo(index + 1);
        break;
      case 'ArrowUp':
        moveTo(index - 1);
        break;
      case 'Home':
        moveTo(0);
        break;
      case 'End':
        moveTo(rows.length - 1);
        break;
      case 'ArrowRight':
        if (index >= 0 && active && active.node.children.length > 0) {
          if (expanded.has(active.node.id)) {
            moveTo(index + 1);
          } else {
            toggle(active.node.id, true);
          }
        }
        break;
      case 'ArrowLeft':
        if (index >= 0 && active) {
          if (expanded.has(active.node.id) && active.node.children.length > 0) {
            toggle(active.node.id, false);
          } else {
            const parent = rows.findLastIndex(({ depth }, row) => row < index && depth < active.depth);
            moveTo(parent < 0 ? index : parent);
          }
        }
        break;
      case 'Enter':
      case ' ':
        if (index >= 0 && active) {
          activate(active.node);
        }
        break;
      case 'Escape':
        onSelectionChange(undefined);
        break;
      default:
        return;
    }
    event.preventDefault();
  };

  const rowId = (index: number) => `${gridId}-row-${index}`;
  const activeIndex = activeId === undefined ? -1 : rows.findIndex(({ node }) => node.id === activeId);
  const trend = trendMeasure(view);

  return (
    <Panel.Root>
      <Panel.Body asChild>
        <ScrollArea.Root orientation='all' trackStart={treeWidth + TREND_WIDTH}>
          <ScrollArea.Viewport asChild ref={viewportRef}>
            <div
              role='treegrid'
              aria-label={t('table.label')}
              aria-rowcount={rows.length + 1}
              aria-activedescendant={activeIndex >= first && activeIndex <= last ? rowId(activeIndex) : undefined}
              tabIndex={0}
              className='group/grid outline-hidden'
              onClick={handleClick}
              onKeyDown={handleKeyDown}
            >
              <div role='presentation' className='min-w-full' style={{ width: treeWidth + TREND_WIDTH + columnsWidth }}>
                <GridHeader
                  axis={view.axis}
                  runs={runs}
                  columns={columns}
                  runIndex={runIndex}
                  selectedRunIndex={selectedRunIndex}
                  treeWidth={treeWidth}
                  trend={trend}
                  onExpandAll={() => setAll(true)}
                  onCollapseAll={() => setAll(false)}
                />
                <div role='rowgroup' style={{ height: rows.length * ROW_HEIGHT, paddingTop: first * ROW_HEIGHT }}>
                  {rows.slice(first, last + 1).map(({ node, depth }, offset) => (
                    <GridRow
                      key={node.id}
                      id={rowId(first + offset)}
                      index={first + offset}
                      node={node}
                      flowState={node.flow && flowStates?.get(node.flow.id)}
                      depth={depth}
                      open={expanded.has(node.id)}
                      active={first + offset === activeIndex}
                      selected={node.id === selectedId}
                      selectedRunIndex={selectedRunIndex}
                      runIndex={runIndex}
                      treeWidth={treeWidth}
                      columns={columns}
                      trend={trend}
                      metrics={metrics}
                    />
                  ))}
                </div>
                {rows.length === 0 && (
                  <Status.Empty icon='ph--funnel--regular' classNames='sticky start-0' style={{ width }}>
                    {t('table.empty.message')}
                  </Status.Empty>
                )}
              </div>
            </div>
          </ScrollArea.Viewport>
        </ScrollArea.Root>
      </Panel.Body>
      <Panel.Footer>
        <GridFooter matrix={matrix} tests={tests} statuses={isRuns && view.measure === 'status'} />
      </Panel.Footer>
      <CellTooltip viewportRef={viewportRef} matrix={matrix} rows={rows} columns={columns} />
    </Panel.Root>
  );
};

ResultsTable.displayName = 'ResultsTable';
