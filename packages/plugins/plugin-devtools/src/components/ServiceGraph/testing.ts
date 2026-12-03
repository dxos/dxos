//
// Copyright 2026 DXOS.org
//

import type * as ServiceBroker from '@dxos/compute/ServiceBroker';

const service = (
  info: Pick<ServiceBroker.ServiceInfo, 'id' | 'key' | 'host' | 'requires'> & Partial<ServiceBroker.ServiceInfo>,
): ServiceBroker.ServiceInfo => ({
  lifecycle: 'application',
  kind: 'tag',
  methods: [],
  properties: [],
  events: [],
  built: true,
  served: false,
  calls: 0,
  ...info,
});

/** A local host binding to an EDGE host: local, host-supplied, remote and missing requirements. */
export const SERVICES: ServiceBroker.ServiceInfo[] = [
  service({
    id: 'system/process-manager',
    key: '@dxos/compute-runtime/ProcessManagerService',
    host: 'local',
    requires: [
      { key: 'effect/persistence/KeyValueStore', binding: 'host' },
      { key: '@dxos/functions/ServiceBroker', binding: 'host' },
    ],
  }),
  service({
    id: 'system/trigger-dispatcher',
    key: '@dxos/compute-runtime/TriggerDispatcher',
    host: 'local',
    requires: [
      { key: '@dxos/compute-runtime/ProcessManagerService', binding: 'local' },
      { key: '@dxos/echo/Database/Service', binding: 'host' },
    ],
  }),
  service({
    id: 'local/detector',
    key: 'org.dxos.stories.detector',
    host: 'local',
    kind: 'contract',
    version: '0.1.0',
    methods: ['detect'],
    requires: [{ key: 'org.dxos.stories.translator', binding: 'remote' }],
    calls: 3,
  }),
  service({
    id: 'local/history',
    key: 'org.dxos.stories.history',
    host: 'local',
    requires: [{ key: '@dxos/echo/Feed/Service', binding: 'missing' }],
    built: false,
  }),
  service({
    id: 'edge/ai-translator',
    key: 'org.dxos.stories.translator',
    host: 'edge',
    kind: 'contract',
    version: '0.1.0',
    methods: ['translate', 'languages'],
    requires: [{ key: 'org.dxos.platform.ai', binding: 'local' }],
    served: true,
    calls: 1,
  }),
];
