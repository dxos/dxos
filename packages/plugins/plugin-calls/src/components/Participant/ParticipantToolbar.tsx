//
// Copyright 2026 DXOS.org
//

import React from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import { type Key } from '@dxos/echo';
import * as SpaceOperation from '@dxos/plugin-space/SpaceOperation';
import { ActionToolbar, MenuBuilder, useMenuBuilder } from '@dxos/react-ui-menu';

import { CallsNamespace } from '../../namespace.ts';

export type ParticipantToolbarProps = {
  /** The space the call is in, where the participant's presence is read. */
  spaceId: Key.SpaceId;
  identityKey: string;
};

// TODO(wittjosiah): Let other plugins add items, as `CallMenu` does for the call's toolbar.
/** Go to where a participant is in the call's space, or follow them. */
export const ParticipantToolbar = ({ spaceId, identityKey }: ParticipantToolbarProps) => {
  const { invokePromise } = Hooks.useOperationInvoker();
  const menu = useMenuBuilder(
    () =>
      MenuBuilder.make()
        .action(
          'go-to',
          {
            label: ['go-to-participant.label', { ns: CallsNamespace.key }],
            icon: 'ph--arrow-right--regular',
            testId: 'call.participant.goTo',
          },
          () => void invokePromise(SpaceOperation.NavigateToPeer, { spaceId, identityKey }),
        )
        .action(
          'follow',
          {
            label: ['follow-participant.label', { ns: CallsNamespace.key }],
            icon: 'ph--eye--regular',
            testId: 'call.participant.follow',
          },
          () => void invokePromise(SpaceOperation.StartFollowingPeer, { spaceId, identityKey }),
        )
        .build(),
    [invokePromise, spaceId, identityKey],
  );

  return <ActionToolbar {...menu} alwaysActive classNames='rounded-sm bg-neutral-800/80' />;
};
