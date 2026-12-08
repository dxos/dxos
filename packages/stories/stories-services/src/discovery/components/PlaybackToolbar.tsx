//
// Copyright 2026 DXOS.org
//

import React from 'react';

import * as Button from '@dxos/react-ui/Button';
import * as Toolbar from '@dxos/react-ui/Toolbar';

import { type ReplayStatus } from '../source.ts';

const SPEEDS = [1, 2, 4] as const;

export type PlaybackToolbarProps = {
  status: ReplayStatus;
  onPlay: () => void;
  onPause: () => void;
  onStep: () => void;
  onRestart: () => void;
  onSpeed: (speed: number) => void;
};

/** Play, pause, step, restart and speed for a replayed session. */
export const PlaybackToolbar = ({ status, onPlay, onPause, onStep, onRestart, onSpeed }: PlaybackToolbarProps) => {
  const done = status.cursor >= status.total;
  const nextSpeed = SPEEDS[(SPEEDS.findIndex((speed) => speed === status.speed) + 1) % SPEEDS.length];
  return (
    <Toolbar.Root data-testid='playback'>
      <Button.Root
        iconOnly
        icon='ph--arrow-counter-clockwise--regular'
        label='Restart'
        onClick={onRestart}
        data-testid='playback-restart'
      />
      <Button.Root
        iconOnly
        icon={status.playing ? 'ph--pause--regular' : 'ph--play--regular'}
        label={status.playing ? 'Pause' : 'Play'}
        onClick={status.playing ? onPause : onPlay}
        data-testid='playback-toggle'
      />
      <Button.Root
        iconOnly
        icon='ph--skip-forward--regular'
        label='Step'
        disabled={done}
        onClick={onStep}
        data-testid='playback-step'
      />
      <Button.Root label={`${status.speed}×`} onClick={() => onSpeed(nextSpeed)} data-testid='playback-speed' />
      <Toolbar.Text data-testid='playback-position'>
        {status.cursor} / {status.total}
      </Toolbar.Text>
    </Toolbar.Root>
  );
};
