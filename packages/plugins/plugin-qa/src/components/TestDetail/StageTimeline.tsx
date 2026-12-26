//
// Copyright 2026 DXOS.org
//

import React, { useMemo } from 'react';

import { type Stage } from '@dxos/qa';
import * as Layout from '@dxos/react-ui/Layout';
import * as Listbox from '@dxos/react-ui/Listbox';
import { useTranslation } from '@dxos/react-ui/Theme';

import { type Trend, type TrendDirection, formatChange, formatValue, infoOf, trendOf, valueOf } from '#model';

import { QaNamespace } from '../../namespace.ts';
import { Sparkline } from '../Sparkline/index.ts';
import { StatusMark } from '../StatusMark/index.ts';
import { scoreState } from './budget.ts';
import { BudgetMark } from './BudgetMark.tsx';
import { type StageCell } from './detail.ts';
import { useWidth } from './useWidth.ts';

const DURATION = infoOf('durationMs', {});
const SCORE = infoOf('score', {});

/** Narrower than this, the trend gives its room to the bars. */
const WIDE = 520;

const CHANGE: Record<TrendDirection, string> = {
  better: 'text-green-text font-medium',
  worse: 'text-red-text font-medium',
  flat: 'text-fg-muted',
};

const ChangeLabel = ({ trend: { direction, change } }: { trend: Trend }) => {
  const { t } = useTranslation(QaNamespace.key);
  return change === undefined ? (
    <span className='text-end text-fg-subtle'>–</span>
  ) : (
    <span className={`text-end ${CHANGE[direction]}`}>
      {formatChange(change, DURATION)}
      {direction !== 'flat' && <span className='sr-only'> {t(`detail.trend.${direction}.label`)}</span>}
    </span>
  );
};

export type StageTimelineProps = {
  stages: readonly StageCell[];
  /** The stages as reported, which is where the offsets are. */
  reported?: readonly Stage[];
  /** Each run's stages, oldest first. */
  history: readonly (readonly StageCell[])[];
  selected?: string;
  onSelect?: (stage: string | undefined) => void;
};

/** The stages on one time axis, each where it began and as long as it took. */
export const StageTimeline = ({ stages, reported, history, selected, onSelect }: StageTimelineProps) => {
  const { t } = useTranslation(QaNamespace.key);
  const { ref, width } = useWidth();
  const wide = width >= WIDE;

  const rows = useMemo(() => {
    let elapsed = 0;
    return stages.map(({ name, cell }) => {
      const offset = reported?.find((stage) => stage.name === name)?.offsetMs ?? elapsed;
      elapsed = offset + cell.durationMs;
      const values = history.map((run) =>
        valueOf(run.find((stage) => stage.name === name)?.cell ?? null, 'durationMs'),
      );
      return {
        name,
        cell,
        offset,
        values,
        trend: trendOf(values, DURATION),
      };
    });
  }, [stages, reported, history]);
  const total = Math.max(1, ...rows.map(({ cell, offset }) => offset + cell.durationMs));

  const scored = rows.some(({ cell }) => cell.score !== undefined);

  const items = rows.map(({ name, cell }) => ({
    value: name,
    label: t('detail.stage-summary.label', {
      name,
      status: t(`status.${cell.status}.label`),
      duration: formatValue(cell.durationMs, DURATION),
      score: formatValue(cell.score, SCORE),
    }),
  }));
  const columns = `minmax(5.5rem, 9rem) minmax(3rem, 1fr) 3.5rem 3.5rem${wide ? ' 68px' : ''}${scored ? ' 3.5rem' : ''}`;

  return (
    <div ref={ref} className='text-sm tabular-nums'>
      <Layout.Grid
        aria-hidden
        classNames='gap-x-trim-sm pb-1 text-xs *:first:ps-2 *:last:pe-2 text-fg-muted'
        style={{ gridTemplateColumns: columns }}
      >
        <span>{t('detail.stage.label')}</span>
        <Layout.Flex justify='between'>
          <span>0</span>
          <span>{formatValue(total, DURATION)}</span>
        </Layout.Flex>
        <span className='text-end'>{t('detail.duration.label')}</span>
        <span className='text-end' title={t('detail.change.description')}>
          {t('detail.change.label')}
        </span>
        {wide && <span className='text-end'>{t('detail.trend.label')}</span>}
        {scored && <span className='text-end'>{t('detail.score.label')}</span>}
      </Layout.Grid>
      <Layout.Container gutter='none'>
        <Listbox.Root
          items={items}
          columns={columns}
          selectionMode={onSelect ? 'single' : 'none'}
          deselectable
          value={selected === undefined ? [] : [selected]}
          onValueChange={([stage]) => onSelect?.(stage)}
        >
          <Listbox.Content aria-label={t('detail.stages.title')} classNames='gap-x-trim-sm'>
            {rows.map(({ name, cell, offset, values, trend }, index) => (
              <Listbox.Item key={name} item={items[index]} aria-label={items[index].label} classNames='text-sm'>
                <Layout.Flex align='center' gap='xs' classNames='min-w-0'>
                  {cell.status !== 'passed' && <StatusMark status={cell.status} />}
                  <span className='truncate' title={name}>
                    {name}
                  </span>
                </Layout.Flex>
                <span className='relative block h-3 min-w-0'>
                  <span
                    className='absolute inset-y-0 rounded-xs bg-accent-text'
                    style={{
                      insetInlineStart: `${(offset / total) * 100}%`,
                      width: `max(3px, calc(${(cell.durationMs / total) * 100}% - 2px))`,
                    }}
                  />
                </span>
                <span className='text-end'>{formatValue(cell.durationMs, DURATION)}</span>
                <ChangeLabel trend={trend} />
                {wide && (
                  <Sparkline
                    values={values}
                    info={DURATION}
                    direction={trend.direction}
                    label={t('detail.trend.label')}
                    width={68}
                  />
                )}
                {scored && (
                  <Layout.Flex align='center' justify='end' gap='xs'>
                    {cell.score !== undefined && <BudgetMark state={scoreState(cell.score)} />}
                    <span>{formatValue(cell.score, SCORE)}</span>
                  </Layout.Flex>
                )}
              </Listbox.Item>
            ))}
          </Listbox.Content>
        </Listbox.Root>
      </Layout.Container>
    </div>
  );
};

StageTimeline.displayName = 'StageTimeline';
