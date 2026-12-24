//
// Copyright 2026 DXOS.org
//

/**
 * Transcription straight from a speech model, with no call: audio streams over a WebSocket to Workers AI, and the text
 * is shown exactly as the model sends it, updating in place until it is final.
 *
 * The toolbar shows the median delays so far: connecting, a word being spoken to its appearing, and an utterance
 * ending to its final text. The WebSocket goes through the Storybook dev server, which reads the Cloudflare token from
 * the environment or `.secrets/`, so these stories work only on a local Storybook.
 */

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React, { useCallback, useEffect, useRef, useState } from 'react';

import { log } from '@dxos/log';
import { Oscilloscope } from '@dxos/react-ui-audio';
import { useAudioFile } from '@dxos/react-ui-transcription';
import * as Button from '@dxos/react-ui/Button';
import { withLayout, withTheme } from '@dxos/react-ui/testing';
import * as Toolbar from '@dxos/react-ui/Toolbar';
import { type Message } from '@dxos/types';

import { translations } from '#translations';

import { DirectSession, type SessionStats, type SpeechModel } from './direct-session.ts';
import { AUDIO_URL, TranscriptPanel, makeMessage, useMessagesModel } from './TranscriptPanel.tsx';

const WAVE_RANGE: [number, number] = [64, 192];

const errorMessage = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** Runs a session per start, turning its text into messages: the last one is replaced until its text is final. */
const useDirectTranscription = (speechModel: SpeechModel) => {
  const [messages, setMessages] = useState<Message.Message[]>([]);
  const [track, setTrack] = useState<MediaStreamTrack>();
  const [stats, setStats] = useState<SessionStats>({});
  const [error, setError] = useState<string>();
  const sessionRef = useRef<DirectSession>(undefined);
  const currentRef = useRef<Message.Message>(undefined);

  const stop = useCallback(async () => {
    setTrack(undefined);
    await sessionRef.current?.stop();
    sessionRef.current = undefined;
  }, []);

  const start = useCallback(
    async (track: MediaStreamTrack) => {
      setError(undefined);
      setStats({});
      setTrack(track);
      const fail = (message: string) => {
        setError(message);
        void stop();
      };
      const session = new DirectSession(speechModel, {
        onText: (text, final) => {
          const previous = currentRef.current;
          const started = previous?.created ?? new Date().toISOString();
          const message = makeMessage({ _tag: 'transcript', started, text }, previous?.id);
          currentRef.current = final ? undefined : message;
          setMessages((messages) => [...(previous ? messages.slice(0, -1) : messages), message]);
        },
        onStats: setStats,
        onError: fail,
      });
      sessionRef.current = session;
      await session.start(track).catch((error) => {
        log.catch(error);
        fail(errorMessage(error));
      });
    },
    [speechModel, stop],
  );

  useEffect(() => () => void sessionRef.current?.stop(), []);

  return { model: useMessagesModel(messages), track, stats, error, start, stop };
};

/** The track's waveform, from an audio graph of its own, since the oscilloscope disconnects its source when done. */
const TrackWaveform = ({ track }: { track?: MediaStreamTrack }) => {
  const [source, setSource] = useState<AudioNode>();
  useEffect(() => {
    if (!track) {
      return;
    }
    const context = new AudioContext();
    setSource(context.createMediaStreamSource(new MediaStream([track])));
    return () => {
      setSource(undefined);
      void context.close();
    };
  }, [track]);

  // Speech fills only the middle of the full 0–255 range, so half of it is shown.
  return <Oscilloscope classNames='h-8 flex-1' mode='waveform' range={WAVE_RANGE} active={!!source} source={source} />;
};

const formatStats = ({ connect, word, final }: SessionStats) =>
  [
    ['connect', connect],
    ['word', word],
    ['final', final],
  ]
    .map(([label, value]) => `${label} ${typeof value === 'number' ? `${Math.round(value)} ms` : '–'}`)
    .join(' · ');

type StoryArgs = { speechModel: SpeechModel };

const MicrophoneStory = ({ speechModel }: StoryArgs) => {
  const { model, track, stats, error, start, stop } = useDirectTranscription(speechModel);
  const [micError, setMicError] = useState<string>();
  // The story owns the microphone: it is released when recording stops or the story goes away.
  useEffect(() => () => track?.stop(), [track]);

  const handleToggle = useCallback(async () => {
    if (track) {
      await stop();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      setMicError(undefined);
      await start(stream.getAudioTracks()[0]);
    } catch (error) {
      setMicError(`Microphone unavailable (${errorMessage(error)}).`);
    }
  }, [track, start, stop]);

  return (
    <TranscriptPanel model={model} error={error ?? micError}>
      <Button.Root
        iconOnly
        icon={track ? 'ph--stop--regular' : 'ph--microphone--regular'}
        label={track ? 'Stop' : 'Record'}
        onClick={handleToggle}
      />
      <TrackWaveform track={track} />
      <Toolbar.Text>{formatStats(stats)}</Toolbar.Text>
    </TranscriptPanel>
  );
};

const FileStory = ({ speechModel }: StoryArgs) => {
  const { audio, stream, track: fileTrack, error: loadError } = useAudioFile(AUDIO_URL);
  const { model, track, stats, error, start, stop } = useDirectTranscription(speechModel);

  // The decoded stream also feeds an <audio> element, so the file is heard while it is transcribed.
  const audioRef = useRef<HTMLAudioElement>(null);
  useEffect(() => {
    if (audioRef.current && stream) {
      audioRef.current.srcObject = stream;
    }
  }, [stream]);

  // A failed session stops itself, and the file with it.
  useEffect(() => {
    if (!track) {
      audio?.pause();
    }
  }, [audio, track]);
  useEffect(() => {
    const handleEnded = () => void stop();
    audio?.addEventListener('ended', handleEnded);
    return () => audio?.removeEventListener('ended', handleEnded);
  }, [audio, stop]);

  const handleToggle = useCallback(async () => {
    if (track) {
      await stop();
    } else if (audio && fileTrack) {
      void audio.play();
      await start(fileTrack);
    }
  }, [audio, fileTrack, track, start, stop]);

  return (
    <>
      <audio ref={audioRef} autoPlay />
      <TranscriptPanel
        model={model}
        error={error ?? (loadError && `Audio file failed to load (${loadError.message}).`)}
      >
        <Button.Root
          iconOnly
          disabled={!fileTrack}
          icon={track ? 'ph--pause--regular' : 'ph--play--regular'}
          label={track ? 'Pause' : 'Play'}
          onClick={handleToggle}
        />
        <TrackWaveform track={track} />
        <Toolbar.Text>{formatStats(stats)}</Toolbar.Text>
      </TranscriptPanel>
    </>
  );
};

const meta = {
  title: 'plugins/plugin-transcription/stories/DirectTranscription',
  render: MicrophoneStory,
  decorators: [withLayout({ layout: 'column' }), withTheme()],
  parameters: { translations },
} satisfies Meta<typeof MicrophoneStory>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Nova3: Story = {
  args: { speechModel: 'nova-3' },
};

export const Flux: Story = {
  args: { speechModel: 'flux' },
};

// The file stories fetch their audio on render, which CI's smoke run must not do.
export const Nova3File: Story = {
  args: { speechModel: 'nova-3' },
  render: FileStory,
  tags: ['!test'],
};

export const FluxFile: Story = {
  args: { speechModel: 'flux' },
  render: FileStory,
  tags: ['!test'],
};
