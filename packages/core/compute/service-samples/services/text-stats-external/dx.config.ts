//
// Copyright 2026 DXOS.org
//

import * as Service from '@dxos/service-framework/Service';

import { TextStats } from '../../src/contract.ts';

/**
 * The `external` flavour: only metadata and contracts; `deployed/worker.ts` is the worker its author deploys under
 * their own account. `TEXT_STATS_URL` points the config at a local copy of it for the demo.
 */
export default Service.config({
  service: {
    key: 'org.example.service.textStats',
    name: 'Text stats (external)',
    description: 'Counts words and characters, in a worker its author deploys and runs.',
    author: 'Example',
  },
  contracts: [TextStats],
  runtime: Service.external({ url: process.env.TEXT_STATS_URL ?? 'https://text-stats.example.workers.dev' }),
});
