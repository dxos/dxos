//
// Copyright 2026 DXOS.org
//

import { type Speaker } from './script.ts';

//
// The call's voices. No story ships recorded speech for this script, so each line is spoken by the browser's own
// speech synthesis, one voice a speaker; a browser without it (or a muted run) holds each line for as long as it
// would take to say.
//

/** Preferred voices by name, most natural first; the first one the browser has is used. */
const VOICES: Record<Speaker, readonly string[]> = {
  astrid: ['Samantha', 'Google UK English Female', 'Microsoft Sonia', 'Karen'],
  lucia: ['Moira', 'Google US English', 'Microsoft Aria', 'Tessa', 'Victoria'],
  kai: ['Daniel', 'Google UK English Male', 'Microsoft Ryan', 'Alex'],
};

/** Pitch tells the speakers apart when the browser offers a single English voice. */
const PITCH: Record<Speaker, number> = { astrid: 1.05, lucia: 1.3, kai: 0.8 };

const MILLIS_PER_WORD = 340;

const loadVoices = (): Promise<SpeechSynthesisVoice[]> =>
  new Promise((resolve) => {
    const voices = speechSynthesis.getVoices();
    if (voices.length > 0) {
      resolve(voices);
      return;
    }
    // Chrome fills the list after the first call; a browser with no voices never fires the event.
    const timer = setTimeout(() => resolve(speechSynthesis.getVoices()), 1_000);
    speechSynthesis.addEventListener(
      'voiceschanged',
      () => {
        clearTimeout(timer);
        resolve(speechSynthesis.getVoices());
      },
      { once: true },
    );
  });

const hold = (text: string, signal: AbortSignal): Promise<void> =>
  new Promise((resolve) => {
    const timer = setTimeout(resolve, text.split(/\s+/).length * MILLIS_PER_WORD);
    signal.addEventListener('abort', () => {
      clearTimeout(timer);
      resolve();
    });
  });

/** Says `text` as `speaker` and resolves when the line ends, or at once when `signal` aborts. */
export const speak = async (
  speaker: Speaker,
  text: string,
  { muted, signal }: { muted: boolean; signal: AbortSignal },
): Promise<void> => {
  if (muted || typeof speechSynthesis === 'undefined') {
    return hold(text, signal);
  }
  const voices = (await loadVoices()).filter((voice) => voice.lang.startsWith('en'));
  if (voices.length === 0) {
    return hold(text, signal);
  }
  const voice = VOICES[speaker]
    .map((name) => voices.find((candidate) => candidate.name.startsWith(name)))
    .find((candidate) => candidate !== undefined);
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.voice = voice ?? voices[0];
  utterance.pitch = voice ? 1 : PITCH[speaker];
  utterance.rate = 1.05;
  return new Promise((resolve) => {
    utterance.addEventListener('end', () => resolve());
    utterance.addEventListener('error', () => resolve());
    signal.addEventListener('abort', () => {
      speechSynthesis.cancel();
      resolve();
    });
    speechSynthesis.speak(utterance);
  });
};
