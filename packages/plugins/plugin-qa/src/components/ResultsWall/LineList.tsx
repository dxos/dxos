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
  type Axis,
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
import { type Line, steadyTrend, turnOfLine } from './triage.ts';

/** The runs a trend calls "now", which the strip colors. */
const NOW = 5;

/** In a narrow pane the strip keeps the latest runs, wide enough to point at. */
export const NARROW_STRIP = '[&>*:nth-last-child(n+13)]:hidden @3xl:[&>*:nth-last-child(n+13)]:flex';

export type WallContext = {
  matrix: Matrix;
  axis: Axis;
  /** The metrics shown as columns, when the axis is metrics. */
  metrics: readonly string[];
  /** The run whose values are shown. */
  shown: number;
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

type LineProps = { line: Line; context: WallContext };

/** The test first, then the stage that moved, if one did, and where the test is. */
const LineName = ({ line: { node, stage, trail, variant, reason } }: Pick<LineProps, 'line'>) => {
  const parents = stage === undefined ? trail : trail.slice(0, -1);
  return (
    <>
      <span className={mx(reason && 'font-semibold')}>{stage === undefined ? node.name : trail.at(-1)}</span>
      {stage !== undefined && <span className={mx(reason && 'font-semibold')}> › {stage}</span>}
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
  // One repository's results are on a wall, so any run names it.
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
      label={t('wall-strip.label', { measure: measureLabel(measure), name: node.name })}
      describe={(index) => {
        const cell = node.cells[index];
        return !cell
          ? t('wall-not-run.label')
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

/** One value per main metric of the run shown, marked where the metric's trend moved. */
const LineMetrics = ({ line: { node }, context: { matrix, metrics, shown } }: LineProps) => (
  <span className='grid w-full grid-cols-(--wall-metrics) text-end tabular-nums'>
    {metrics.map((name) => {
      const value = valueOf(node.cells[shown] ?? null, name);
      return (
        <span
          key={name}
          className={mx(
            'flex min-w-0 items-center justify-end gap-1 [&:nth-child(n+3)]:hidden @3xl:[&:nth-child(n+3)]:flex',
            value === undefined && 'text-fg-subtle',
          )}
        >
          <TrendIcon trend={steadyTrend(node, name, matrix.metrics)} />
          {formatValue(value, infoOf(name, matrix.metrics))}
        </span>
      );
    })}
  </span>
);

const LineChange = (props: LineProps) => {
  const {
    line: { reason, trend, measure },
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
          t('wall-broken-runs.label', { count: reason.runs }),
          named ? t('wall-broken-row.label') : t('wall-broken-since.label', { commit: commitOf(reason.since) }),
        ];
      case 'flaky':
        return [
          t('wall-flaky-rate.label', { rate: Math.round((reason.unstable / reason.ran) * 100) }),
          t('wall-flaky-of.label', { count: reason.ran }),
        ];
      case 'fixed':
        return [
          t('wall-fixed.label'),
          named ? undefined : t('wall-fixed-in.label', { commit: commitOf(reason.since) }),
        ];
      default:
        return [
          measure === 'status' || trend.change === undefined
            ? ''
            : formatChange(trend.change, infoOf(measure, matrix.metrics)),
        ];
    }
  })();
  return (
    <Layout.Flex justify='end' gap='xs' classNames='w-full whitespace-nowrap tabular-nums'>
      <span className={reason ? 'font-semibold' : 'text-fg-muted'}>{text}</span>
      {detail && <span className='hidden text-fg-muted @3xl:inline'>{detail}</span>}
    </Layout.Flex>
  );
};

/** The measure whose number stands in the value column: a status has none, so its duration does. */
const shownMeasure = (measure: Measure): Measure => (measure === 'status' ? 'durationMs' : measure);

export type LineListProps = {
  label: string;
  lines: readonly Line[];
  /** The line to mark as selected. */
  selectedId?: string;
  context: WallContext;
};

export const LineList = ({ label, lines, selectedId, context }: LineListProps) => {
  const { matrix, axis, shown, selection, onSelect } = context;
  const items = useMemo(
    () => lines.map(({ node, trail }) => ({ value: node.id, label: [node.name, ...trail].join(' ') })),
    [lines],
  );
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
      columns='var(--wall-columns)'
      value={items.some(({ value }) => value === selectedId) && selectedId ? [selectedId] : []}
      onValueChange={handleSelect}
      deselectable
    >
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
            {axis === 'runs' && <LineStrip line={line} context={context} marked={line.node.id === selectedId} />}
            {axis === 'metrics' && <LineMetrics line={line} context={context} />}
            <span className='w-full text-end tabular-nums'>
              {formatValue(
                valueOf(line.node.cells[shown] ?? null, shownMeasure(line.measure)),
                infoOf(shownMeasure(line.measure), matrix.metrics),
              )}
            </span>
            <LineChange line={line} context={context} />
            <span />
          </Listbox.Item>
        ))}
      </Listbox.Content>
    </Listbox.Root>
  );
};

LineList.displayName = 'LineList';
