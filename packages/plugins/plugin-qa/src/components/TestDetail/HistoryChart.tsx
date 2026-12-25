//
// Copyright 2026 DXOS.org
//

import React, { type KeyboardEvent, type MouseEvent, useMemo, useState } from 'react';

import { type MetricInfo, type RunSummary, type TestStatus } from '@dxos/qa';

import { formatValue, trendLineOf } from '#model';

import { TrendBand, TrendLine } from '../TrendLine/index.ts';
import { formatDay } from './detail.ts';
import { useWidth } from './useWidth.ts';

const HEIGHT = 148;
const MARGIN = { top: 10, end: 14, bottom: 22, start: 48 };

export type HistoryPoint = {
  run: RunSummary;
  status: TestStatus;
  /** Absent when it was skipped. */
  value?: number;
};

/** Round numbers over the values; never so tight that noise fills the plot. */
const ticksOf = (values: readonly number[], { unit }: MetricInfo): number[] => {
  if (unit === 'ratio') {
    return [0, 0.5, 1];
  }
  const max = Math.max(...values, 0);
  if (max === 0) {
    return [0, 1];
  }
  const min = Math.min(...values, max * 0.6);
  const rough = (max - min) / 3;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((factor) => factor * power).find((step) => step >= rough) ?? rough;
  const first = Math.floor(min / step);
  const last = Math.ceil(max / step);
  return Array.from({ length: last - first + 1 }, (_, index) => (first + index) * step);
};

type MarkProps = { x: number; y: number; status: TestStatus; selected: boolean };

/** A shape per status, as in the grid, so a failure stands out without color. */
const Mark = ({ x, y, status, selected }: MarkProps) => {
  const size = selected ? 5 : 3.5;
  switch (status) {
    case 'failed':
      return (
        <path
          d={`M${x - size} ${y - size}L${x + size} ${y + size}M${x + size} ${y - size}L${x - size} ${y + size}`}
          className='stroke-red-text'
          strokeWidth={selected ? 3 : 2}
          strokeLinecap='round'
        />
      );
    case 'flaky':
      return (
        <rect
          x={x - size}
          y={y - size}
          width={2 * size}
          height={2 * size}
          transform={`rotate(45 ${x} ${y})`}
          className='fill-orange-text stroke-base-surface'
          strokeWidth={2}
        />
      );
    default:
      return (
        <circle
          cx={x}
          cy={y}
          r={selected ? 5 : 2.5}
          className={selected ? 'fill-accent-text stroke-base-surface' : 'fill-accent-text opacity-60'}
          strokeWidth={selected ? 2 : 0}
        />
      );
  }
};

export type HistoryChartProps = {
  label: string;
  /** Oldest first. */
  points: readonly HistoryPoint[];
  info: MetricInfo;
  selectedId?: string;
  onSelect: (runId: string) => void;
  /** The run under the pointer, for the readout beside the title. */
  onHover: (runId: string | undefined) => void;
};

/** One measure of one test over its runs; a slider over the runs for the keyboard, so it is a single tab stop. */
export const HistoryChart = ({ label, points, info, selectedId, onSelect, onHover }: HistoryChartProps) => {
  const { ref, width } = useWidth();
  const [hovered, setHovered] = useState<number>();
  const { trend, ticks } = useMemo(() => {
    // A run that failed stopped early or timed out, so its number says nothing about the trend.
    const trend = trendLineOf(
      points.map(({ status, value }) => (status === 'failed' ? undefined : value)),
      info,
    );
    const values = points.flatMap(({ value }) => value ?? []);
    const bounds = trend.flatMap((point) => (point ? [point.low, point.high] : []));
    return { trend, ticks: ticksOf([...values, ...bounds], info) };
  }, [points, info]);
  const selected = points.findIndex(({ run }) => run.run.id === selectedId);

  const [min, max] = [ticks[0], ticks[ticks.length - 1]];
  const innerWidth = Math.max(0, width - MARGIN.start - MARGIN.end);
  const innerHeight = HEIGHT - MARGIN.top - MARGIN.bottom;
  const xOf = (index: number) =>
    MARGIN.start + (points.length > 1 ? (index / (points.length - 1)) * innerWidth : innerWidth / 2);
  const yOf = (value: number) => MARGIN.top + (1 - (value - min) / (max - min)) * innerHeight;

  const indexAt = (event: MouseEvent<HTMLElement>) => {
    const x = event.clientX - event.currentTarget.getBoundingClientRect().left - MARGIN.start;
    const index = innerWidth === 0 ? 0 : Math.round((x / innerWidth) * (points.length - 1));
    return Math.min(points.length - 1, Math.max(0, index));
  };

  const handleHover = (index: number | undefined) => {
    setHovered(index);
    onHover(index === undefined ? undefined : points[index]?.run.run.id);
  };

  const handleKeyDown = (event: KeyboardEvent) => {
    const last = points.length - 1;
    const from = selected < 0 ? last : selected;
    const next = { ArrowLeft: from - 1, ArrowRight: from + 1, Home: 0, End: last }[event.key];
    const point = next === undefined ? undefined : points[Math.min(last, Math.max(0, next))];
    if (point) {
      event.preventDefault();
      onSelect(point.run.run.id);
    }
  };

  const valueText = (point: HistoryPoint | undefined) =>
    point && `${formatDay(point.run.run.startedAt)}: ${formatValue(point.value, info)}`;
  // Three dates at most, and only as many as there are runs.
  const dates = [...new Set([0, Math.floor((points.length - 1) / 2), points.length - 1])];

  return (
    <div
      ref={ref}
      role='slider'
      tabIndex={0}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={Math.max(0, points.length - 1)}
      aria-valuenow={Math.max(0, selected)}
      aria-valuetext={valueText(points[selected])}
      data-testid='qa.detail.chart'
      className='w-full cursor-pointer rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-focus-ring'
      onKeyDown={handleKeyDown}
      onPointerMove={(event) => handleHover(indexAt(event))}
      onPointerLeave={() => handleHover(undefined)}
      onClick={(event) => {
        const point = points[indexAt(event)];
        if (point) {
          onSelect(point.run.run.id);
        }
      }}
    >
      <svg width={width} height={HEIGHT} aria-hidden className='block text-xs tabular-nums'>
        <TrendBand trend={trend} xOf={xOf} yOf={yOf} />
        {ticks.map((tick) => (
          <g key={tick}>
            <line
              x1={MARGIN.start}
              x2={width - MARGIN.end}
              y1={yOf(tick)}
              y2={yOf(tick)}
              className='stroke-separator-subtle'
            />
            <text x={MARGIN.start - 8} y={yOf(tick)} dy='0.32em' textAnchor='end' className='fill-fg-muted'>
              {formatValue(tick, info)}
            </text>
          </g>
        ))}
        {dates.map((index) => (
          <text
            key={index}
            x={xOf(index)}
            y={HEIGHT - 4}
            textAnchor={
              points.length === 1 ? 'middle' : index === 0 ? 'start' : index === points.length - 1 ? 'end' : 'middle'
            }
            className='fill-fg-muted'
          >
            {points[index] && formatDay(points[index].run.run.startedAt)}
          </text>
        ))}
        {[hovered, selected].map(
          (index, order) =>
            index !== undefined &&
            index >= 0 && (
              <line
                key={order}
                x1={xOf(index)}
                x2={xOf(index)}
                y1={MARGIN.top}
                y2={HEIGHT - MARGIN.bottom}
                className={order === 0 ? 'stroke-separator' : 'stroke-accent-text'}
              />
            ),
        )}
        {points.map(({ run, value, status }, index) =>
          value === undefined ? (
            <line
              key={run.run.id}
              x1={xOf(index) - 3}
              x2={xOf(index) + 3}
              y1={HEIGHT - MARGIN.bottom}
              y2={HEIGHT - MARGIN.bottom}
              className='stroke-fg-muted'
              strokeWidth={2}
            />
          ) : (
            <Mark key={run.run.id} x={xOf(index)} y={yOf(value)} status={status} selected={index === selected} />
          ),
        )}
        <TrendLine trend={trend} xOf={xOf} yOf={yOf} className='pointer-events-none stroke-accent-text stroke-2' />
      </svg>
    </div>
  );
};

HistoryChart.displayName = 'HistoryChart';
