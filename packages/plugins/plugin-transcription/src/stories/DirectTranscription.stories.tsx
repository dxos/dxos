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
import { AudioTimeline } from '@dxos/react-ui-audio';
import { useAudioFile } from '@dxos/react-ui-transcription';
import * as Button from '@dxos/react-ui/Button';
import * as Select from '@dxos/react-ui/Select';
import { withLayout, withTheme } from '@dxos/react-ui/testing';
import * as Toolbar from '@dxos/react-ui/Toolbar';
import { type Message } from '@dxos/types';

import { translations } from '#translations';

import { DirectSession, type SessionStats, SPEECH_MODELS, type SpeechModel } from './direct-session.ts';
import { AUDIO_URL, TranscriptPanel, makeMessage, useMessagesModel } from './TranscriptPanel.tsx';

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

const formatStats = ({ connect, word, final }: SessionStats) =>
  [
    ['connect', connect],
    ['word', word],
    ['final', final],
  ]
    .map(([label, value]) => `${label} ${typeof value === 'number' ? `${Math.round(value)} ms` : '–'}`)
    .join(' · ');

const MODEL_LABELS: Record<SpeechModel, string> = { 'flux': 'Flux', 'nova-3': 'Nova-3' };

const MODEL_ITEMS = SPEECH_MODELS.map((value) => ({ value, label: MODEL_LABELS[value] }));

type TranscriptionControlsProps = {
  speechModel: SpeechModel;
  onSpeechModelChange: (speechModel: SpeechModel) => void;
  track?: MediaStreamTrack;
  stats: SessionStats;
};

/** The model, which is fixed while a session runs, the audio heard so far, and the session's delays. */
const TranscriptionControls = ({ speechModel, onSpeechModelChange, track, stats }: TranscriptionControlsProps) => (
  <>
    <Select.Root
      items={MODEL_ITEMS}
      value={[speechModel]}
      disabled={!!track}
      onValueChange={({ value: [value] }) => {
        const next = SPEECH_MODELS.find((model) => model === value);
        if (next) {
          onSpeechModelChange(next);
        }
      }}
    >
      <Select.Trigger aria-label='Model' />
      <Select.Content>
        {MODEL_ITEMS.map((item) => (
          <Select.Item key={item.value} item={item} />
        ))}
      </Select.Content>
    </Select.Root>
    <AudioTimeline classNames='h-8 flex-1' track={track} />
    <Toolbar.Text classNames='flex-none'>{formatStats(stats)}</Toolbar.Text>
  </>
);

const LiveStory = () => {
  const [speechModel, setSpeechModel] = useState<SpeechModel>('flux');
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
      <TranscriptionControls
        speechModel={speechModel}
        onSpeechModelChange={setSpeechModel}
        track={track}
        stats={stats}
      />
    </TranscriptPanel>
  );
};

const FileStory = () => {
  const [speechModel, setSpeechModel] = useState<SpeechModel>('flux');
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
        <TranscriptionControls
          speechModel={speechModel}
          onSpeechModelChange={setSpeechModel}
          track={track}
          stats={stats}
        />
      </TranscriptPanel>
    </>
  );
};

const meta = {
  title: 'plugins/plugin-transcription/stories/DirectTranscription',
  decorators: [withLayout({ layout: 'column' }), withTheme()],
  parameters: { translations },
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

export const Live: Story = {
  render: () => <LiveStory />,
};

// Fetches its audio on render, which CI's smoke run must not do.
export const File: Story = {
  render: () => <FileStory />,
  tags: ['!test'],
};
