//
// Copyright 2026 DXOS.org
//

import { type RunSummary } from '@dxos/qa';

const MONTH = new Intl.DateTimeFormat(undefined, { month: 'short' });
const DATE = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });
const DATE_TIME = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const WEEKDAY = new Intl.DateTimeFormat(undefined, { weekday: 'short' });
const FULL_DATE = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });

export const shortCommit = ({ source }: RunSummary, length = 7): string => source.commit.slice(0, length);

export const runMonth = ({ run }: RunSummary): string => MONTH.format(new Date(run.startedAt));

export const runDay = ({ run }: RunSummary): number => new Date(run.startedAt).getDate();

export const runDate = ({ run }: RunSummary): string => DATE.format(new Date(run.startedAt));

export const runWeekday = ({ run }: RunSummary): string => WEEKDAY.format(new Date(run.startedAt));

export const runFullDate = ({ run }: RunSummary): string => FULL_DATE.format(new Date(run.startedAt));

export const runDateTime = ({ run }: RunSummary): string => DATE_TIME.format(new Date(run.startedAt));
