//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React, { useEffect, useState } from 'react';

import * as Button from '@dxos/react-ui/Button';
import { withLayout, withTheme } from '@dxos/react-ui/testing';
import * as Toolbar from '@dxos/react-ui/Toolbar';

import { AudioTimeline } from './AudioTimeline.tsx';

const DefaultStory = () => {
  const [track, setTrack] = useState<MediaStreamTrack>();
  useEffect(() => () => track?.stop(), [track]);

  const handleToggle = async () => {
    if (track) {
      setTrack(undefined);
    } else {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      setTrack(stream.getAudioTracks()[0]);
    }
  };

  return (
    <Toolbar.Root>
      <AudioTimeline classNames='h-8 flex-1' track={track} />
      <Button.Root
        iconOnly
        icon={track ? 'ph--stop--regular' : 'ph--microphone--regular'}
        label={track ? 'Stop' : 'Record'}
        onClick={handleToggle}
      />
    </Toolbar.Root>
  );
};

const meta = {
  title: 'ui/react-ui-audio/AudioTimeline',
  component: AudioTimeline,
  render: DefaultStory,
  decorators: [withLayout({ layout: 'column' }), withTheme()],
} satisfies Meta<typeof AudioTimeline>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};
