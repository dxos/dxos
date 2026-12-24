//
// Copyright 2026 DXOS.org
//

/**
 * Transcription through a call, one story per source (`DirectTranscription` streams to a model without one):
 *
 * - `Live` transcribes the microphone through RealtimeKit on the preview EDGE.
 * - `File` transcribes a hosted (or uploaded) audio file through RealtimeKit on the preview EDGE as it plays.
 *
 * `Live` and `File` bind their identity to a `test+*@dxos.org` account before enabling their controls, since
 * calls-service serves account holders only, and stream into that identity's one-person transcription meeting; each
 * committed block becomes a message.
 */

import { type Meta, type StoryObj } from '@storybook/react-vite';
import * as Effect from 'effect/Effect';
import React, { type ChangeEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { log } from '@dxos/log';
import { type CommitFn, makeCorrectionStage } from '@dxos/pipeline-transcription';
import { type TestAccountState, useTestAccount } from '@dxos/plugin-client/testing';
import { useJoinTranscription } from '@dxos/react-client';
import {
  type PipelinePhase,
  type TrackTranscriber,
  createRealtimeKitTranscriber,
  prepareRealtimeKit,
  useAudioFile,
  useRecordingPipeline,
} from '@dxos/react-ui-transcription';
import * as Banner from '@dxos/react-ui/Banner';
import * as Button from '@dxos/react-ui/Button';
import * as Tag from '@dxos/react-ui/Tag';
import { type ContentBlock } from '@dxos/types';

import { createStoryDecorators } from '#testing';

import { AUDIO_URL, TranscriptPanel, useStoryMessages } from './TranscriptPanel.tsx';

const EDGE_URL = 'https://preview.dxos.network/';
const HUB_URL = new URL('hub/', EDGE_URL).href;

/** Appends one message per committed block, keyed by block identity so a re-commit does not duplicate it. */
const useCommitMessages = (appendBlock: (block: ContentBlock.Transcript) => void): CommitFn => {
  const seen = useRef(new WeakSet<ContentBlock.Transcript>());
  return useCallback<CommitFn>(
    (write, window) =>
      Effect.sync(() => {
        for (const update of write.blockUpdates ?? []) {
          const block = window[update.index];
          if (!block || seen.current.has(block)) {
            continue;
          }
          seen.current.add(block);
          appendBlock({ ...block, text: update.corrected ?? block.text });
        }
      }),
    [appendBlock],
  );
};

/**
 * RealtimeKit for the session's track; absent until the client has an EDGE calls endpoint. Once the account is
 * `bound`, it prepares the call, so that Record waits only for the connection.
 */
const useRealtimeKitTranscriber = (
  bound: boolean,
): { transcriber?: TrackTranscriber; connected: boolean; setConnected: (connected: boolean) => void } => {
  const join = useJoinTranscription();
  const [connected, setConnected] = useState(false);
  useEffect(() => {
    if (join && bound) {
      // A failure here is reported when the session itself fails to open.
      void prepareRealtimeKit(join).catch((err) => log.catch(err));
    }
  }, [join, bound]);
  const transcriber = useMemo<TrackTranscriber | undefined>(
    () => join && ((track) => createRealtimeKitTranscriber({ audioStreamTrack: track, join })),
    [join],
  );
  return { transcriber, connected, setConnected };
};

const useStages = () => useMemo(() => [makeCorrectionStage()], []);

/**
 * Turns the control off when the pipeline falls from recording straight back to idle, which it does only when its
 * session fails to open (a stop drains first), so the control offers a retry rather than a dead Stop.
 */
const useResetOnFailure = (phase: PipelinePhase, setActive: (active: boolean) => void) => {
  const previous = useRef(phase);
  useEffect(() => {
    if (previous.current === 'recording' && phase === 'idle') {
      setActive(false);
    }
    previous.current = phase;
  }, [phase, setActive]);
};

/** Why the story's controls cannot work, if they cannot: a failed account binding needs a reload to retry. */
const accountError = (account: TestAccountState): string | undefined =>
  account instanceof Error ? `Account binding failed (${account.message}); reload to retry.` : undefined;

const InCallBanner = () => (
  <Banner.Root valence='info' icon='ph--phone-call--regular'>
    <Banner.Title>Transcribing in a call</Banner.Title>
    <Banner.Body>
      Audio is sent to a one-person Cloudflare RealtimeKit call, and the text comes from that call's transcription.
    </Banner.Body>
  </Banner.Root>
);

type CallStatusProps = { phase: PipelinePhase; connected: boolean };

/** Whether the call is up, and how long it took from the start of the recording. */
const CallStatus = ({ phase, connected }: CallStatusProps) => {
  const active = phase !== 'idle';
  const startedRef = useRef(0);
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    if (active) {
      startedRef.current = performance.now();
      setElapsed(0);
    }
  }, [active]);
  useEffect(() => {
    if (!active || connected) {
      return;
    }
    const update = () => setElapsed(performance.now() - startedRef.current);
    const timer = setInterval(update, 100);
    return () => {
      clearInterval(timer);
      update();
    };
  }, [active, connected]);

  const seconds = `${(elapsed / 1_000).toFixed(1)} s`;
  if (!active) {
    return <Tag.Tag hue='neutral'>No call</Tag.Tag>;
  }
  return connected ? (
    <Tag.Tag hue='green'>In call · connected in {seconds}</Tag.Tag>
  ) : (
    <Tag.Tag hue='amber'>Connecting call · {seconds} · audio is kept</Tag.Tag>
  );
};

const LiveStory = () => {
  const account = useTestAccount(HUB_URL);
  const [recording, setRecording] = useState(false);
  const [track, setTrack] = useState<MediaStreamTrack>();
  const [micError, setMicError] = useState<string>();
  // A permission prompt can outlive the story; a track granted after unmount is stopped at once.
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const { model, appendBlock, showPartial } = useStoryMessages();
  const commit = useCommitMessages(appendBlock);
  const { transcriber, connected, setConnected } = useRealtimeKitTranscriber(account === 'bound');
  const { phase } = useRecordingPipeline({
    transcriber,
    segmentSentences: true,
    active: recording,
    track,
    stages: useStages(),
    commit,
    onPartial: showPartial,
    onConnectedChange: setConnected,
  });
  useResetOnFailure(phase, setRecording);

  // The track outlives Stop until the pipeline has drained, so the last words still reach the transcriber.
  useEffect(() => {
    if (!recording && phase === 'idle') {
      setTrack(undefined);
    }
  }, [recording, phase]);
  useEffect(() => () => track?.stop(), [track]);

  const handleToggle = useCallback(async () => {
    if (recording) {
      setRecording(false);
      return;
    }

    // Acquired here, not by the pipeline, so a refused microphone is reported instead of a Stop that records nothing.
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!mounted.current) {
        stream.getTracks().forEach((granted) => granted.stop());
        return;
      }
      setMicError(undefined);
      setTrack(stream.getAudioTracks()[0]);
      setRecording(true);
    } catch (error) {
      setMicError(`Microphone unavailable (${error instanceof Error ? error.message : String(error)}).`);
    }
  }, [recording]);

  return (
    <TranscriptPanel model={model} error={accountError(account) ?? micError} banner={<InCallBanner />}>
      <Button.Root
        iconOnly
        // A new session waits for the previous one to drain, which would otherwise end the new one's pipeline.
        disabled={!transcriber || account !== 'bound' || phase === 'draining'}
        icon={recording ? 'ph--stop--regular' : 'ph--microphone--regular'}
        label={recording ? 'Stop' : 'Record'}
        onClick={handleToggle}
      />
      <CallStatus phase={phase} connected={connected} />
    </TranscriptPanel>
  );
};

const FileStory = () => {
  const account = useTestAccount(HUB_URL);
  const [playing, setPlaying] = useState(false);
  const [uploadedUrl, setUploadedUrl] = useState<string>();
  useEffect(() => {
    return () => {
      if (uploadedUrl) {
        URL.revokeObjectURL(uploadedUrl);
      }
    };
  }, [uploadedUrl]);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const handleFileChange = useCallback((event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      setPlaying(false);
      setUploadedUrl(URL.createObjectURL(file));
    }
    // Reset so the same file can be picked again.
    event.target.value = '';
  }, []);

  const { audio, stream, track, error: loadError } = useAudioFile(uploadedUrl ?? AUDIO_URL);
  useEffect(() => {
    if (loadError) {
      setPlaying(false);
    }
  }, [loadError]);

  // The decoded stream also feeds an <audio> element, so the file is heard while it is transcribed.
  const audioRef = useRef<HTMLAudioElement>(null);
  useEffect(() => {
    if (audioRef.current && stream) {
      audioRef.current.srcObject = stream;
    }
  }, [stream]);
  useEffect(() => {
    if (!audio) {
      return;
    }
    if (playing) {
      void audio.play();
    } else {
      audio.pause();
    }
  }, [audio, playing]);

  const { model, appendBlock, showPartial } = useStoryMessages();
  const commit = useCommitMessages(appendBlock);
  const { transcriber, connected, setConnected } = useRealtimeKitTranscriber(account === 'bound');
  const { phase } = useRecordingPipeline({
    transcriber,
    segmentSentences: true,
    active: playing,
    track,
    stages: useStages(),
    commit,
    onPartial: showPartial,
    onConnectedChange: setConnected,
  });
  useResetOnFailure(phase, setPlaying);

  return (
    <>
      <audio ref={audioRef} autoPlay />
      <TranscriptPanel
        model={model}
        error={accountError(account) ?? (loadError && `Audio file failed to load (${loadError.message}).`)}
        banner={<InCallBanner />}
      >
        <Button.Root
          iconOnly
          // Not gated on the stream: until a user gesture, the browser holds the file's audio context suspended, and
          // this click is that gesture; playback and transcription start once the stream arrives.
          disabled={!transcriber || account !== 'bound' || phase === 'draining' || !!loadError}
          icon={playing ? 'ph--pause--regular' : 'ph--play--regular'}
          label={playing ? 'Pause' : 'Play'}
          onClick={() => setPlaying((value) => !value)}
        />
        <input ref={fileInputRef} type='file' accept='audio/*' className='hidden' onChange={handleFileChange} />
        <Button.Root
          iconOnly
          icon='ph--upload--regular'
          label='Upload audio'
          onClick={() => fileInputRef.current?.click()}
        />
        <CallStatus phase={phase} connected={connected} />
      </TranscriptPanel>
    </>
  );
};

const meta = {
  title: 'plugins/plugin-transcription/stories/TranscriptionInCall',
  decorators: createStoryDecorators(),
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

// Live and File bind a preview Hub account on every render, which CI's smoke run must not do.
export const Live: Story = {
  render: () => <LiveStory />,
  parameters: { edgeUrl: EDGE_URL },
  tags: ['!test'],
};

export const File: Story = {
  render: () => <FileStory />,
  parameters: { edgeUrl: EDGE_URL },
  tags: ['!test'],
};
