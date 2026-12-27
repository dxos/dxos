//
// Copyright 2026 DXOS.org
//

import React from 'react';

import { mx } from '@dxos/ui-theme';

import { type TrendPoint } from '#model';

type Scale = {
  xOf: (index: number) => number;
  yOf: (value: number) => number;
};

type Trend = { trend: readonly (TrendPoint | undefined)[] };

const pathOf = (points: readonly (readonly [x: number, y: number])[]) =>
  points.map(([x, y], index) => `${index === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`).join('');

/** How far runs usually stray from the trend; drawn first, under the grid and the points. */
export const TrendBand = ({ trend, xOf, yOf }: Trend & Scale) => {
  const known = trend.flatMap((point, index) => (point ? [{ ...point, x: xOf(index) }] : []));
  return known.length === 0 ? null : (
    <path
      d={`${pathOf([
        ...known.map(({ x, high }) => [x, yOf(high)] as const),
        ...known.map(({ x, low }) => [x, yOf(low)] as const).reverse(),
      ])}Z`}
      stroke='none'
      className='fill-fg opacity-10'
    />
  );
};

TrendBand.displayName = 'TrendBand';

export const TrendLine = ({ trend, xOf, yOf, className }: Trend & Scale & { className: string }) => (
  <path
    d={pathOf(trend.flatMap((point, index) => (point ? [[xOf(index), yOf(point.value)] as const] : [])))}
    className={mx('fill-none', className)}
    strokeLinejoin='round'
    strokeLinecap='round'
  />
);

TrendLine.displayName = 'TrendLine';
