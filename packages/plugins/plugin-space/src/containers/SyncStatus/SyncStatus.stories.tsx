//
// Copyright 2023 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';

import { SpaceId } from '@dxos/keys';
import { buf } from '@dxos/protocols/buf';
import {
  type EdgeStatus,
  EdgeStatus_ConnectionState,
  EdgeStatusSchema,
} from '@dxos/protocols/buf/dxos/client/services_pb';
import { type PeerSyncState, type SpaceSyncStateMap } from '@dxos/react-client/echo';
import { withClientProvider } from '@dxos/react-client/testing';
import { withTheme } from '@dxos/react-ui/testing';

import { STALLED_TIMEOUT } from '#hooks';
import { translations } from '#translations';

import { SyncStatusIndicator } from './SyncStatus.tsx';

const createEdgeStatus = (props: Partial<EdgeStatus> = {}): EdgeStatus =>
  buf.create(EdgeStatusSchema, {
    state: EdgeStatus_ConnectionState.CONNECTED,
    rtt: 32,
    uptime: 60_000,
    rateBytesUp: 0,
    rateBytesDown: 0,
    messagesSent: 128,
    messagesReceived: 256,
    ...props,
  });

const createSyncState = (props: Partial<PeerSyncState> = {}): SpaceSyncStateMap => ({
  [SpaceId.random()]: {
    missingOnLocal: 0,
    missingOnRemote: 0,
    localDocumentCount: 100,
    remoteDocumentCount: 100,
    differentDocuments: 0,
    totalDocumentCount: 100,
    unsyncedDocumentCount: 0,
    ...props,
  },
});

const meta = {
  title: 'plugins/plugin-space/containers/SyncStatusIndicator',
  component: SyncStatusIndicator,
  decorators: [withTheme(), withClientProvider({ createIdentity: true })],
  parameters: {
    layout: 'centered',
    translations,
  },
} satisfies Meta<typeof SyncStatusIndicator>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: {
    state: createSyncState(),
    save: 'saved',
    edgeStatus: createEdgeStatus(),
  },
};

export const Saving: Story = {
  args: {
    state: {},
    save: 'saving',
    edgeStatus: createEdgeStatus(),
  },
};

/** A change could not be handed to the worker: outranks every replication state. */
export const SaveFailed: Story = {
  args: {
    state: createSyncState(),
    save: 'failing',
    edgeStatus: createEdgeStatus(),
  },
};

/** Changes that exist only in this page, listed by space in the popover. */
export const OfflineUnsaved: Story = {
  args: {
    state: {},
    save: 'failing',
    unsaved: [
      { spaceId: SpaceId.random(), objects: 3 },
      { spaceId: SpaceId.random(), objects: 1 },
    ],
    edgeStatus: createEdgeStatus({ state: EdgeStatus_ConnectionState.NOT_CONNECTED }),
  },
  play: async ({ canvasElement }) => {
    // The story's providers start first, which can take longer than the default second on a slow runner.
    await userEvent.click(
      await within(canvasElement).findByRole('button', { name: 'Error saving changes.' }, { timeout: 10_000 }),
    );
    const body = within(canvasElement.ownerDocument.body);
    await expect(await body.findByText('3 objects with changes')).toBeVisible();
    await expect(await body.findByText('1 object with changes')).toBeVisible();
  },
};

export const Offline: Story = {
  args: {
    state: {},
    save: 'saved',
    edgeStatus: createEdgeStatus({ state: EdgeStatus_ConnectionState.NOT_CONNECTED }),
  },
};

export const Downloading: Story = {
  args: {
    state: createSyncState({ missingOnLocal: 20, unsyncedDocumentCount: 20 }),
    save: 'saved',
    edgeStatus: createEdgeStatus({ rateBytesDown: 4_096 }),
  },
};

/**
 * Outstanding documents with no bytes moving: switches to the warning icon after the stall timeout.
 */
export const Stalled: Story = {
  args: {
    state: createSyncState({ missingOnLocal: 20, unsyncedDocumentCount: 20 }),
    save: 'saved',
    edgeStatus: createEdgeStatus(),
  },
  // The stall is only reported once the timer elapses; wait for it so a capture never lands on the interim state.
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const indicator = await canvas.findByRole(
      'button',
      { name: 'Replication stalled' },
      { timeout: STALLED_TIMEOUT * 2 },
    );
    await expect(indicator).toBeVisible();
  },
};

/**
 * Outstanding documents with no connection.
 */
export const Disconnected: Story = {
  args: {
    state: createSyncState({ missingOnRemote: 20, unsyncedDocumentCount: 20 }),
    save: 'saved',
    edgeStatus: createEdgeStatus({ state: EdgeStatus_ConnectionState.NOT_CONNECTED }),
  },
};
