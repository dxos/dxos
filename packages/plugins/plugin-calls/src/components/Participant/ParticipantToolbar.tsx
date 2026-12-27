//
// Copyright 2026 DXOS.org
//

import React from 'react';

import { ActionToolbar, MenuBuilder, useMenuBuilder } from '@dxos/react-ui-menu';

import { CallsNamespace } from '../../namespace.ts';

export type ParticipantToolbarProps = {
  onGoTo: () => void;
  onFollow: () => void;
};

// TODO(wittjosiah): Let other plugins add items, as `CallMenu` does for the call's toolbar.
/** Go to where a participant is in the call's space, or follow them. */
export const ParticipantToolbar = ({ onGoTo, onFollow }: ParticipantToolbarProps) => {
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
          onGoTo,
        )
        .action(
          'follow',
          {
            label: ['follow-participant.label', { ns: CallsNamespace.key }],
            icon: 'ph--eye--regular',
            testId: 'call.participant.follow',
          },
          onFollow,
        )
        .build(),
    [onGoTo, onFollow],
  );

  // A solid surface, as the tile's pin button has, so the icons read over any video.
  return <ActionToolbar {...menu} alwaysActive classNames='rounded-sm bg-modal-surface shadow-md' />;
};
