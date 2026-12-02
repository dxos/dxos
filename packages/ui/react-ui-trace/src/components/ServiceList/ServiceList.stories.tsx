//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';

import type * as ServiceBroker from '@dxos/compute/ServiceBroker';
import { withLayout, withTheme } from '@dxos/react-ui/testing';

import { ServiceList } from './ServiceList.tsx';

const services: ServiceBroker.ServiceInfo[] = [
  {
    id: 'system/process-manager',
    key: '@dxos/compute-runtime/ProcessManagerService',
    host: 'local',
    lifecycle: 'application',
    kind: 'tag',
    methods: [],
    properties: [],
    events: [],
    requires: [
      { key: 'effect/persistence/KeyValueStore', binding: 'host' },
      { key: '@dxos/functions/ServiceBroker', binding: 'host' },
    ],
    built: true,
    served: false,
    calls: 0,
  },
  {
    id: 'local/detector',
    key: 'org.dxos.stories.detector',
    host: 'local',
    lifecycle: 'application',
    kind: 'contract',
    version: '0.1.0',
    methods: ['detect'],
    properties: [],
    events: [],
    requires: [{ key: 'org.dxos.platform.ai', binding: 'remote' }],
    built: true,
    served: false,
    calls: 3,
  },
  {
    id: 'local/history',
    key: 'org.dxos.stories.history',
    host: 'local',
    lifecycle: 'application',
    kind: 'tag',
    methods: [],
    properties: [],
    events: [],
    requires: [{ key: '@dxos/echo/Database/Service', binding: 'missing' }],
    built: false,
    served: false,
    calls: 0,
  },
  {
    id: 'edge/ai-translator',
    key: 'org.dxos.stories.translator',
    host: 'edge',
    lifecycle: 'application',
    kind: 'contract',
    version: '0.1.0',
    methods: ['translate', 'languages'],
    properties: [],
    events: [],
    requires: [{ key: 'org.dxos.platform.ai', binding: 'local' }],
    built: true,
    served: true,
    calls: 1,
  },
];

const meta = {
  title: 'ui/react-ui-trace/ServiceList',
  component: ServiceList,
  decorators: [withTheme(), withLayout({ layout: 'column', classNames: 'w-(--dx-complementary-sidebar-size)' })],
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof ServiceList>;

export default meta;

type Story = StoryObj<typeof meta>;

/** A host's services and an upstream host's, each requirement tagged with where it is bound. */
export const Default: Story = {
  args: { hostId: 'local', services },
};
