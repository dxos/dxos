//
// Copyright 2026 DXOS.org
//

import React, { useMemo } from 'react';

import { type TrendDirection } from '#model';

const STROKE: Record<TrendDirection, string> = {
  better: 'text-green-text',
  worse: 'text-red-text',
  flat: 'text-fg-subtle',
};

/** Room for the end dot and the stroke, so neither is clipped at an extreme. */
const INSET = 3;

export type SparklineProps = {
  /** One per run, oldest first; undefined where there was no result, which breaks the line. */
  values: readonly (number | undefined)[];
  direction?: TrendDirection;
  /** Fixes the scale, such as 0 to 1 for a score, so a small wobble is not drawn as a cliff. */
  domain?: readonly [min: number, max: number];
  width?: number;
  height?: number;
  label: string;
};

export const Sparkline = ({ values, direction = 'flat', domain, width = 72, height = 20, label }: SparklineProps) => {
  const { path, last } = useMemo(() => {
    const present = values.filter((value) => value !== undefined);
    const min = domain?.[0] ?? Math.min(...present);
    const max = domain?.[1] ?? Math.max(...present);
    const step = values.length > 1 ? (width - 2 * INSET) / (values.length - 1) : 0;
    let path = '';
    let last: { x: number; y: number } | undefined;
    let drawing = false;
    values.forEach((value, index) => {
      if (value === undefined) {
        drawing = false;
        return;
      }
      const ratio = max === min ? 0.5 : (value - min) / (max - min);
      last = { x: INSET + index * step, y: height - INSET - ratio * (height - 2 * INSET) };
      path += `${drawing ? 'L' : 'M'}${last.x.toFixed(1)} ${last.y.toFixed(1)}`;
      drawing = true;
    });
    return { path, last };
  }, [values, domain, width, height]);

  return (
    <svg width={width} height={height} role='img' aria-label={label} className={STROKE[direction]}>
      <path d={path} fill='none' stroke='currentColor' strokeWidth={1.5} strokeLinejoin='round' strokeLinecap='round' />
      {last && <circle cx={last.x} cy={last.y} r={2} fill='currentColor' />}
    </svg>
  );
};

Sparkline.displayName = 'Sparkline';
