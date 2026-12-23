//
// Copyright 2026 DXOS.org
//

import { useAtomValue } from '@effect/atom-react/Hooks';
import React from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import * as Surface from '@dxos/app-framework/Surface';
import * as AppSurface from '@dxos/app-toolkit/AppSurface';
import * as GraphPath from '@dxos/app-toolkit/GraphPath';
import * as ToolkitHooks from '@dxos/app-toolkit/Hooks';
import { Filter, Obj } from '@dxos/echo';
import * as CallsCapabilities from '@dxos/plugin-calls/CallsCapabilities';
import { type Space, useQuery } from '@dxos/react-client/echo';
import { AttendableContainer } from '@dxos/react-ui-attention';
import * as Panel from '@dxos/react-ui/Panel';
import * as Status from '@dxos/react-ui/Status';
import { Channel } from '@dxos/types';

/** The channel as Composer shows it: its chat, whose toolbar starts a call, and the call once this device has joined. */
export const ChannelModule = () => {
  const space = ToolkitHooks.useActiveSpace();
  return space ? <ChannelModuleContainer space={space} /> : null;
};

const ChannelModuleContainer = ({ space }: { space: Space }) => {
  const [channel] = useQuery(space.db, Filter.type(Channel.Channel));
  if (!channel) {
    return null;
  }

  const attendableId = GraphPath.getObjectPathFromObject(channel);
  return (
    <AttendableContainer id={attendableId} classNames='contents'>
      <Surface.Surface type={AppSurface.Article} data={{ subject: channel, attendableId }} limit={1} />
    </AttendableContainer>
  );
};

/** The chat beside the call, as plugin-thread's `channelChatCompanion` puts it in Composer: only while in the call. */
export const ChannelChatModule = () => {
  const space = ToolkitHooks.useActiveSpace();
  return space ? <ChannelChatModuleContainer space={space} /> : null;
};

const ChannelChatModuleContainer = ({ space }: { space: Space }) => {
  const [channel] = useQuery(space.db, Filter.type(Channel.Channel));
  const callManager = Hooks.useCapability(CallsCapabilities.Manager);
  const joined = useAtomValue(callManager.joinedAtom);
  const roomId = useAtomValue(callManager.roomIdAtom);
  if (!channel || !joined || roomId !== Obj.getURI(channel)) {
    return (
      <Panel.Root data-testid='channel.companion'>
        <Panel.Body>
          <Status.Empty>Start a call from the channel toolbar to move the chat here.</Status.Empty>
        </Panel.Body>
      </Panel.Root>
    );
  }

  return <Surface.Surface type={AppSurface.Article} data={{ subject: 'chat', companionTo: channel }} limit={1} />;
};
