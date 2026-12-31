//
// Copyright 2026 DXOS.org
//

import * as Service from '@dxos/service-framework/Service';

import { TextStats } from '../../src/contract.ts';

/** The `worker` flavour: Cloudflare syntax; the config maps the contract to the entrypoint that implements it. */
export default Service.config({
  service: {
    key: 'org.dxos.service.textStatsWorker',
    name: 'Text stats (worker)',
    description: 'Counts words and characters, written as a native Cloudflare worker.',
    author: 'DXOS',
  },
  contracts: [TextStats],
  runtime: Service.worker({ main: './worker.ts', entrypoints: { [TextStats.key]: 'TextStatsEntrypoint' } }),
});
