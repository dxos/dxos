//
// Copyright 2026 DXOS.org
//

export * from './contract.ts';

/** The sample service projects, by flavour, relative to this package. */
export const SERVICES = {
  dxos: 'services/text-stats-dxos',
  worker: 'services/text-stats-worker',
  external: 'services/text-stats-external',
} as const;
