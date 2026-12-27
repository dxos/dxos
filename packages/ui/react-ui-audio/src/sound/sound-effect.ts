//
// Copyright 2026 DXOS.org
//

//
// TODO(burdon): Event types.
// Notifications: Message, Incoming Ring, Error
// Audio: Deafen, Undeafen, Mute, Unmute
// Call: User Join, User Leave, Stream Started, Stream Ended, Question
// General: Activity Start, Activity End
//

export type SoundEffect =
  | 'Click'
  | 'StartRecording'
  | 'StopRecording'
  | 'JoinCall'
  | 'LeaveCall'
  | 'AgentWorking'
  | 'AgentAnswered';

/** A sound that can be played any number of times; `play` resolves once it has started and rejects if it may not. */
export interface SoundEffectPlayer {
  play(): Promise<void>;
}

type SynthesizedEffect = 'AgentWorking' | 'AgentAnswered';
type RecordedEffect = Exclude<SoundEffect, SynthesizedEffect>;

/**
 * https://dash.cloudflare.com/950816f3f59b079880a1ae33fb0ec320/r2/default/buckets/media
 */
// TODO(burdon): Package assets.
const RECORDED: Record<RecordedEffect, string> = {
  Click: 'https://media.dxos.network/sound-click.wav',
  StartRecording: 'https://media.dxos.network/sound-on.wav',
  StopRecording: 'https://media.dxos.network/sound-off.wav',
  JoinCall: 'https://media.dxos.network/sound-call-join.mp3',
  LeaveCall: 'https://media.dxos.network/sound-call-leave.mp3',
};

/** One sine note of a cue: `start` and `duration` in seconds from the cue's start. */
type Note = { readonly frequency: number; readonly start: number; readonly duration: number };

/** Cues made in the page, so they need no asset: two notes each, a little over half a second with the tail. */
const SYNTHESIZED: Record<SynthesizedEffect, readonly Note[]> = {
  // Rising (C5, E5): something began.
  AgentWorking: [
    { frequency: 523.25, start: 0, duration: 0.22 },
    { frequency: 659.25, start: 0.14, duration: 0.42 },
  ],
  // Falling (G5, C5): it is done.
  AgentAnswered: [
    { frequency: 783.99, start: 0, duration: 0.22 },
    { frequency: 523.25, start: 0.14, duration: 0.42 },
  ],
};

/** Heard over the voices of a call without being louder than them; full scale is 1, so the sum cannot clip. */
const PEAK_GAIN = 0.32;
/** The octave above, at a fraction of the note: a small speaker that drops the fundamental still carries the cue. */
const HARMONIC_GAIN = 0.08;
const PARTIALS = [
  { partial: 1, peak: PEAK_GAIN },
  { partial: 2, peak: HARMONIC_GAIN },
] as const;
const ATTACK_SECONDS = 0.015;
/** How long a suspended context is given to start before the cue is dropped rather than played late. */
const RESUME_TIMEOUT_MS = 250;

/** One context for every cue: a page may hold only a few, and each takes time to start. */
let sharedContext: AudioContext | undefined;

const isSynthesized = (effect: SoundEffect): effect is SynthesizedEffect => effect in SYNTHESIZED;

/** Read through a function, since the state changes across an `await` and a narrowed read would not. */
const isRunning = (context: AudioContext): boolean => context.state === 'running';

const playNotes = async (notes: readonly Note[]): Promise<void> => {
  const context = (sharedContext ??= new AudioContext());
  if (!isRunning(context)) {
    // Until the user has interacted with the page the context stays suspended and `resume` never settles.
    await Promise.race([context.resume(), new Promise((resolve) => setTimeout(resolve, RESUME_TIMEOUT_MS))]);
    if (!isRunning(context)) {
      throw new DOMException('Audio is blocked until the user interacts with the page.', 'NotAllowedError');
    }
  }
  const now = context.currentTime;
  for (const { frequency, start, duration } of notes) {
    for (const { partial, peak } of PARTIALS) {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = 'sine';
      oscillator.frequency.value = frequency * partial;
      // An envelope, since a note that starts or stops at full level clicks.
      gain.gain.setValueAtTime(0, now + start);
      gain.gain.linearRampToValueAtTime(peak, now + start + ATTACK_SECONDS);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + start + duration);
      oscillator.connect(gain).connect(context.destination);
      oscillator.start(now + start);
      oscillator.stop(now + start + duration);
    }
  }
};

/** The player of `effect`: a recorded sample, or a cue synthesized in the page. Call from the browser only. */
export const createSoundEffect = (effect: SoundEffect): SoundEffectPlayer =>
  isSynthesized(effect) ? { play: () => playNotes(SYNTHESIZED[effect]) } : new Audio(RECORDED[effect]);
