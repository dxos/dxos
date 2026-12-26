//
// Copyright 2024 DXOS.org
//

import React, { type FC, useEffect, useRef } from 'react';

import { log } from '@dxos/log';

export type AudioStreamProps = {
  tracks: MediaStreamTrack[];
};

/**
 * Plays every track, each through an element of its own: of a stream whose tracks do not come from a peer connection
 * (a simulated participant's is Web Audio's), Chromium renders only the first audio track.
 */
export const AudioStream: FC<AudioStreamProps> = ({ tracks }) => (
  <>
    {tracks.map((track) => (
      <AudioTrack key={track.id} track={track} />
    ))}
  </>
);

const AudioTrack = ({ track }: { track: MediaStreamTrack }) => {
  const ref = useRef<HTMLAudioElement>(null);

  useEffect(() => {
    const audio = ref.current;
    if (!audio) {
      return;
    }
    // Safari does not start a stream on `autoPlay` alone; Chrome rejects a `play()` made before the element can play.
    const play = () => void audio.play().catch((error) => log.warn('call audio did not start', { error }));
    audio.addEventListener('canplay', play, { once: true });
    audio.srcObject = new MediaStream([track]);
    return () => {
      audio.removeEventListener('canplay', play);
      audio.srcObject = null;
    };
  }, [track]);

  return <audio ref={ref} autoPlay data-testid='calls.audio' />;
};
