//
// Copyright 2026 DXOS.org
//

import React, { useMemo, useState } from 'react';

import { type History, type RunDetail } from '@dxos/qa';
import * as Button from '@dxos/react-ui/Button';
import * as Icon from '@dxos/react-ui/Icon';
import * as Layout from '@dxos/react-ui/Layout';
import * as Status from '@dxos/react-ui/Status';
import * as Tag from '@dxos/react-ui/Tag';
import { useTranslation } from '@dxos/react-ui/Theme';
import * as ToggleGroup from '@dxos/react-ui/ToggleGroup';

import {
  type Turn,
  failureTurn,
  formatChange,
  formatValue,
  infoOf,
  parentsLabel,
  suspectsOf,
  trendOf,
  turnOf,
  valueOf,
} from '#model';

import { QaNamespace } from '../../namespace.ts';
import { useCommits } from '../Commits/index.ts';
import { StatusMark } from '../StatusMark/index.ts';
import { Artifacts } from './Artifacts.tsx';
import { budgetOf } from './budget.ts';
import { BudgetLegend, BudgetList, type BudgetRow } from './BudgetList.tsx';
import { CommitTimeline, type Turned } from './CommitTimeline.tsx';
import { formatDay, formatMoment, viewOf } from './detail.ts';
import { DetailFrame } from './DetailFrame.tsx';
import { Facts } from './Facts.tsx';
import { HistoryChart } from './HistoryChart.tsx';
import { Notice } from './Notice.tsx';
import { Section } from './Section.tsx';
import { StageTimeline } from './StageTimeline.tsx';

const CHARTED = ['durationMs', 'score'] as const;
type Charted = (typeof CHARTED)[number];
const CHARTED_LABEL = { durationMs: 'detail.duration.label', score: 'detail.score.label' } as const;

const STATUS_CLASS = {
  passed: 'text-green-text',
  failed: 'text-red-text',
  flaky: 'text-orange-text',
  skipped: 'text-fg-muted',
} as const;

const TREND_CLASS = { better: 'text-green-text', worse: 'text-red-text' } as const;

/** A test's budgets are on its stages, so without a chosen stage the ones that were missed are gathered. */
const isMissed = ({ budget }: BudgetRow) => budget !== undefined && budget.state !== 'pass';

const bySeverity = (left: BudgetRow, right: BudgetRow) => (right.budget?.usage ?? 0) - (left.budget?.usage ?? 0);

export type TestDetailProps = {
  history: History;
  /** The selected run in full; without it the view shows what the history alone holds. */
  detail?: RunDetail;
  /** The newest run when absent. */
  runId?: string;
  stage?: string;
  onSelectRun: (runId: string) => void;
  onSelectStage?: (stage?: string) => void;
  /** `detail` is being read. */
  loading?: boolean;
  /** Why `detail` could not be read. */
  error?: string;
  onRetry?: () => void;
  onClose?: () => void;
};

/** One test: how it did in a run, how that compares with the runs before, and what the run left behind. */
export const TestDetail = ({
  history,
  detail,
  runId,
  stage: requestedStage,
  onSelectRun,
  onSelectStage,
  loading,
  error,
  onRetry,
  onClose,
}: TestDetailProps) => {
  const { t } = useTranslation(QaNamespace.key);
  const { entries, path, variant, kind } = history;
  const view = useMemo(() => viewOf(history, detail, runId), [history, detail, runId]);
  const [measure, setMeasure] = useState<Charted>('durationMs');
  const [hoveredId, setHoveredId] = useState<string>();

  const selectedId = view?.run.run.id;
  const position = entries.findIndex(({ run }) => run.run.id === selectedId);
  const older = position < 0 ? undefined : entries[position + 1];
  const newer = position < 0 ? undefined : entries[position - 1];

  // A stage chosen in one run can be absent from another.
  const stage = view?.stages.some(({ name }) => name === requestedStage) ? requestedStage : undefined;
  const stageHistory = useMemo(() => entries.map(({ stages }) => stages).reverse(), [entries]);
  const info = infoOf(measure, {});
  const points = useMemo(
    () =>
      entries
        .map(({ run, cell, stages }) => {
          const own = stage === undefined ? cell : (stages.find(({ name }) => name === stage)?.cell ?? null);
          return { run, status: own?.status ?? 'skipped', value: valueOf(own, measure) };
        })
        .reverse(),
    [entries, stage, measure],
  );
  const trend = trendOf(
    points.map(({ value }) => value),
    info,
  );
  const { history: commits, problem } = useCommits();
  const tested = useMemo(() => points.map(({ run, status }) => ({ run, status })).reverse(), [points]);
  const { suspects, turned } = useMemo((): { suspects?: ReturnType<typeof suspectsOf>; turned?: Turned } => {
    const between = ({ before, at }: Turn) =>
      suspectsOf(commits, before === undefined ? undefined : points[before].run.source, points[at].run.source);
    const selected = points.findIndex(({ run }) => run.run.id === selectedId);
    const failure = failureTurn(points, selected);
    // The run in view comes first, then what the chart shows, then the last time the test broke.
    const move =
      points[selected]?.status === 'failed'
        ? undefined
        : turnOf(
            points.map(({ value }) => value),
            info,
          );
    return move && trend.direction !== 'flat'
      ? { suspects: between(move), turned: trend.direction }
      : failure
        ? { suspects: between(failure), turned: 'failed' }
        : {};
  }, [commits, points, selectedId, info.unit, trend.direction]);
  // A test that only passes or fails has a score that repeats its status.
  const scored = entries.some(({ cell: { score } }) => score !== undefined && score > 0 && score < 1);

  const rows = useMemo(() => {
    const test = view?.test;
    if (!test) {
      return [];
    }
    const source =
      stage === undefined
        ? [{ metrics: test.metrics }, ...(test.stages ?? []).map(({ name, metrics }) => ({ stage: name, metrics }))]
        : (test.stages ?? []).filter(({ name }) => name === stage).map(({ metrics }) => ({ metrics }));
    return source.flatMap(({ metrics, ...of }): BudgetRow[] =>
      Object.entries(metrics).map(([name, metric]) => {
        const budget = budgetOf(metric);
        return { name, metric, ...of, ...(budget ? { budget } : {}) };
      }),
    );
  }, [view, stage]);
  const budgeted = rows.filter(({ budget }) => budget);
  const met = budgeted.filter((row) => !isMissed(row)).length;
  // With a stage chosen its every budget is listed; over the whole test, only the missed ones.
  const listed =
    stage === undefined
      ? budgeted.filter((row) => row.stage === undefined || isMissed(row)).sort(bySeverity)
      : budgeted;
  const plain = rows.filter(({ budget, stage: of }) => !budget && of === undefined);

  const readout = points.find(({ run }) => run.run.id === (hoveredId ?? selectedId));
  const lastFailed = entries.find(({ cell }) => cell.status === 'failed');
  const [errorTitle = '', ...errorRest] = view?.error?.message.split('\n') ?? [];
  const errorBody = [errorRest.join('\n').trim(), view?.error?.stack].filter(Boolean).join('\n\n');
  const artifacts = view?.test?.artifacts ?? [];

  return (
    <DetailFrame
      heading={parentsLabel(path)}
      onClose={onClose}
      actions={
        entries.length > 1 && (
          <>
            <Button.Root
              iconOnly
              variant='ghost'
              icon='ph--caret-left--regular'
              label={t('detail.older-run.label')}
              disabled={!older}
              onClick={() => older && onSelectRun(older.run.run.id)}
            />
            <Button.Root
              iconOnly
              variant='ghost'
              icon='ph--caret-right--regular'
              label={t('detail.newer-run.label')}
              disabled={!newer}
              onClick={() => newer && onSelectRun(newer.run.run.id)}
            />
          </>
        )
      }
    >
      <Layout.Flex column gap='xs'>
        <h2 className='text-lg font-semibold wrap-anywhere'>{path.at(-1)}</h2>
        <Layout.Flex wrap align='center' gap='sm' classNames='text-sm text-fg-muted'>
          {view && (
            <Layout.Flex align='center' gap='xs' classNames={`font-medium ${STATUS_CLASS[view.cell.status]}`}>
              <span aria-hidden>
                <StatusMark status={view.cell.status} />
              </span>
              {t(`status.${view.cell.status}.label`)}
            </Layout.Flex>
          )}
          <Tag.Tag variant='outline'>{t(`kind.${kind}.label`)}</Tag.Tag>
          {variant && <Tag.Tag variant='outline'>{variant}</Tag.Tag>}
          {view && (
            <span>
              {[
                formatMoment(view.run.run.startedAt),
                view.cell.status !== 'skipped' && formatValue(view.cell.durationMs, infoOf('durationMs', {})),
                scored && `${t('detail.score.label')} ${formatValue(view.cell.score, infoOf('score', {}))}`,
              ]
                .filter(Boolean)
                .join(' · ')}
            </span>
          )}
        </Layout.Flex>
      </Layout.Flex>

      {entries.length === 0 && !view && <Status.Empty>{t('detail.empty.message')}</Status.Empty>}

      {entries.length > 0 && !view && !loading && !error && (
        <Notice title={t('detail.not-in-run.title')}>
          <Layout.Flex>
            <Button.Root
              size='sm'
              label={t('detail.newest-run.label')}
              onClick={() => onSelectRun(entries[0].run.run.id)}
            />
          </Layout.Flex>
        </Notice>
      )}

      {error && (
        <Notice alert tone='warning' title={t('detail.run-error.title')}>
          <span className='text-fg-muted'>{error}</span>
          {onRetry && (
            <Layout.Flex>
              <Button.Root size='sm' label={t('detail.retry.label')} disabled={loading} onClick={onRetry} />
            </Layout.Flex>
          )}
        </Notice>
      )}

      {view?.error ? (
        <Notice tone='error' title={errorTitle}>
          {errorBody && (
            <pre
              tabIndex={0}
              aria-label={t('detail.stack.label')}
              className='w-full max-h-60 overflow-y-auto font-mono text-xs whitespace-pre-wrap wrap-anywhere text-fg-muted'
            >
              {errorBody}
            </pre>
          )}
        </Notice>
      ) : (
        lastFailed &&
        lastFailed.run.run.id !== selectedId && (
          <Layout.Flex align='center' gap='sm' classNames='text-sm text-fg-muted'>
            <StatusMark status='failed' />
            <span className='truncate min-w-0' title={lastFailed.error}>
              {t('detail.last-failed.message', { date: formatDay(lastFailed.run.run.startedAt) })}
              {lastFailed.error && `: ${lastFailed.error.split('\n')[0]}`}
            </span>
            <Button.Root
              size='sm'
              variant='ghost'
              label={t('detail.show-run.label')}
              onClick={() => onSelectRun(lastFailed.run.run.id)}
            />
          </Layout.Flex>
        )
      )}

      {entries.length > 0 && (
        <Section
          title={stage === undefined ? t('detail.history.title') : t('detail.history-of-stage.title', { stage })}
          aside={
            <Layout.Flex align='center' gap='sm' classNames='shrink-0'>
              {stage !== undefined && onSelectStage && (
                <Button.Root
                  size='sm'
                  variant='ghost'
                  label={t('detail.whole-test.label')}
                  onClick={() => onSelectStage()}
                />
              )}
              {scored && (
                <ToggleGroup.Root
                  type='single'
                  value={measure}
                  onValueChange={(value) => setMeasure(CHARTED.find((option) => option === value) ?? measure)}
                >
                  {CHARTED.map((value) => (
                    <ToggleGroup.Item key={value} size='sm' value={value} label={t(CHARTED_LABEL[value])} />
                  ))}
                </ToggleGroup.Root>
              )}
            </Layout.Flex>
          }
        >
          <Layout.Flex justify='between' gap='sm' classNames='text-sm tabular-nums'>
            <span>
              {readout && (
                <>
                  <span className='font-medium'>{formatValue(readout.value, info)}</span>
                  <span className='text-fg-muted'>
                    {` ${formatDay(readout.run.run.startedAt)} · `}
                    <span className='font-mono'>{readout.run.source.commit.slice(0, 7)}</span>
                  </span>
                </>
              )}
            </span>
            {trend.direction !== 'flat' && (
              <Layout.Flex align='center' gap='xs' classNames={TREND_CLASS[trend.direction]}>
                <Icon.Icon
                  icon={(trend.change ?? 0) < 0 ? 'ph--trend-down--regular' : 'ph--trend-up--regular'}
                  size='sm'
                />
                {trend.change !== undefined && `${formatChange(trend.change, info)} `}
                {t(`detail.trend.${trend.direction}.label`)}
              </Layout.Flex>
            )}
          </Layout.Flex>
          <HistoryChart
            label={t('detail.chart.label', { measure: t(CHARTED_LABEL[measure]) })}
            points={points}
            info={info}
            selectedId={selectedId}
            onSelect={onSelectRun}
            onHover={setHoveredId}
          />
        </Section>
      )}

      {tested.some(({ run }) => commits.has(run.source.commit)) ? (
        <Section title={t('detail.commits.title')}>
          <CommitTimeline
            history={commits}
            runs={tested}
            selectedRunId={selectedId}
            suspects={suspects}
            turned={turned}
            onSelectRun={onSelectRun}
          />
        </Section>
      ) : (
        problem && <p className='text-xs text-fg-muted'>{t('detail.commits-problem.message', { problem })}</p>
      )}

      {view && view.stages.length > 0 && (
        <Section title={t('detail.stages.title')}>
          <StageTimeline
            stages={view.stages}
            reported={view.test?.stages}
            history={stageHistory}
            selected={stage}
            onSelect={onSelectStage}
          />
        </Section>
      )}

      {budgeted.length > 0 && (
        <Section
          title={stage === undefined ? t('detail.budgets.title') : t('detail.budgets-of-stage.title', { stage })}
          aside={
            <Layout.Flex align='center' gap='md' classNames='shrink-0'>
              <BudgetLegend />
              <span className='text-sm text-fg-muted tabular-nums'>
                {t('detail.budgets.summary', { met, total: budgeted.length })}
              </span>
            </Layout.Flex>
          }
        >
          {listed.length > 0 ? (
            <BudgetList
              label={t('detail.budgets.title')}
              rows={listed}
              onSelectStage={stage === undefined ? onSelectStage : undefined}
            />
          ) : (
            <p className='text-sm text-fg-muted'>{t('detail.budgets.all-met.message')}</p>
          )}
        </Section>
      )}

      {plain.length > 0 && (
        <Section title={t('detail.metrics.title')}>
          <Layout.Grid asChild gap='sm' classNames='grid-cols-[repeat(auto-fill,minmax(7rem,1fr))]'>
            <dl>
              {plain.map(({ name, metric }) => (
                <div key={name}>
                  <dt className='truncate text-xs text-fg-muted' title={name}>
                    {name}
                  </dt>
                  <dd>{formatValue(metric.value, metric)}</dd>
                </div>
              ))}
            </dl>
          </Layout.Grid>
        </Section>
      )}

      {loading && !view?.test && (
        <Layout.Flex column gap='sm' role='status' aria-label={t('detail.loading.label')}>
          <Status.Skeleton variant='text' classNames='w-32' />
          {(view?.stages ?? []).length > 0 && <Status.Skeleton classNames='h-32' />}
        </Layout.Flex>
      )}

      {artifacts.length > 0 && (
        <Section title={t('detail.artifacts.title')}>
          <Artifacts key={selectedId} artifacts={artifacts} stages={view?.test?.stages} />
        </Section>
      )}

      {view && (
        <Section title={t('detail.facts.title')}>
          <Facts view={view} />
        </Section>
      )}
    </DetailFrame>
  );
};

TestDetail.displayName = 'TestDetail';
