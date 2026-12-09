//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';
import { userEvent } from 'vitest/browser';

import { CallSimulation } from './call-simulation.ts';
import { type UserState } from './types.ts';

/** A second of silence as a WAV file: sound with no picture. */
const silentWav = (): string => {
  const rate = 8_000;
  const samples = rate;
  const view = new DataView(new ArrayBuffer(44 + samples * 2));
  const text = (offset: number, value: string) =>
    [...value].forEach((char, index) => view.setUint8(offset + index, char.charCodeAt(0)));
  text(0, 'RIFF');
  view.setUint32(4, 36 + samples * 2, true);
  text(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, 'data');
  view.setUint32(40, samples * 2, true);
  return URL.createObjectURL(new Blob([view.buffer], { type: 'audio/wav' }));
};

describe('CallSimulation', () => {
  test('an audio-only participant joins with the camera off', async ({ expect }) => {
    const simulation = new CallSimulation([{ name: 'June Okonkwo', src: silentWav() }]);
    await simulation.open();
    // Joining resumes audio and plays the files, which Chromium allows only after the user has interacted, as a
    // click on Join does in the app.
    const button = document.body.appendChild(document.createElement('button'));
    await userEvent.click(button);
    button.remove();
    await simulation.join();

    const self: UserState = { id: 'self', name: 'Astrid Holm', joined: true, raisedHand: false, speaking: false };
    const { call, media } = simulation.merge(
      { call: {}, media: { pulledAudioTracks: {}, pulledVideoStreams: {} } },
      self,
    );
    const june = call.users?.find(({ name }) => name === 'June Okonkwo');
    expect(june?.tracks).toMatchObject({ videoEnabled: false, audioEnabled: true });
    expect(Object.keys(media.pulledVideoStreams)).toHaveLength(0);
    expect(Object.keys(media.pulledAudioTracks)).toHaveLength(1);

    await simulation.close();
  });
});
