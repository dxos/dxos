//
// Copyright 2026 DXOS.org
//

/**
 * `TextMock` shows the transcript's message list with no audio and no network: scripted sentences are appended one at
 * a time. `TranscriptionInCall` and `DirectTranscription` transcribe real audio.
 */

import { type Meta, type StoryObj } from '@storybook/react-vite';
import * as Effect from 'effect/Effect';
import * as Fiber from 'effect/Fiber';
import React, { useEffect, useRef, useState } from 'react';

import * as Button from '@dxos/react-ui/Button';

import { createStoryDecorators } from '#testing';

import { TranscriptPanel, makeMessage, useStoryMessages } from './TranscriptPanel.tsx';

const MOCK_SENTENCES = [
  'London is one of the busiest cities in Europe.',
  'Millions of people travel into the centre every day, most of them by underground train or by bus.',
  'The city has hundreds of parks and green spaces.',
  'You can hear more than three hundred languages on its streets.',
  'Many people say that variety is the best thing about living here.',
];

const MOCK_INTERVAL = '1500 millis';

const TextMockStory = () => {
  const [running, setRunning] = useState(false);
  const { model, appendMessage } = useStoryMessages();
  const next = useRef(0);
  useEffect(() => {
    if (!running) {
      return;
    }
    const fiber = Effect.runFork(
      Effect.sleep(MOCK_INTERVAL).pipe(
        Effect.flatMap(() =>
          Effect.sync(() => {
            // Not `next.current++`: the React Compiler turns a ref's post-increment into a pre-increment.
            const index = next.current;
            next.current = index + 1;
            const text = MOCK_SENTENCES[index % MOCK_SENTENCES.length];
            appendMessage(makeMessage({ _tag: 'transcript', started: new Date().toISOString(), text }));
          }),
        ),
        Effect.forever,
      ),
    );
    return () => {
      Effect.runFork(Fiber.interrupt(fiber));
    };
  }, [running, appendMessage]);

  return (
    <TranscriptPanel model={model}>
      <Button.Root
        iconOnly
        icon={running ? 'ph--pause--regular' : 'ph--play--regular'}
        label={running ? 'Pause' : 'Play'}
        onClick={() => setRunning((value) => !value)}
      />
    </TranscriptPanel>
  );
};

const meta = {
  title: 'plugins/plugin-transcription/stories/Transcription',
  decorators: createStoryDecorators(),
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

export const TextMock: Story = {
  render: () => <TextMockStory />,
};
