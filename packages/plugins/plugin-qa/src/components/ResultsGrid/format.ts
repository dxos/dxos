//
// Copyright 2026 DXOS.org
//

import { type MetricInfo, type RunSummary } from '@dxos/qa';

const MONTH = new Intl.DateTimeFormat(undefined, { month: 'short' });
const DATE = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });
const DATE_TIME = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

export const shortCommit = ({ source }: RunSummary, length = 7): string => source.commit.slice(0, length);

export const runMonth = ({ run }: RunSummary): string => MONTH.format(new Date(run.startedAt));

export const runDay = ({ run }: RunSummary): number => new Date(run.startedAt).getDate();

export const runDate = ({ run }: RunSummary): string => DATE.format(new Date(run.startedAt));

export const runDateTime = ({ run }: RunSummary): string => DATE_TIME.format(new Date(run.startedAt));

/** A trend in numbers: points for a score, percent for anything else. */
export const formatChange = (change: number, { unit }: MetricInfo): string => {
  const sign = change > 0 ? '+' : '−';
  const size = Math.abs(change);
  return unit === 'ratio' ? `${sign}${size.toFixed(2)}` : `${sign}${Math.round(size * 100)}%`;
};
