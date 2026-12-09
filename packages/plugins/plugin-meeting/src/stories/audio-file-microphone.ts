//
// Copyright 2026 DXOS.org
//

/** A short recorded stand-up update, so a story produces speech without a person at the microphone. */
export const SAMPLE_AUDIO_URL = new URL('./assets/standup.m4a', import.meta.url).href;

const AUDIO_FILE_DEVICE = {
  deviceId: 'audio-file',
  groupId: 'audio-file',
  kind: 'audioinput',
  label: 'Audio file',
} as const;

/**
 * Makes the browser's microphone an audio file: the file is decoded with Web Audio and each capture gets the track of
 * a `MediaStreamAudioDestinationNode` playing it from the start. plugin-calls publishes that track through RealtimeKit's
 * `enableAudio(customTrack)`, so RealtimeKit transcribes the file as the participant's speech. Cameras are untouched.
 * `restore` puts the real microphone back.
 */
export const audioFileMicrophone = async (url: string): Promise<{ restore: () => void }> => {
  const context = new AudioContext();
  const response = await fetch(url);
  const buffer = await context.decodeAudioData(await response.arrayBuffer());
  const mediaDevices = navigator.mediaDevices;
  const { getUserMedia, enumerateDevices } = mediaDevices;
  let source: AudioBufferSourceNode | undefined;

  // plugin-calls captures the first `audioinput` it enumerates.
  mediaDevices.enumerateDevices = async () => [
    { ...AUDIO_FILE_DEVICE, toJSON: () => AUDIO_FILE_DEVICE },
    ...(await enumerateDevices.call(mediaDevices)).filter((device) => device.kind !== 'audioinput'),
  ];
  mediaDevices.getUserMedia = async (constraints) => {
    if (!constraints?.audio || constraints.video) {
      return getUserMedia.call(mediaDevices, constraints);
    }
    // Unmuting starts the recording again, as a person starts speaking when they unmute.
    source?.stop();
    const destination = context.createMediaStreamDestination();
    source = context.createBufferSource();
    source.buffer = buffer;
    source.connect(destination);
    await context.resume();
    source.start();
    return destination.stream;
  };

  return {
    restore: () => {
      mediaDevices.getUserMedia = getUserMedia;
      mediaDevices.enumerateDevices = enumerateDevices;
      source?.stop();
      void context.close();
    },
  };
};
