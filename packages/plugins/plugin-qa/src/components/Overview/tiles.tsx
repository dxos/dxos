//
// Copyright 2026 DXOS.org
//

import React, { type PropsWithChildren, useMemo, useState } from 'react';

import { type CurrentCounts, type Matrix } from '@dxos/qa';
import { Dashboard } from '@dxos/react-ui-dashboard';
import * as Icon from '@dxos/react-ui/Icon';
import * as Layout from '@dxos/react-ui/Layout';
import * as Listbox from '@dxos/react-ui/Listbox';
import * as Status from '@dxos/react-ui/Status';
import { useTranslation } from '@dxos/react-ui/Theme';
import * as Typography from '@dxos/react-ui/Typography';
import { mx } from '@dxos/ui-theme';

import { FIXED_MEASURES, type FlowState, type Measure, infoOf, valueOf } from '#model';

import { QaNamespace } from '../../namespace.ts';
import { RunCommit } from '../Commits/index.ts';
import { NodeName } from '../NodeLabel/index.ts';
import { RunChart, TrendHeadline } from '../RunChart/index.ts';
import { StatusMark } from '../StatusMark/index.ts';
import { type LineContext } from './LineList.tsx';
import { RunColumns, shortCommit } from './RunColumns.tsx';
import { type Line, type Overview, type PackageHealth, type RunTotals } from './triage.ts';

const COUNTED = ['failed', 'flaky', 'passed', 'skipped'] as const;

/** The height of the passed bars, in px; the troubled ones above them get the rest of the tile. */
const PASSED_HEIGHT = 16;

const CHART_HEIGHT = 160;

const signed = (value: number) => (value > 0 ? `+${value}` : `−${Math.abs(value)}`);

/** What a tile says when it has nothing to show. */
export const Calm = ({ children }: PropsWithChildren) => (
  <Layout.Flex align='center' gap='sm' classNames='text-sm text-fg-muted' data-testid='qa.overview.calm'>
    <Icon.Icon icon='ph--check-circle--regular' size='sm' classNames='shrink-0 text-fg-subtle' />
    <span>{children}</span>
  </Layout.Flex>
);

Calm.displayName = 'Calm';

type CountsProps = { totals: RunTotals; change?: RunTotals };

const Counts = ({ totals, change }: CountsProps) => {
  const { t } = useTranslation(QaNamespace.key);
  return (
    <Dashboard.Stats classNames='grid-cols-2 @sm:grid-cols-4'>
      {COUNTED.map((status) => (
        <Dashboard.Stat key={status} data-testid={`qa.overview.count.${status}`}>
          <Dashboard.StatLabel classNames='flex items-center gap-1'>
            <StatusMark status={status} size='xs' />
            <span className='truncate'>{t(`overview.${status}.label`)}</span>
          </Dashboard.StatLabel>
          <Layout.Flex align='baseline' gap='sm'>
            <Dashboard.StatValue
              value={totals[status]}
              classNames={mx('tabular-nums', totals[status] === 0 && 'text-fg-muted')}
            />
            {change && change[status] !== 0 && (
              <span className='text-sm tabular-nums text-fg-muted'>{signed(change[status])}</span>
            )}
          </Layout.Flex>
        </Dashboard.Stat>
      ))}
    </Dashboard.Stats>
  );
};

export type CurrentTestsProps = { counts?: CurrentCounts; problem?: string };

/** Every test by how it last went, whichever run that was. */
export const CurrentTests = ({ counts: current, problem }: CurrentTestsProps) => {
  const { t } = useTranslation(QaNamespace.key);
  if (!current) {
    return problem === undefined ? (
      <Status.Skeleton classNames='h-16' />
    ) : (
      <span className='text-sm text-fg-muted' data-testid='qa.overview.current.problem'>
        {problem}
      </span>
    );
  }
  const { counts, newestAt, days, readAt, truncated } = current;
  return (
    <>
      <span className='shrink-0 truncate text-xs text-fg-muted'>{t('overview.current.label', { count: days })}</span>
      {newestAt !== undefined && (
        <Layout.Flex align='center' gap='xs' classNames='shrink-0 text-xs whitespace-nowrap text-fg-muted'>
          <span>{t('overview.current-newest.label')}</span>
          <Typography.Timestamp date={newestAt} now={new Date(readAt)} variant='relative' />
        </Layout.Flex>
      )}
      <Counts totals={counts} />
      {truncated && <span className='text-xs text-fg-muted'>{t('overview.current-truncated.label')}</span>}
    </>
  );
};

CurrentTests.displayName = 'CurrentTests';

export type SelectedRunProps = { matrix: Matrix; shown: number; totals: RunTotals; change?: RunTotals };

/** A run in words and numbers. */
export const SelectedRun = ({ matrix: { runs, readAt }, shown, totals, change }: SelectedRunProps) => {
  const { t } = useTranslation(QaNamespace.key);
  const { run, source } = runs[shown];
  return (
    <>
      <Layout.Flex align='center' gap='sm' classNames='min-w-0 shrink-0 text-xs whitespace-nowrap text-fg-muted'>
        <span className='font-mono'>{shortCommit(source.commit)}</span>
        {source.branch && (
          <Layout.Flex align='center' gap='xs' classNames='min-w-0'>
            <Icon.Icon icon='ph--git-branch--regular' size='xs' classNames='shrink-0' />
            <span className='truncate'>{source.branch}</span>
          </Layout.Flex>
        )}
        <Typography.Timestamp date={run.startedAt} now={new Date(readAt)} variant='relative' />
      </Layout.Flex>
      <RunCommit source={source} classNames='max-w-full shrink-0 truncate whitespace-nowrap text-xs text-fg-muted' />
      <Counts totals={totals} change={change} />
      {change && (
        <span className='truncate text-xs text-fg-muted'>
          {COUNTED.some((status) => change[status] !== 0)
            ? t('overview.run-changes.label')
            : t('overview.run-same.label')}
        </span>
      )}
    </>
  );
};

SelectedRun.displayName = 'SelectedRun';

export type RecentRunsProps = {
  matrix: Matrix;
  totals: readonly RunTotals[];
  selected?: number;
  onSelect: (index: number) => void;
};

/** A bar per run, to see how the runs went and to choose another. */
export const RecentRuns = ({ matrix: { runs }, totals, selected, onSelect }: RecentRunsProps) => {
  const { t } = useTranslation(QaNamespace.key);
  const maxTrouble = Math.max(1, ...totals.map(({ failed, flaky }) => failed + flaky));
  const maxPassed = Math.max(1, ...totals.map(({ passed }) => passed));
  const troubleHeight = (count: number) => ({ height: `${(count / maxTrouble) * 100}%` });
  return (
    <RunColumns
      runs={runs}
      label={t('overview.run-bars.label')}
      describe={(index) => t('overview.run-counts.label', totals[index])}
      selected={selected}
      marked
      classNames='dx-grow'
      onSelect={onSelect}
    >
      {(index) => {
        const { failed, flaky, passed } = totals[index];
        return (
          <span className='flex dx-fill flex-col gap-0.5'>
            <span className='flex dx-grow flex-col justify-end gap-0.5'>
              {flaky > 0 && <span className='min-h-0.5 rounded-xs bg-amber-bg' style={troubleHeight(flaky)} />}
              {failed > 0 && <span className='min-h-0.5 rounded-xs bg-red-bg' style={troubleHeight(failed)} />}
            </span>
            {/* A scale of its own: beside hundreds that passed, one failure would be a hairline. */}
            <span className='flex shrink-0 flex-col' style={{ height: `${PASSED_HEIGHT}px` }}>
              <span
                className='rounded-xs bg-emerald-bg/60'
                style={{ height: `${(passed / maxPassed) * PASSED_HEIGHT}px` }}
              />
            </span>
          </span>
        );
      }}
    </RunColumns>
  );
};

RecentRuns.displayName = 'RecentRuns';

export type TrendsProps = { lines: readonly Line[]; context: LineContext };

/** The performance tests that moved the most, a chart each. */
export const Trends = ({ lines, context: { matrix, selectedRun, onSelect } }: TrendsProps) => {
  const { t } = useTranslation(QaNamespace.key);
  const [activeRunId, setActiveRunId] = useState<string>();
  const measureLabel = (measure: Measure) =>
    FIXED_MEASURES.some((fixed) => fixed === measure) ? t(`measure.${measure}.label`) : measure;
  const selectionOf = ({ testId, stage }: Line) => ({ testId, ...(stage === undefined ? {} : { stage }) });
  return (
    <div className='grid gap-x-4 gap-y-3 overflow-y-auto grid-cols-[repeat(auto-fit,minmax(min(14rem,100%),1fr))]'>
      {lines.map((line) => {
        const { node, trail, measure } = line;
        const info = infoOf(measure, matrix.metrics);
        const points = node.cells.map((cell) => cell && { status: cell.status, value: valueOf(cell, measure) });
        return (
          <Layout.Flex key={node.id} column gap='xs' classNames='min-w-0'>
            <Layout.Flex align='baseline' justify='between' gap='sm'>
              <button
                type='button'
                className='min-w-0 truncate text-sm font-medium hover:underline dx-focus-ring-inset'
                title={[...trail, node.name].join(' › ')}
                onClick={() => onSelect(selectionOf(line))}
              >
                <NodeName node={node} />
              </button>
              <TrendHeadline runs={matrix.runs} points={points} info={info} />
            </Layout.Flex>
            <span className='truncate text-xs text-fg-muted'>
              {measureLabel(measure)} · {trail.join(' › ')}
            </span>
            <RunChart
              label={t('charts.chart.label', { name: node.name, measure: measureLabel(measure) })}
              runs={matrix.runs}
              points={points}
              info={info}
              height={CHART_HEIGHT}
              activeRunId={activeRunId}
              onActiveRunChange={setActiveRunId}
              selectedRunId={selectedRun === undefined ? undefined : matrix.runs[selectedRun].run.id}
              onSelectRun={(runId) => onSelect({ ...selectionOf(line), runId })}
            />
          </Layout.Flex>
        );
      })}
    </div>
  );
};

Trends.displayName = 'Trends';

const BAR = { failed: 'bg-red-bg', flaky: 'bg-amber-bg', passed: 'bg-emerald-bg/60', skipped: 'bg-neutral-border' };

const PackageText = ({ latest: { failed, flaky }, tests }: PackageHealth) => {
  const { t } = useTranslation(QaNamespace.key);
  return failed > 0 ? (
    <span className='font-semibold'>{t('overview.package-failed.label', { count: failed })}</span>
  ) : flaky > 0 ? (
    <span className='font-semibold'>{t('overview.package-flaky.label', { count: flaky })}</span>
  ) : (
    <span className='text-fg-muted'>{t('overview.tests.label', { count: tests })}</span>
  );
};

export type PackagesProps = { packages: readonly PackageHealth[]; onOpen: (id: string) => void };

/** The packages by how their tests last went, each a way to its tests. */
export const Packages = ({ packages, onOpen }: PackagesProps) => {
  const { t } = useTranslation(QaNamespace.key);
  const items = useMemo(() => packages.map(({ node: { id, name } }) => ({ value: id, label: name })), [packages]);
  return (
    <Listbox.Root
      size='sm'
      items={items}
      columns='var(--dx-block-size) minmax(0, 1fr) 6rem 5rem'
      classNames='h-full'
      value={[]}
      onValueChange={([id]) => id !== undefined && onOpen(id)}
    >
      <Listbox.Viewport>
        <Listbox.Content aria-label={t('overview.tile-packages.label')}>
          {packages.map((health, index) => {
            const { node, latest } = health;
            return (
              <Listbox.Item key={node.id} item={items[index]}>
                <Listbox.ItemIcon>
                  <StatusMark status={COUNTED.find((status) => latest[status] > 0) ?? 'skipped'} size='xs' />
                </Listbox.ItemIcon>
                <Listbox.ItemText title={node.packageName}>{node.name}</Listbox.ItemText>
                <span aria-hidden className='flex h-1.5 w-full gap-px overflow-hidden rounded-xs'>
                  {COUNTED.filter((status) => latest[status] > 0).map((status) => (
                    <span key={status} className={mx('min-w-0.5', BAR[status])} style={{ flexGrow: latest[status] }} />
                  ))}
                </span>
                <span className='pe-2 text-end text-xs whitespace-nowrap tabular-nums'>
                  <PackageText {...health} />
                </span>
              </Listbox.Item>
            );
          })}
        </Listbox.Content>
      </Listbox.Viewport>
    </Listbox.Root>
  );
};

Packages.displayName = 'Packages';

const FLOW_STATES: readonly FlowState[] = ['failing', 'passing', 'notRun', 'manual'];

export type FlowsProps = Overview['flows'] & { onOpen: (id?: string) => void };

/** How many of the specs' flows work as far as tests can tell, and which do not. */
export const Flows = ({ counts, failing, onOpen }: FlowsProps) => {
  const { t } = useTranslation(QaNamespace.key);
  const items = useMemo(() => failing.map(({ id, title }) => ({ value: id, label: title })), [failing]);
  return (
    <>
      <Dashboard.Stats classNames='shrink-0 grid-cols-2 @sm:grid-cols-4'>
        {FLOW_STATES.map((state) => (
          <Dashboard.Stat key={state} asChild classNames='text-start hover:bg-hover-surface'>
            <button type='button' onClick={() => onOpen()} data-testid={`qa.overview.flows.${state}`}>
              <Dashboard.StatLabel>{t(`overview.flows-${state}.label`)}</Dashboard.StatLabel>
              <Dashboard.StatValue
                value={counts[state]}
                classNames={mx('tabular-nums', state === 'failing' && counts.failing > 0 && 'text-red-text')}
              />
            </button>
          </Dashboard.Stat>
        ))}
      </Dashboard.Stats>
      {failing.length === 0 ? (
        <Calm>{t('overview.no-failing-flows.message')}</Calm>
      ) : (
        <div className='dx-grow'>
          <Listbox.Root
            size='sm'
            items={items}
            columns='var(--dx-block-size) minmax(0, 1fr) max-content'
            classNames='h-full'
            value={[]}
            onValueChange={([id]) => id !== undefined && onOpen(id)}
          >
            <Listbox.Viewport>
              <Listbox.Content aria-label={t('overview.flows-failing.label')}>
                {failing.map(({ id, test, title }, index) => (
                  <Listbox.Item key={id} item={items[index]}>
                    <Listbox.ItemIcon>
                      <StatusMark status='failed' size='xs' />
                    </Listbox.ItemIcon>
                    <Listbox.ItemText>{title}</Listbox.ItemText>
                    <span className='pe-2 font-mono text-xs text-fg-muted'>{test}</span>
                  </Listbox.Item>
                ))}
              </Listbox.Content>
            </Listbox.Viewport>
          </Listbox.Root>
        </div>
      )}
    </>
  );
};

Flows.displayName = 'Flows';
