//
// Copyright 2026 DXOS.org
//

import { type RegistryInfo } from './types.ts';

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2 });

const count = new Intl.NumberFormat('en-US');

/** Dollars to the cent; a non-zero amount under a cent still shows that it cost something. */
export const formatUsd = (value: number): string => (value > 0 && value < 0.005 ? '<$0.01' : usd.format(value));

/** A registry's size, with `≥` when the count is a lower bound. */
export const formatRegistryCount = ({ count: value, exact }: Pick<RegistryInfo, 'count' | 'exact'>): string =>
  `${exact ? '' : '≥ '}${count.format(value)}`;

/** Seconds to a tenth. */
export const formatDuration = (ms: number): string => `${(ms / 1_000).toFixed(1)} s`;
