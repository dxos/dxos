//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';

import * as ModuleContainer from '@dxos/storybook-testing/ModuleContainer';
import * as StoryHarness from '@dxos/storybook-testing/StoryHarness';

import { ServiceMeshProvider, StoryRole } from '../modules/index.ts';
import { Translation } from '../testing/index.ts';
import { surfacesPlugin } from '../testing/story-config.ts';

/**
 * Two hosts of one service runtime — local, and a remote one that models EDGE — joined by rpc. The
 * local host's gateway resolver reaches its own services by reference and the remote host's
 * contracts over rpc; its detector runs locally on the remote AI.
 */
const meta: Meta<typeof ModuleContainer.Root> = {
  title: 'stories/stories-compute/ServiceMesh',
  render: ModuleContainer.Root,
  parameters: {
    layout: 'fullscreen',
    controls: { disable: true },
  },
  args: {
    layout: [[StoryRole.TranslateControl], [StoryRole.LocalServices], [StoryRole.RemoteServices]],
    columns: '24rem_1fr_1fr',
  },
};

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {
  decorators: StoryHarness.decorators({
    plugins: [surfacesPlugin()],
    types: [Translation],
    Wrapper: ServiceMeshProvider,
  }),
};
