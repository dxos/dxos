//
// Copyright 2026 DXOS.org
//

import React from 'react';

import { type ActionGraphProps, ActionToolbar, MenuBuilder, useMenuBuilder } from '@dxos/react-ui-menu';

import { useDesk } from './DeskProvider.tsx';

/** The demo's controls: send one email, let the generators send, publish the Authority's notice, start over. */
export const DeskToolbar = ({ title }: { title: string }) => {
  const { remaining, playing, published, error, sendNext, setPlaying, publish, reset } = useDesk();
  const menu = useMenuBuilder(
    (): ActionGraphProps =>
      MenuBuilder.make()
        .text('title', { label: error ?? title })
        .action(
          'send',
          {
            label: `Send next message (${remaining} left)`,
            icon: 'ph--skip-forward--regular',
            disabled: remaining === 0 || playing,
            disposition: 'toolbar',
            testId: 'desk.send',
          },
          sendNext,
        )
        .action(
          'play',
          {
            label: playing ? 'Pause the generators' : 'Start the generators',
            icon: playing ? 'ph--pause--regular' : 'ph--play--regular',
            disabled: remaining === 0,
            disposition: 'toolbar',
            testId: 'desk.play',
          },
          () => setPlaying(!playing),
        )
        .action(
          'publish',
          {
            label: 'Publish the new rule',
            icon: 'ph--megaphone--regular',
            disabled: published,
            disposition: 'toolbar',
            testId: 'desk.publish',
          },
          publish,
        )
        .action(
          'reset',
          {
            label: 'Reset',
            icon: 'ph--arrow-counter-clockwise--regular',
            disposition: 'toolbar',
            testId: 'desk.reset',
          },
          reset,
        )
        .build(),
    [title, remaining, playing, published, error, sendNext, setPlaying, publish, reset],
  );
  return <ActionToolbar {...menu} alwaysActive />;
};
