//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import * as Effect from 'effect/Effect';
import React from 'react';
import { expect, userEvent, within } from 'storybook/test';

import * as Hooks from '@dxos/app-framework/Hooks';
import * as Surface from '@dxos/app-framework/Surface';
import { withPluginManager } from '@dxos/app-framework/testing';
import * as GraphPath from '@dxos/app-toolkit/GraphPath';
import * as LayoutOperation from '@dxos/app-toolkit/LayoutOperation';
import * as Agent from '@dxos/compute/Agent';
import * as AssistantPlugin from '@dxos/plugin-assistant/AssistantPlugin';
import { translations as assistantTranslations } from '@dxos/plugin-assistant/translations';
import { ClientPlugin, initializeIdentity } from '@dxos/plugin-client/testing';
import * as DebugSurface from '@dxos/plugin-debug/DebugSurface';
import * as CorePlugins from '@dxos/plugin-testing/CorePlugins';
import * as StorybookPlugin from '@dxos/plugin-testing/StorybookPlugin';
import { useSpaces } from '@dxos/react-client/echo';
import * as Button from '@dxos/react-ui/Button';
import * as Panel from '@dxos/react-ui/Panel';
import { withLayout, withTheme } from '@dxos/react-ui/testing';

import * as DevtoolsPlugin from '#meta';
import { translations } from '#translations';
import { Devtools } from '#types';

const nodeId = Devtools.getNodePath(Devtools.Agent.Sessions);

const pageData: DebugSurface.PageData = {
  attendableId: nodeId,
  nodeId,
  subject: Devtools.Agent.Sessions,
  properties: {},
  onNavigate: () => {},
};

/** The page as the debug panel mounts it, and a button that opens the space as the rail does. */
const DefaultStory = () => {
  const { invokePromise } = Hooks.useOperationInvoker();
  const [space] = useSpaces();
  const handleOpenSpace = () =>
    space && invokePromise(LayoutOperation.SwitchWorkspace, { subject: GraphPath.getSpacePath(space.id) });

  return (
    <Panel.Root>
      <Panel.Header>
        <Button.Root disabled={!space} onClick={handleOpenSpace}>
          Open space
        </Button.Root>
      </Panel.Header>
      <Panel.Body>
        <Surface.Surface type={DebugSurface.Page} data={pageData} limit={1} />
      </Panel.Body>
    </Panel.Root>
  );
};

const meta = {
  title: 'plugins/plugin-devtools/capabilities/AgentSessions',
  render: DefaultStory,
  decorators: [
    withTheme(),
    withLayout({ layout: 'fullscreen' }),
    withPluginManager({
      plugins: [
        ...CorePlugins.make(),
        // Opens on a workspace that is not a space, as the plugin registry is.
        StorybookPlugin.make({ initialState: { workspace: 'root/dxos:registry' } }),
        ClientPlugin.make({
          types: [Agent.Agent, Agent.Session],
          onClientInitialized: ({ client }) => Effect.asVoid(initializeIdentity(client)),
        }),
        AssistantPlugin.make(),
        DevtoolsPlugin.make(),
      ],
    }),
  ],
  parameters: {
    layout: 'fullscreen',
    translations: [...translations, ...assistantTranslations],
  },
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

/** Without an active space the page asks for one, and shows the inspector once a space is open. */
export const TestNoActiveSpace: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText('Open a space to see it here', {}, { timeout: 6_000 })).toBeVisible();
    await expect(canvas.queryByTestId('assistant.inspector')).toBeNull();

    await userEvent.click(canvas.getByRole('button', { name: 'Open space' }));
    const inspector = await canvas.findByTestId('assistant.inspector', {}, { timeout: 6_000 });
    await expect(inspector).toBeVisible();
    await expect(inspector.getBoundingClientRect().height).toBeGreaterThan(100);
    await expect(canvas.queryByText('Open a space to see it here')).toBeNull();
  },
};
