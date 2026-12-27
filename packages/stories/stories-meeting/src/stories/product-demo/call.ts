//
// Copyright 2026 DXOS.org
//

import type * as Agent from '@dxos/compute/Agent';
import type * as Process from '@dxos/compute/Process';
import { type Feed, Obj } from '@dxos/echo';
import * as EffectEx from '@dxos/effect/EffectEx';
import { log } from '@dxos/log';
import * as CallsService from '@dxos/plugin-calls/CallsService';
import type * as Meeting from '@dxos/plugin-meeting/Meeting';
import * as ParticipantControl from '@dxos/plugin-meeting/ParticipantControl';
import { type Space } from '@dxos/react-client/echo';

import { type Job, type Speaker } from './script.ts';

/** One line of the call on the tracks' clock, in seconds from the moment the speakers start. */
export type Line = { speaker: Speaker; job?: Job; start: number; end: number; text: string };

/** What `autocue/product-demo-tracks.mjs` writes beside the tracks. */
export type Timeline = {
  duration: number;
  lines: Line[];
  /** Where the tracks are served from when they are another story's, so a cut of a call reuses that call's tracks. */
  media?: string;
};

/** The seeded space, the meeting the call is for, and the call's lines. */
export type Scene = {
  space: Space;
  meeting: Meeting.Meeting;
  /** The transcript's feed. */
  feed: Feed.Feed;
  /** The meeting's agent session, which lines that name Kai are handed to. */
  session: Agent.Session;
  timeline: Timeline;
  /** Where the speakers' tracks are served from; absent when the story has none, and the call is then silent. */
  media?: string;
};

/** Where a fake speaker's process is: not yet started, joining the call, in it, saying a line, gone, or failed. */
export type SpeakerStatus = 'idle' | 'joining' | 'live' | 'speaking' | 'left' | 'failed';

/** One fake speaker of the call, as the call simulator shows it. */
export type SpeakerState = {
  /** The speaker's key in the script. */
  id: string;
  name: string;
  status: SpeakerStatus;
  /** The process that plays the speaker, once it is spawned. */
  processId?: string;
  /** Why the speaker failed, or what it is waiting for. */
  detail?: string;
};

/**
 * The call behind the demo: who is in it, how their speech becomes the transcription the meeting's participant process
 * reads, and where that process is started. The story drives it and knows nothing else about the call, so the same
 * scene, script and agent run over a simulated call or a real one.
 */
export interface DemoCall {
  /** Once the space is seeded and before Play: everything that can be made ready without starting the conversation. */
  prepare(scene: Scene): Promise<void>;
  /** On Play: joins the call and starts every speaker's track; resolves as the timeline's clock starts. */
  start(scene: Scene): Promise<void>;
  /** The call's fake speakers and where each one's process is, in the script's order. */
  speakers(): readonly SpeakerState[];
  /** Calls `listener` with the speakers whenever one changes; returns what stops it. */
  onSpeakers(listener: (speakers: readonly SpeakerState[]) => void): () => void;
  /** A scripted line has just been said; a call with no transcription of its own delivers the line here. */
  said(line: Line): void;
  /**
   * Set by a call that has no script and stays open until the story closes it: what the control that joins it is
   * called, and what the control says while the call is open.
   */
  readonly live?: { readonly join: string; readonly status: string };
  /** Leaves the call and releases what {@link prepare} and {@link start} made. */
  close(): Promise<void>;
}

/**
 * Starts the participant process of `meeting` in this page, over the RealtimeKit meeting its room is in. The device's
 * transcript exists only once its session is in that meeting, so this follows the join.
 */
export const startListening = async (
  processManager: Process.Manager,
  calls: CallsService.Client,
  meeting: Meeting.Meeting,
): Promise<void> => {
  const roomId = Obj.getURI(meeting);
  const meetingId = await EffectEx.runAndForwardErrors(calls.findMeeting({ roomId: CallsService.RoomId.make(roomId) }));
  if (!meetingId) {
    throw new Error(`The room ${roomId} has no meeting after the join.`);
  }
  log('room meeting found', { meetingId });
  await EffectEx.runAndForwardErrors(
    ParticipantControl.start(processManager, { roomId, meeting, meetingId, location: 'local' }),
  );
};

/**
 * Stops the participant process a call started for `meeting`, which also drops its entry in `ParticipantControl`.
 * A story that is closing may already have shut the process manager down, so a failure is only logged.
 */
export const stopListening = (processManager: Process.Manager, meeting: Meeting.Meeting): Promise<void> =>
  EffectEx.runAndForwardErrors(ParticipantControl.stop(processManager, { roomId: Obj.getURI(meeting), meeting })).catch(
    (error) => log.warn('participant process not stopped', { error }),
  );
