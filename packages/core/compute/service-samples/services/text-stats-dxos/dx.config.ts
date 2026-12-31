//
// Copyright 2026 DXOS.org
//

import * as Service from '@dxos/service-framework/Service';

import { TextStats } from '../../src/contract.ts';

/** The `dxos` flavour: the implementation is a provider; the build wraps it in an adapter. */
export default Service.config({
  service: {
    key: 'org.dxos.service.textStats',
    name: 'Text stats',
    description: 'Counts words and characters, written as a DXOS provider.',
    author: 'DXOS',
  },
  contracts: [TextStats],
  runtime: Service.dxos({ main: './service.ts' }),
});
