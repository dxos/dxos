//
// Copyright 2026 DXOS.org
//

import React, { memo, useMemo } from 'react';

import { type Matrix } from '@dxos/qa';
import * as Icon from '@dxos/react-ui/Icon';
import * as Layout from '@dxos/react-ui/Layout';
import * as Listbox from '@dxos/react-ui/Listbox';
import { useTranslation } from '@dxos/react-ui/Theme';
import { mx } from '@dxos/ui-theme';

import {
  FIXED_MEASURES,
  type Measure,
  type Selection,
  type Trend,
  formatChange,
  formatValue,
  infoOf,
  suspectsOf,
  valueOf,
} from '#model';

import { QaNamespace } from '../../namespace.ts';
import { SuspectLabel, useCommits } from '../Commits/index.ts';
import { KindIcon } from '../NodeLabel/index.ts';
import { StatusMark } from '../StatusMark/index.ts';
import { RunColumns, shortCommit } from './RunColumns.tsx';
import { StatusBlock, ValueBar } from './RunMark.tsx';
import { type Line, turnOfLine } from './triage.ts';

/** The runs a trend calls "now", which the strip colors. */
const NOW = 5;

/** In a narrow tile the strip keeps the latest runs, wide enough to point at. */
const NARROW_STRIP = '[&>*:nth-last-child(n+13)]:hidden @2xl:[&>*:nth-last-child(n+13)]:flex';

/** Its status, the test, its runs and what changed. A tile too narrow for all of them goes without the runs. */
const COLUMNS =
  '[--line-columns:var(--dx-block-size)_minmax(0,1fr)_max-content] @md:[--line-columns:var(--dx-block-size)_minmax(0,1fr)_7rem_max-content] @2xl:[--line-columns:var(--dx-block-size)_minmax(0,1fr)_minmax(8rem,14rem)_max-content]';

export type LineContext = {
  matrix: Matrix;
  /** Absent when the latest is shown because nothing was chosen. */
  selectedRun?: number;
  selection?: Selection;
  onSelect: (selection: Selection | undefined) => void;
};

const TREND_HUE = { better: 'text-green-text', worse: 'text-red-text', flat: '' } as const;

const TrendIcon = ({ trend: { direction, change = 0 } }: { trend: Trend }) =>
  direction === 'flat' ? null : (
    <Icon.Icon
      icon={change > 0 ? 'ph--trend-up--bold' : 'ph--trend-down--bold'}
      size='sm'
      classNames={TREND_HUE[direction]}
    />
  );

type LineProps = { line: Line; context: LineContext };

/** The test first, then the stage that moved, if one did, and where the test is. */
const LineName = ({ line: { node, stage, trail, variant } }: Pick<LineProps, 'line'>) => {
  const parents = stage === undefined ? trail : trail.slice(0, -1);
  return (
    <>
      <span className='font-semibold'>{stage === undefined ? node.name : trail.at(-1)}</span>
      {stage !== undefined && <span className='font-semibold'> › {stage}</span>}
      <span className='ps-2 text-xs text-fg-muted'>
        {node.row && (
          <span className='pe-1 align-middle'>
            <KindIcon kind={node.row.kind} />
          </span>
        )}
        {parents.join(' › ')}
        {variant && ` · ${variant}`}
      </span>
    </>
  );
};

/** What can have changed the test a line is about; undefined where no history is known, or not yet. */
const useSuspects = ({ line, context: { matrix } }: LineProps) => {
  const { history, loading } = useCommits();
  return useMemo(() => {
    const turn = turnOfLine(line, matrix.metrics);
    const before = turn?.before === undefined ? undefined : matrix.runs[turn.before].source;
    return {
      suspects: turn && suspectsOf(history, before, matrix.runs[turn.at].source),
      loading: turn !== undefined && loading,
    };
  }, [line, matrix, history, loading]);
};

const LineSuspects = (props: LineProps) => {
  const { suspects, loading } = useSuspects(props);
  // One repository's results are shown, so any run names it.
  const repository = props.context.matrix.runs.at(-1)?.source.repository;
  return loading || (suspects && repository) ? (
    <span className='block truncate text-xs'>
      {/* A blank line keeps the room while the commits are read, so the lines below do not jump. */}
      {suspects && repository ? <SuspectLabel suspects={suspects} repository={repository} /> : '\u00a0'}
    </span>
  ) : null;
};

type LineStripProps = LineProps & { marked: boolean };

const LineMark = ({ line: { reason, node, trend } }: Pick<LineProps, 'line'>) => {
  if (reason?.type === 'worse' || reason?.type === 'better') {
    return <TrendIcon trend={trend} />;
  }
  const status = reason?.type === 'flaky' ? 'flaky' : node.cells.findLast((cell) => cell !== null)?.status;
  return status ? <StatusMark status={status} /> : null;
};

const useMeasureLabel = () => {
  const { t } = useTranslation(QaNamespace.key);
  return (measure: Measure) =>
    FIXED_MEASURES.some((fixed) => fixed === measure) ? t(`measure.${measure}.label`) : measure;
};

const LineStrip = memo(({ line, context, marked }: LineStripProps) => {
  const { t } = useTranslation(QaNamespace.key);
  const measureLabel = useMeasureLabel();
  const { node, measure, trend, testId, stage } = line;
  const { matrix, selectedRun, onSelect } = context;
  const info = infoOf(measure, matrix.metrics);
  const values = node.cells.map((cell) => valueOf(cell, measure));
  const max = info.unit === 'ratio' ? 1 : Math.max(0, ...values.filter((value) => value !== undefined));
  return (
    <RunColumns
      runs={matrix.runs}
      label={t('overview.strip.label', { measure: measureLabel(measure), name: node.name })}
      describe={(index) => {
        const cell = node.cells[index];
        return !cell
          ? t('overview.not-run.label')
          : measure === 'status'
            ? t(`status.${cell.status}.label`)
            : `${formatValue(values[index], info)}, ${t(`status.${cell.status}.label`)}`;
      }}
      selected={selectedRun}
      marked={marked}
      onSelect={(index) => onSelect({ testId, ...(stage ? { stage } : {}), runId: matrix.runs[index].run.id })}
      classNames={mx('h-full', NARROW_STRIP)}
    >
      {(index) =>
        measure === 'status' ? (
          <StatusBlock status={node.cells[index]?.status} />
        ) : (
          <ValueBar
            value={values[index]}
            max={max}
            status={node.cells[index]?.status}
            direction={index >= node.cells.length - NOW ? trend.direction : 'flat'}
          />
        )
      }
    </RunColumns>
  );
});

LineStrip.displayName = 'LineStrip';

const LineChange = (props: LineProps) => {
  const {
    line: { node, reason, trend, measure },
    context: { matrix },
  } = props;
  // Named under the test when they are known, which says more than the hash of a run.
  const { suspects, loading } = useSuspects(props);
  const named = suspects !== undefined || loading;
  const { t } = useTranslation(QaNamespace.key);
  const commitOf = (index: number) => shortCommit(matrix.runs[index].source.commit);
  const [text, detail] = (() => {
    switch (reason?.type) {
      case 'broken':
        return [
          t('overview.broken-runs.label', { count: reason.runs }),
          named ? t('overview.broken-row.label') : t('overview.broken-since.label', { commit: commitOf(reason.since) }),
        ];
      case 'flaky':
        return [
          t('overview.flaky-rate.label', { rate: Math.round((reason.unstable / reason.ran) * 100) }),
          t('overview.flaky-of.label', { count: reason.ran }),
        ];
      case 'fixed':
        return [
          t('overview.fixed.label'),
          named ? undefined : t('overview.fixed-in.label', { commit: commitOf(reason.since) }),
        ];
      default: {
        const info = infoOf(measure, matrix.metrics);
        const latest = node.cells.map((cell) => valueOf(cell, measure)).findLast((value) => value !== undefined);
        return [trend.change === undefined ? '' : formatChange(trend.change, info), formatValue(latest, info)];
      }
    }
  })();
  return (
    <Layout.Flex justify='end' gap='xs' classNames='w-full pe-2 whitespace-nowrap tabular-nums'>
      <span className='font-semibold'>{text}</span>
      {detail && <span className='hidden text-fg-muted @lg:inline'>{detail}</span>}
    </Layout.Flex>
  );
};

export type LineListProps = { label: string; lines: readonly Line[]; context: LineContext };

/** Tests that need something, one line each: what it needs, its runs and who may have caused it. */
export const LineList = ({ label, lines, context }: LineListProps) => {
  const { selection, onSelect } = context;
  const items = useMemo(
    () => lines.map(({ node, trail }) => ({ value: node.id, label: [node.name, ...trail].join(' ') })),
    [lines],
  );
  const selectedId =
    selection && lines.find(({ testId, stage }) => testId === selection.testId && stage === selection.stage)?.node.id;
  const handleSelect = ([id]: string[]) => {
    const line = lines.find(({ node }) => node.id === id);
    onSelect(
      line && {
        testId: line.testId,
        ...(line.stage ? { stage: line.stage } : {}),
        ...(selection?.runId ? { runId: selection.runId } : {}),
      },
    );
  };

  return (
    <Listbox.Root
      items={items}
      columns='var(--line-columns)'
      classNames={mx('h-full text-sm', COLUMNS)}
      value={selectedId === undefined ? [] : [selectedId]}
      onValueChange={handleSelect}
      deselectable
    >
      <Listbox.Viewport>
        <Listbox.Content aria-label={label}>
          {lines.map((line, index) => (
            <Listbox.Item key={line.node.id} item={items[index]}>
              <Listbox.ItemIcon>
                <LineMark line={line} />
              </Listbox.ItemIcon>
              <Listbox.ItemText>
                <LineName line={line} />
                <LineSuspects line={line} context={context} />
              </Listbox.ItemText>
              <span className='hidden h-full min-w-0 items-center @md:flex'>
                <LineStrip line={line} context={context} marked={line.node.id === selectedId} />
              </span>
              <LineChange line={line} context={context} />
            </Listbox.Item>
          ))}
        </Listbox.Content>
      </Listbox.Viewport>
    </Listbox.Root>
  );
};

LineList.displayName = 'LineList';
