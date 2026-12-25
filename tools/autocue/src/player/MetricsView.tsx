//
// Copyright 2026 DXOS.org
//

import React from 'react';

import { type Metric, type Metrics } from '@dxos/qa';
import * as Icon from '@dxos/react-ui/Icon';
import { mx } from '@dxos/ui-theme';

import { metricsBlocks } from './metrics.ts';
import { type Chapter, type Perfcue } from './types.ts';

export type MetricsViewProps = {
  perfcue: Perfcue;
  chapters: Chapter[];
  /** Index of the chapter under the playhead; -1 is the intro. */
  current: number;
  /** Seeks to a chapter; -1 seeks to the start. */
  onSelect: (chapter: number) => void;
};

const compact = new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 });

const formatValue = (value: number, unit: Metric['unit']): string => {
  switch (unit) {
    case 'bytes':
      return `${compact.format(value / 1e6)} MB`;
    case 'count':
    case undefined:
      return compact.format(value);
    case 'ms':
      return value >= 1000 ? `${(value / 1000).toFixed(1)} s` : `${Math.round(value)} ms`;
    case 'ratio':
      return value.toFixed(2);
    default:
      return `${compact.format(value)} ${unit}`;
  }
};

/** Over the limit, as the metric's direction reads it; undefined for a metric with no limit. */
const isOver = ({ value, limit, direction }: Metric): boolean | undefined =>
  limit === undefined ? undefined : direction === 'higher' ? value < limit : value > limit;

const MetricList = ({ durationMs, metrics }: { durationMs: number; metrics: Metrics }) => (
  <dl className='grid grid-cols-[1fr_auto_auto] gap-x-3 text-sm tabular-nums'>
    <dt className='text-fg-muted'>Duration</dt>
    <dd className='text-end'>{formatValue(durationMs, 'ms')}</dd>
    <dd />
    {Object.entries(metrics).map(([name, metric]) => {
      const over = isOver(metric);
      return (
        <React.Fragment key={name}>
          <dt className='truncate text-fg-muted'>{name}</dt>
          <dd className='flex items-center justify-end gap-1'>
            {over && <Icon.Icon icon='ph--warning--regular' size='xs' classNames='text-error-text' aria-label='Over' />}
            <span className={over ? 'text-error-text' : undefined}>{formatValue(metric.value, metric.unit)}</span>
          </dd>
          <dd className='text-end text-fg-subtle'>
            {metric.limit === undefined ? '' : `limit ${formatValue(metric.limit, metric.unit)}`}
          </dd>
        </React.Fragment>
      );
    })}
  </dl>
);

/**
 * What the take measured: the whole flow, then each stage beside the chapter it was recorded as. The stage under the
 * playhead is highlighted, and a stage that has a chapter seeks to it.
 */
export const MetricsView = ({ perfcue: { result }, chapters, current, onSelect }: MetricsViewProps) => (
  <div className='flex flex-col gap-1 py-2'>
    {metricsBlocks(result, chapters).map(({ name, chapter, durationMs, score, metrics }, index) => {
      const isCurrent = chapter !== undefined && chapter === current;
      const classNames = mx(
        'flex w-full flex-col gap-1 border-s-2 px-3 py-1 text-start',
        isCurrent ? 'border-accent-text bg-current-surface' : 'border-separator',
      );
      const content = (
        <>
          <span className='flex w-full justify-between gap-2 font-semibold'>
            <span className='truncate'>{name}</span>
            {score !== undefined && <span className='tabular-nums'>{score.toFixed(2)}</span>}
          </span>
          <MetricList durationMs={durationMs} metrics={metrics} />
        </>
      );
      return chapter === undefined ? (
        <div key={index} className={classNames}>
          {content}
        </div>
      ) : (
        <div
          key={index}
          role='button'
          tabIndex={0}
          aria-current={isCurrent ? 'step' : undefined}
          onClick={() => onSelect(chapter)}
          onKeyDown={(event) => event.key === 'Enter' && onSelect(chapter)}
          className={mx(classNames, 'cursor-pointer dx-focus-ring hover:bg-hover-surface')}
        >
          {content}
        </div>
      );
    })}
  </div>
);
