//
// Copyright 2026 DXOS.org
//

import React, { useMemo } from 'react';

import { type MetricInfo } from '@dxos/qa';

import { type TrendDirection, trendLineOf } from '#model';

import { TrendLine } from '../TrendLine/index.ts';

const STROKE: Record<TrendDirection, string> = {
  better: 'text-green-text',
  worse: 'text-red-text',
  flat: 'text-fg-subtle',
};

/** Room for the end dot and the stroke, so neither is clipped at an extreme. */
const INSET = 3;

export type SparklineProps = {
  /** One per run, oldest first; undefined where there was no result. */
  values: readonly (number | undefined)[];
  info: MetricInfo;
  direction?: TrendDirection;
  /** Fixes the scale, such as 0 to 1 for a score, so a small wobble is not drawn as a cliff. */
  domain?: readonly [min: number, max: number];
  width?: number;
  height?: number;
  label: string;
};

/** A chart in miniature: a dot per run, and a line for the trend through them. */
export const Sparkline = ({
  values,
  info,
  direction = 'flat',
  domain,
  width = 72,
  height = 20,
  label,
}: SparklineProps) => {
  const { points, trend, xOf, yOf } = useMemo(() => {
    const present = values.filter((value) => value !== undefined);
    const min = domain?.[0] ?? Math.min(...present);
    const max = domain?.[1] ?? Math.max(...present);
    const step = values.length > 1 ? (width - 2 * INSET) / (values.length - 1) : 0;
    const xOf = (index: number) => INSET + index * step;
    const yOf = (value: number) =>
      height - INSET - (max === min ? 0.5 : (value - min) / (max - min)) * (height - 2 * INSET);
    return {
      points: values.flatMap((value, index) => (value === undefined ? [] : [{ x: xOf(index), y: yOf(value) }])),
      trend: trendLineOf(values, info),
      xOf,
      yOf,
    };
  }, [values, info.unit, domain, width, height]);
  const last = points.at(-1);

  return (
    <svg width={width} height={height} role='img' aria-label={label} className={STROKE[direction]}>
      {points.map(({ x, y }) => (
        <circle key={x} cx={x} cy={y} r={0.75} className='fill-fg-subtle' />
      ))}
      <TrendLine trend={trend} xOf={xOf} yOf={yOf} className='stroke-current stroke-[1.5]' />
      {last && <circle cx={last.x} cy={last.y} r={2} fill='currentColor' />}
    </svg>
  );
};

Sparkline.displayName = 'Sparkline';
