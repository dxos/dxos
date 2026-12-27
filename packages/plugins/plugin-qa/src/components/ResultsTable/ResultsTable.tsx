//
// Copyright 2026 DXOS.org
//

import { useAtom } from '@effect/atom-react/Hooks';
import type * as Atom from 'effect/reactivity/Atom';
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
  type Day,
  FIXED_MEASURES,
  type FlowState,
  type ResultNode,
  type Selection,
  findSelection,
  flattenTree,
  runOfDay,
} from '#model';

import { QaNamespace } from '../../namespace.ts';
import { CellTooltip } from './CellTooltip.tsx';
import {
  CURRENT_WIDTH,
  HEADER_HEIGHT,
  ROW_HEIGHT,
  cellIndexOf,
  currentMeasure,
  currentRunIndex,
  makeColumns,
} from './columns.ts';
import { ancestorsOf, countTests, defaultExpanded, expandableIds } from './expansion.ts';
import { GridFooter } from './GridFooter.tsx';
import { GridHeader } from './GridHeader.tsx';
import { GridRow, canFocus } from './GridRow.tsx';
import { TimelineMenu } from './TimelineMenu.tsx';
import { cellAt } from './useHoveredCell.ts';
import { useRowWindow } from './useRowWindow.ts';

/** The tree's share of the frame, so a narrow pane still has room for runs. */
const treeWidthOf = (width: number): number => Math.round(Math.min(560, Math.max(168, width * 0.36)));

/** A group has no test, so it cannot be selected. */
const selectionOf = ({ row }: ResultNode): Selection | undefined =>
  row && { testId: row.testId, ...(row.stage === undefined ? {} : { stage: row.stage }) };

const cellsById = (tree: readonly ResultNode[]): ReadonlyMap<string, ResultNode['cells']> => {
  const cells = new Map<string, ResultNode['cells']>();
  const visit = (node: ResultNode) => {
    cells.set(node.id, node.cells);
    node.children.forEach(visit);
  };
  tree.forEach(visit);
  return cells;
};

export type ResultsTableProps = Pick<
  DashboardProps,
  'matrix' | 'view' | 'onViewChange' | 'selection' | 'onSelectionChange'
> & {
  /** Given when a column of the matrix is a day, in the order of its runs. */
  days?: readonly Day[];
  /** The rows with a cell for every run, when a column is a day. */
  runTree?: readonly ResultNode[];
  /** The rows: what is under the node in focus, or everything. */
  tree: readonly ResultNode[];
  /** Holds the rows that the reader opened (true) or closed (false); the others are as they are by default. */
  toggled: Atom.Writable<ReadonlyMap<string, boolean>>;
  /** The node in focus, whose own row is not among them. */
  focusId?: string;
  onFocus: (id: string) => void;
  /** The run to mark, whether or not a test is selected in it. */
  runId?: string;
  flowStates?: ReadonlyMap<string, FlowState>;
};

/** Tests against runs, or against their latest metrics. */
export const ResultsTable = ({
  matrix,
  days,
  view,
  onViewChange,
  tree,
  runTree,
  toggled,
  focusId,
  onFocus,
  runId,
  flowStates,
  selection,
  onSelectionChange,
}: ResultsTableProps) => {
  const { t } = useTranslation(QaNamespace.key);
  const gridId = useId();
  const viewportRef = useRef<HTMLDivElement>(null);
  const [overrides, setOverrides] = useAtom(toggled);
  const [activeId, setActiveId] = useState<string>();

  const { runs, metrics } = matrix;
  // The run of a day's column is its newest, and any of the day's can be the one to mark.
  const columnRunId = useMemo(() => {
    const index = days?.findIndex((day) => day.runs.some(({ run }) => run.id === runId)) ?? -1;
    return index < 0 ? runId : runs[index].run.id;
  }, [days, runs, runId]);
  const runIndex = useMemo(() => currentRunIndex(matrix, columnRunId), [matrix, columnRunId]);
  // A run of a branch that is not shown has no column to mark.
  const selectedRunIndex = runs.some(({ run }) => run.id === columnRunId) ? runIndex : undefined;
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
  const runCells = useMemo(() => runTree && cellsById(runTree), [runTree]);
  const isRuns = view.axis === 'runs';
  const { axis, measure } = view;
  const columns = useMemo(() => makeColumns(runs, tree, { axis, measure }), [runs, tree, axis, measure]);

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

  const previousFocus = useRef(focusId);
  useLayoutEffect(() => {
    const left = previousFocus.current;
    if (left === focusId) {
      return;
    }
    previousFocus.current = focusId;
    if (viewportRef.current) {
      viewportRef.current.scrollTop = 0;
    }
    // Going back up, the reader looks for where they were.
    const index = rows.findIndex(({ node }) => node.id === left);
    setActiveId(index < 0 ? undefined : left);
    revealRow(index);
    // Only a new focus moves the scroll; opening a group must not.
  }, [focusId, revealRow]);

  const toggle = useCallback(
    (id: string, open: boolean) => {
      setOverrides((current) => new Map(current).set(id, open));
    },
    [setOverrides],
  );
  const setAll = useCallback(
    (open: boolean) => setOverrides(new Map(expandableIds(tree).map((id) => [id, open]))),
    [tree, setOverrides],
  );

  const activate = (node: ResultNode, column?: number) => {
    const selected = selectionOf(node);
    if (node.flow && node.children.length === 0) {
      // There is nothing to open, and in focus it says why.
      onFocus(node.id);
      return;
    }
    if (!selected) {
      toggle(node.id, !expanded.has(node.id));
      return;
    }
    const clicked = column === undefined ? undefined : columns.at(column);
    const index = clicked ? cellIndexOf(node, clicked) : -1;
    const day = days?.[index];
    // On a day without the test, the day's newest run says so.
    const summary = (day && node.row && runOfDay(day, node.row)) ?? runs[index];
    const nextRunId = summary?.run.id ?? runId;
    onSelectionChange({ ...selected, ...(nextRunId === undefined ? {} : { runId: nextRunId }) });
  };

  const handleClick = (event: MouseEvent) => {
    const { row, column } = cellAt(event.target);
    const node = row === undefined ? undefined : rows.at(row)?.node;
    if (!node) {
      return;
    }
    setActiveId(node.id);
    if (event.target instanceof Element && event.target.closest('[data-focus]')) {
      onFocus(node.id);
    } else if (event.target instanceof Element && event.target.closest('[data-toggle]')) {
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
      case 'f':
        if (index >= 0 && active && !event.metaKey && !event.ctrlKey && canFocus(active.node)) {
          onFocus(active.node.id);
          break;
        }
        return;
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
  const current = currentMeasure(view);

  return (
    <Panel.Root>
      <Panel.Body>
        <TimelineMenu view={view} onViewChange={onViewChange}>
          <ScrollArea.Root orientation='all' trackStart={treeWidth + CURRENT_WIDTH}>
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
                <div
                  role='presentation'
                  className='min-w-full'
                  style={{ width: treeWidth + CURRENT_WIDTH + columnsWidth }}
                >
                  <GridHeader
                    runs={runs}
                    days={days}
                    columns={columns}
                    selectedRunIndex={selectedRunIndex}
                    treeWidth={treeWidth}
                    current={current}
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
                        runCells={runCells?.get(node.id) ?? node.cells}
                        flowState={node.flow && flowStates?.get(node.flow.id)}
                        depth={depth}
                        open={expanded.has(node.id)}
                        active={first + offset === activeIndex}
                        selected={node.id === selectedId}
                        selectedRunIndex={selectedRunIndex}
                        runIndex={runIndex}
                        treeWidth={treeWidth}
                        columns={columns}
                        current={current}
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
        </TimelineMenu>
      </Panel.Body>
      <Panel.Footer>
        <GridFooter
          matrix={matrix}
          days={days}
          view={view}
          tests={tests}
          statuses={isRuns && view.measure === 'status'}
          noMetrics={!isRuns && columns.every(({ measure }) => FIXED_MEASURES.some((fixed) => fixed === measure))}
        />
      </Panel.Footer>
      <CellTooltip viewportRef={viewportRef} matrix={matrix} days={days} rows={rows} columns={columns} />
    </Panel.Root>
  );
};

ResultsTable.displayName = 'ResultsTable';
