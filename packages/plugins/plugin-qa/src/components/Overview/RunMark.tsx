//
// Copyright 2026 DXOS.org
//

import React from 'react';

import { type TestStatus } from '@dxos/qa';
import { mx } from '@dxos/ui-theme';

import { type TrendDirection } from '#model';

/** Tall for trouble and low for calm, so a failure stands out by its shape before its color. */
export const StatusBlock = ({ status }: { status: TestStatus | undefined }) => {
  switch (status) {
    case 'failed':
      return <span className='m-auto h-4 w-full rounded-xs bg-red-bg' />;
    case 'flaky':
      // Two pieces, as it took two tries.
      return (
        <span className='m-auto flex h-3.5 w-full flex-col justify-between'>
          <span className='h-1.5 rounded-xs bg-amber-bg' />
          <span className='h-1.5 rounded-xs bg-amber-bg' />
        </span>
      );
    case 'passed':
      return <span className='m-auto h-1.5 w-full rounded-xs bg-emerald-bg/60' />;
    case 'skipped':
      return <span className='m-auto h-1.5 w-full rounded-xs border border-neutral-border' />;
    default:
      return <span className='m-auto h-px w-1 bg-neutral-border' />;
  }
};

StatusBlock.displayName = 'StatusBlock';

const TREND_BAR: Record<TrendDirection, string> = {
  better: 'bg-emerald-bg',
  worse: 'bg-red-bg',
  flat: 'bg-neutral-border',
};

const barColor = (status: TestStatus | undefined, direction: TrendDirection) =>
  status === 'failed' ? 'bg-red-bg' : status === 'flaky' ? 'bg-amber-bg' : TREND_BAR[direction];

export type ValueBarProps = {
  value: number | undefined;
  /** What a full bar stands for; bars start at zero, so their lengths compare. */
  max: number;
  /** A run that failed or was flaky keeps that color, since its number alone would hide it. */
  status?: TestStatus;
  direction?: TrendDirection;
};

export const ValueBar = ({ value, max, status, direction = 'flat' }: ValueBarProps) =>
  value === undefined ? (
    <StatusBlock status={undefined} />
  ) : (
    <span className='mt-auto flex h-4 w-full items-end'>
      <span
        className={mx('min-h-0.5 w-full rounded-t-xs', barColor(status, direction))}
        style={{ height: `${max > 0 ? (value / max) * 100 : 0}%` }}
      />
    </span>
  );

ValueBar.displayName = 'ValueBar';
