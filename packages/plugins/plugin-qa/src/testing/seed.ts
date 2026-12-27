//
// Copyright 2026 DXOS.org
//

import { type QaService } from '@dxos/qa';
import { makeMemoryClient, seedDemo, seedReports } from '@dxos/qa/testing';

import { FLOWS } from '../model/flow-index.ts';
import { type Flow } from '../model/flows.ts';

const reports = seedReports();

/** The seeded service, with a demo recorded after its last nightly run. */
export const seedClient: QaService.Reader = makeMemoryClient([...reports, seedDemo(reports)]);

/** The repository's flows, and one that the seeded test which fails says it runs. */
export const seedFlows: readonly Flow[] = [
  ...FLOWS,
  {
    id: 'org.dxos.plugin.inbox#QA-3',
    test: 'QA-3',
    title: 'Reply to a message',
    package: '@dxos/plugin-inbox',
    file: 'packages/plugins/plugin-inbox/PLUGIN.mdl',
    automated: ['composer-e2e:inbox.spec.ts#Inbox › sends a reply'],
  },
];
