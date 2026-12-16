//
// Copyright 2026 DXOS.org
//

/**
 * Plugin-transcription's File story recording, so a story produces speech without a person at the microphone.
 * https://learnenglish.britishcouncil.org/general-english/audio-zone/living-london
 */
export const SAMPLE_AUDIO_URL = 'https://media.dxos.network/audio-london.m4a';

const AUDIO_FILE_DEVICE = {
  deviceId: 'audio-file',
  groupId: 'audio-file',
  kind: 'audioinput',
  label: 'Audio file',
} as const;

/**
 * Makes the browser's microphone an audio file: the file is decoded with Web Audio and each capture gets the track of
 * a `MediaStreamAudioDestinationNode` playing it from the start. plugin-calls publishes that track through RealtimeKit's
 * `enableAudio(customTrack)`, so RealtimeKit transcribes the file as the participant's speech; it also plays aloud.
 * Cameras are untouched.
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
    // Also to the speakers, so whoever runs the story hears what the call receives.
    source.connect(context.destination);
    await context.resume();
    const playing = source;
    playing.start();
    // Muting stops the track, so it stops the recording too, as a person stops speaking when they mute.
    for (const track of destination.stream.getAudioTracks()) {
      const stopTrack = track.stop.bind(track);
      track.stop = () => {
        playing.stop();
        stopTrack();
      };
    }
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
