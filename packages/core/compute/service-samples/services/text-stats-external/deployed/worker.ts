//
// Copyright 2026 DXOS.org
//

import * as ServiceHttp from '@dxos/service-framework/ServiceHttp';

import { countText } from '../../../src/contract.ts';

/** The author's own worker: it answers the external wire, `POST /<contract>/<method>`, with any router it likes. */
export default {
  fetch: ServiceHttp.handler({
    'org.dxos.contract.textStats': {
      count: ({ text }: { text: string }) => countText(text, 'external'),
    },
  }),
};
