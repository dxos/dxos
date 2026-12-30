//
// Copyright 2026 DXOS.org
//

import React, { type ReactNode, useMemo, useRef } from 'react';

import { type CurrentCounts } from '@dxos/qa';
import { Board, type Layout as BoardLayout, CELL_GAP, fitBoard, useWidthRem } from '@dxos/react-ui-board';
import * as Button from '@dxos/react-ui/Button';
import * as Card from '@dxos/react-ui/Card';
import * as Layout from '@dxos/react-ui/Layout';
import * as Panel from '@dxos/react-ui/Panel';
import { useTranslation } from '@dxos/react-ui/Theme';
import * as Toolbar from '@dxos/react-ui/Toolbar';
import { mx } from '@dxos/ui-theme';

import { type DashboardProps, type Design, type Flow, type Selection } from '#model';

import { QaNamespace } from '../../namespace.ts';
import { type Tile, TILES, overviewLayout } from './layout.ts';
import { type LineContext, LineList } from './LineList.tsx';
import { Calm, CurrentTests, Flows, Packages, RecentRuns, SelectedRun, Trends } from './tiles.tsx';
import { SECTIONS, overviewOf } from './triage.ts';

const MIN_TILE = { minW: 3, minH: 2 };

export type OverviewProps = Pick<DashboardProps, 'matrix' | 'selection' | 'onSelectionChange'> & {
  flows: readonly Flow[];
  /** Where the tiles are; they are dragged and resized only when `onLayoutChange` is given. */
  layout?: BoardLayout;
  onLayoutChange?: (layout: BoardLayout) => void;
  /** A run chosen on its own; a selection names a test, so it cannot hold one. */
  runId?: string;
  onRunChange: (runId: string | undefined) => void;
  /** Leads to another dashboard, at a node of its tree. */
  onOpen: (design: Design, nodeId?: string) => void;
  /** How every test last went; `problem` says why that is not known. */
  current: { counts?: CurrentCounts; problem?: string };
  /** At the end of the toolbar. */
  actions?: ReactNode;
};

type TileContent = {
  title: string;
  count?: number;
  actions?: ReactNode;
  /** Its rows bring their own inset, so the body has less. */
  isList?: boolean;
  body: ReactNode;
};

/** How testing goes: how every test last went, what needs attention, and how packages and flows do, on a board of tiles. */
export const Overview = ({
  matrix: results,
  flows,
  layout,
  onLayoutChange,
  runId: ownRunId,
  onRunChange,
  selection,
  onSelectionChange,
  onOpen,
  current,
  actions,
}: OverviewProps) => {
  const { t } = useTranslation(QaNamespace.key);
  const overview = useMemo(() => overviewOf(results, flows), [results, flows]);
  const { matrix, attention, totals, changes, trends, packages } = overview;
  const { runs } = matrix;

  const runId = selection?.runId ?? ownRunId;
  const found = runs.findIndex(({ run }) => run.id === runId);
  const selectedRun = found >= 0 ? found : undefined;

  const handleSelect = (next: Selection | undefined) => {
    onRunChange(next?.runId ?? ownRunId);
    onSelectionChange(next);
  };
  const handleSelectRun = (index: number | undefined) => {
    const nextId = index === undefined ? undefined : runs[index].run.id;
    onRunChange(nextId);
    if (selection) {
      const { runId: _, ...test } = selection;
      onSelectionChange({ ...test, ...(nextId ? { runId: nextId } : {}) });
    }
  };
  const context: LineContext = { matrix, selectedRun, selection, onSelect: handleSelect };

  const boardRef = useRef<HTMLDivElement>(null);
  const width = useWidthRem(boardRef);
  const placed = useMemo(() => layout ?? overviewLayout(), [layout]);
  const fit = useMemo(() => fitBoard(placed, width, TILES), [placed, width]);
  // A stacked board is derived from the saved one, so dragging there would overwrite the wide layout.
  const editable = onLayoutChange !== undefined && !fit.stacked;

  const noRuns = <Calm>{t('overview.no-runs.message')}</Calm>;
  const sectionTile = (section: (typeof SECTIONS)[number]): TileContent => {
    const lines = attention[section];
    const title = t(`overview.tile-${section}.label`);
    return {
      title,
      count: lines.length,
      isList: lines.length > 0,
      body:
        lines.length === 0 ? (
          <Calm>{t(`overview.no-${section}.message`)}</Calm>
        ) : (
          <LineList label={title} lines={lines} context={context} />
        ),
    };
  };
  const tiles: Record<Tile, TileContent> = {
    latest: {
      title: t(selectedRun === undefined ? 'overview.tile-current.label' : 'overview.tile-selected.label'),
      actions: selectedRun !== undefined && (
        <Button.Root
          variant='ghost'
          size='sm'
          icon='ph--skip-forward--regular'
          iconOnly
          label={t('overview.to-current.label')}
          onClick={() => handleSelectRun(undefined)}
        />
      ),
      body:
        selectedRun === undefined ? (
          <CurrentTests {...current} />
        ) : (
          <SelectedRun matrix={matrix} shown={selectedRun} totals={totals[selectedRun]} change={changes[selectedRun]} />
        ),
    },
    recent: {
      title: t('overview.tile-recent.label'),
      count: runs.length,
      body:
        runs.length === 0 ? (
          noRuns
        ) : (
          <RecentRuns matrix={matrix} totals={totals} selected={selectedRun} onSelect={handleSelectRun} />
        ),
    },
    broken: sectionTile('broken'),
    flaky: sectionTile('flaky'),
    worse: sectionTile('worse'),
    better: sectionTile('better'),
    trends: {
      title: t('overview.tile-trends.label'),
      body:
        trends.length === 0 ? (
          <Calm>{t('overview.no-trends.message')}</Calm>
        ) : (
          <Trends lines={trends} context={context} />
        ),
    },
    packages: {
      title: t('overview.tile-packages.label'),
      count: packages.length,
      isList: packages.length > 0,
      body: packages.length === 0 ? noRuns : <Packages packages={packages} onOpen={(id) => onOpen('tests', id)} />,
    },
    flows: {
      title: t('overview.tile-flows.label'),
      count: flows.length,
      body:
        flows.length === 0 ? (
          <Calm>{t('overview.no-flows.message')}</Calm>
        ) : (
          <Flows {...overview.flows} onOpen={(id) => onOpen('flows', id)} />
        ),
    },
  };

  return (
    <Panel.Root classNames='bg-base-surface' data-testid='qa.overview'>
      <Panel.Header>
        <Toolbar.Root>
          <span className='grow' />
          {actions}
          {editable && (
            <Button.Root
              variant='ghost'
              icon='ph--layout--regular'
              iconOnly
              label={t('overview.reset-layout.label')}
              onClick={() => onLayoutChange(overviewLayout())}
              data-testid='qa.overview.reset-layout'
            />
          )}
        </Toolbar.Root>
      </Panel.Header>
      <Panel.Body classNames='flex flex-col'>
        <Board.Root
          layout={fit.layout}
          mode='float'
          bounds={fit.bounds}
          cellSize={fit.cellSize}
          gap={CELL_GAP}
          initialScroll='start'
          readonly={!editable}
          onChange={editable ? onLayoutChange : undefined}
        >
          <Board.Container ref={boardRef} classNames='dx-grow'>
            <Board.Viewport>
              <Board.Backdrop />
              <Board.Content>
                {TILES.map((id) => {
                  const position = fit.layout.items[id];
                  const { title, count, actions, isList, body } = tiles[id];
                  return position ? (
                    <Board.Cell
                      key={id}
                      item={{ id }}
                      layout={position}
                      draggable={editable}
                      constraints={fit.stacked ? { ...MIN_TILE, minW: 1 } : MIN_TILE}
                      title={
                        <>
                          <Card.Title truncate>
                            {title}
                            {count !== undefined && count > 0 && (
                              <span className='ps-2 text-sm font-normal tabular-nums text-fg-muted'>{count}</span>
                            )}
                          </Card.Title>
                          {actions}
                        </>
                      }
                    >
                      <Layout.Flex
                        column
                        gap='sm'
                        classNames={mx('@container h-full min-h-0 min-w-0 pe-4 pt-1 pb-3', isList ? 'ps-4' : 'ps-10')}
                        data-testid={`qa.overview.${id}`}
                      >
                        {body}
                      </Layout.Flex>
                    </Board.Cell>
                  ) : null;
                })}
              </Board.Content>
            </Board.Viewport>
          </Board.Container>
        </Board.Root>
      </Panel.Body>
    </Panel.Root>
  );
};

Overview.displayName = 'Overview';
