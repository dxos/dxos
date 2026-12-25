//
// Copyright 2026 DXOS.org
//

import React, { useMemo, useState } from 'react';

import * as Accordion from '@dxos/react-ui/Accordion';
import * as Layout from '@dxos/react-ui/Layout';
import * as Panel from '@dxos/react-ui/Panel';
import * as ScrollArea from '@dxos/react-ui/ScrollArea';
import * as Status from '@dxos/react-ui/Status';
import { useTranslation } from '@dxos/react-ui/Theme';
import { mx } from '@dxos/ui-theme';

import { type Axis, type DashboardProps, type Selection, metricNames, viewTree } from '#model';

import { QaNamespace } from '../../namespace.ts';
import { DashboardControls } from '../DashboardControls/index.ts';
import { LineList, NARROW_STRIP, type WallContext } from './LineList.tsx';
import { shortCommit, stripStyle } from './RunColumns.tsx';
import { RunHeader } from './RunHeader.tsx';
import { StatusBlock } from './RunMark.tsx';
import { type HealthyGroup, SECTIONS, totalsOf, triage } from './triage.ts';

/** As many as fit where the strip was. */
const MAX_METRICS = 4;

/** The tracks after a line's leading icon, shared by the headings, the lines and the groups so they line up. */
const TRACKS: Record<Axis, string> = {
  runs: '[--wall-tracks:minmax(0,1fr)_7.5rem_3.5rem_4rem] @3xl:[--wall-tracks:minmax(0,1fr)_minmax(24rem,1fr)_4.5rem_10rem]',
  metrics:
    '[--wall-tracks:minmax(0,1fr)_9rem_3.5rem_4rem] @3xl:[--wall-tracks:minmax(0,1fr)_minmax(24rem,1fr)_4.5rem_10rem]',
  score: '[--wall-tracks:minmax(0,1fr)_3.5rem_4rem] @3xl:[--wall-tracks:minmax(0,1fr)_4.5rem_10rem]',
};

const COLUMNS =
  '[--wall-columns:var(--dx-block-size)_var(--wall-tracks)_var(--dx-block-size)] [--wall-metrics:repeat(2,minmax(0,1fr))] @3xl:[--wall-metrics:repeat(4,minmax(0,1fr))]';

type HeadingProps = { label: string; count: number; description: string; testsLabel: string };

const Heading = ({ label, count, description, testsLabel }: HeadingProps) => (
  <Layout.Flex asChild align='baseline' gap='sm' classNames='px-2 pt-4 pb-1'>
    <h2>
      <span className='text-base font-semibold'>{label}</span>
      <span aria-label={testsLabel} className='text-sm tabular-nums text-fg-muted'>
        {count}
      </span>
      <span className='truncate text-xs text-fg-muted'>{description}</span>
    </h2>
  </Layout.Flex>
);

const ColumnHeadings = ({ context: { matrix, axis, metrics, selectedRun } }: { context: WallContext }) => {
  const { t } = useTranslation(QaNamespace.key);
  return (
    <div
      aria-hidden
      className='sticky top-0 z-10 grid h-6 grid-cols-(--wall-columns) items-center border-b border-separator-subtle bg-base-surface text-xs text-fg-muted'
    >
      <span />
      <span>{t('wall-column-test.label')}</span>
      {axis === 'runs' && <span className='truncate'>{t('wall-column-runs.label')}</span>}
      {axis === 'metrics' && (
        <span className='grid grid-cols-(--wall-metrics) text-end'>
          {metrics.map((name) => (
            <span key={name} className='truncate ps-2 [&:nth-child(n+3)]:hidden @3xl:[&:nth-child(n+3)]:block'>
              {name}
            </span>
          ))}
        </span>
      )}
      <span className='truncate text-end'>
        {axis === 'metrics'
          ? t('measure.durationMs.label')
          : selectedRun === undefined
            ? t('wall-column-now.label')
            : shortCommit(matrix.runs[selectedRun].source.commit)}
      </span>
      <span className='text-end'>{t('wall-column-change.label')}</span>
    </div>
  );
};

type GroupProps = { group: HealthyGroup; axis: Axis; selectedId?: string; context: WallContext };

const Group = ({ group: { node, lines }, axis, selectedId, context }: GroupProps) => {
  const { t } = useTranslation(QaNamespace.key);
  return (
    <Accordion.Item value={node.id}>
      <Accordion.ItemTrigger icon='ph--package--regular'>
        <span className='grid grid-cols-(--wall-tracks) items-center'>
          <span className='truncate' title={node.packageName}>
            {node.name}
          </span>
          {axis === 'runs' && (
            <span aria-hidden className={mx('flex h-6', NARROW_STRIP)} style={stripStyle(node.cells.length)}>
              {node.cells.map((cell, index) => (
                <span key={context.matrix.runs[index].run.id} className='flex min-w-0 flex-1 px-px'>
                  <StatusBlock status={cell?.status} />
                </span>
              ))}
            </span>
          )}
          {axis === 'metrics' && <span />}
          <span />
          <span className='text-end text-fg-muted'>{t('wall-tests.label', { count: lines.length })}</span>
        </span>
      </Accordion.ItemTrigger>
      <Accordion.ItemContent>
        <Layout.Container gutter='none'>
          <LineList label={node.name} lines={lines} selectedId={selectedId} context={context} />
        </Layout.Container>
      </Accordion.ItemContent>
    </Accordion.Item>
  );
};

/** What needs attention and since when: tests sorted by what they need, over the runs that show it. */
export const ResultsWall = ({ matrix, view, onViewChange, selection, onSelectionChange }: DashboardProps) => {
  const { t } = useTranslation(QaNamespace.key);
  const { runs } = matrix;
  const { attention, healthy, metrics, totals } = useMemo(() => {
    const tree = viewTree(matrix, view);
    return {
      ...triage({ tree, metrics: matrix.metrics, view }),
      metrics: metricNames({ id: '', type: 'group', name: '', cells: [], children: tree }).slice(0, MAX_METRICS),
      // A run's counts are of all its tests, also while only the troubled ones are listed.
      totals: totalsOf(viewTree(matrix, { ...view, onlyTroubled: false }), runs.length),
    };
  }, [matrix, view, runs.length]);

  // A selection always names a test, so a run chosen on its own is kept here.
  const [ownRunId, setOwnRunId] = useState<string>();
  const runId = selection?.runId ?? ownRunId;
  const found = runs.findIndex(({ run }) => run.id === runId);
  const selectedRun = found >= 0 ? found : undefined;
  const shown = selectedRun ?? runs.length - 1;

  const handleSelect = (next: Selection | undefined) => {
    setOwnRunId(next?.runId ?? ownRunId);
    onSelectionChange(next);
  };
  const handleSelectRun = (index: number | undefined) => {
    const nextId = index === undefined ? undefined : runs[index].run.id;
    setOwnRunId(nextId);
    if (selection) {
      const { runId: _, ...test } = selection;
      onSelectionChange({ ...test, ...(nextId ? { runId: nextId } : {}) });
    }
  };

  const lines = [...SECTIONS.flatMap((section) => attention[section]), ...healthy.flatMap(({ lines }) => lines)];
  const selectedLine = selection
    ? (lines.find(({ testId, stage }) => testId === selection.testId && stage === selection.stage) ??
      lines.find(({ testId }) => testId === selection.testId))
    : undefined;
  const [open, setOpen] = useState<string[]>(() =>
    healthy.filter(({ lines }) => selectedLine && lines.includes(selectedLine)).map(({ node }) => node.id),
  );

  const context: WallContext = {
    matrix,
    axis: view.axis,
    metrics,
    shown,
    selectedRun,
    selection,
    onSelect: handleSelect,
  };
  const healthyCount = healthy.reduce((total, { lines }) => total + lines.length, 0);
  const needsAttention = SECTIONS.some((section) => attention[section].length > 0);

  return (
    <Panel.Root size='sm'>
      <Panel.Header>
        <DashboardControls matrix={matrix} view={view} onViewChange={onViewChange} />
        {runs.length > 0 && (
          <RunHeader
            matrix={matrix}
            totals={totals}
            shown={shown}
            selected={selectedRun}
            onSelect={handleSelectRun}
            classNames={[TRACKS.runs, COLUMNS]}
          />
        )}
      </Panel.Header>
      <Panel.Body asChild>
        <ScrollArea.Root>
          <ScrollArea.Viewport classNames={mx('pb-8 text-sm', TRACKS[view.axis], COLUMNS)}>
            {lines.length === 0 ? (
              <Status.Empty icon='ph--funnel--regular'>{t('wall-none.message')}</Status.Empty>
            ) : (
              <>
                {!needsAttention && (
                  <Status.Empty icon='ph--check-circle--regular'>
                    <span className='block text-base font-semibold text-fg'>{t('wall-clear.message')}</span>
                    {t('wall-clear.description', { count: healthyCount })}
                  </Status.Empty>
                )}
                <ColumnHeadings context={context} />
                {SECTIONS.filter((section) => attention[section].length > 0).map((section) => (
                  <Layout.Container key={section} gutter='none' asChild>
                    <section>
                      <Heading
                        label={t(`wall-section-${section}.label`)}
                        count={attention[section].length}
                        testsLabel={t('wall-tests.label', { count: attention[section].length })}
                        description={t(`wall-section-${section}.description`)}
                      />
                      <LineList
                        label={t(`wall-section-${section}.label`)}
                        lines={attention[section]}
                        selectedId={selectedLine?.node.id}
                        context={context}
                      />
                    </section>
                  </Layout.Container>
                ))}
                {healthyCount > 0 && (
                  <section>
                    <Heading
                      label={t('wall-healthy.label')}
                      count={healthyCount}
                      testsLabel={t('wall-tests.label', { count: healthyCount })}
                      description={t('wall-healthy.description')}
                    />
                    {/* Mounted on opening, since most tests are healthy and each line holds a button per run. */}
                    <Accordion.Root border={false} lazyMount unmountOnExit value={open} onValueChange={setOpen}>
                      {healthy.map((group) => (
                        <Group
                          key={group.node.id}
                          group={group}
                          axis={view.axis}
                          selectedId={selectedLine?.node.id}
                          context={context}
                        />
                      ))}
                    </Accordion.Root>
                  </section>
                )}
              </>
            )}
          </ScrollArea.Viewport>
        </ScrollArea.Root>
      </Panel.Body>
    </Panel.Root>
  );
};

ResultsWall.displayName = 'ResultsWall';
