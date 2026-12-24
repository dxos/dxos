//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Schema from 'effect/Schema';

import { Type } from '@dxos/echo';
import { invariant } from '@dxos/invariant';
import * as CallsService from '@dxos/plugin-calls/CallsService';

import * as Meeting from './Meeting.ts';

/** The meeting a call is for, shared through the call's session store under {@link meetingKey}. */
export const MeetingPayload = Schema.Struct({
  /** The Meeting's ECHO URI; empty when the call has none. */
  meetingId: Schema.String,
});
export type MeetingPayload = Schema.Schema.Type<typeof MeetingPayload>;

/**
 * Who started keeping the call's transcript, shared through the call's session store under {@link TRANSCRIPTION_KEY}:
 * that device, or none once it is stopped. It counts only while that device is in the call, so it cannot outlive it.
 */
export const TranscriptionPayload = Schema.Struct({ device: Schema.optional(Schema.String) });
export type TranscriptionPayload = Schema.Schema.Type<typeof TranscriptionPayload>;

/**
 * Activity key of the transcription flag. Separate from the meeting's key so either can be written without reading
 * the other: both are last-write-wins, and one shared value made a meeting switch race a transcription toggle.
 */
export const TRANSCRIPTION_KEY = 'org.dxos.plugin.meeting.transcription';

/** Activity key of the call's meeting: the Meeting typename. */
export const meetingKey = (): string => {
  const typename = Type.getTypename(Meeting.Meeting);
  invariant(typename, 'Meeting has no typename');
  return typename;
};

const isMeetingPayload = Schema.is(MeetingPayload);
const isTranscriptionPayload = Schema.is(TranscriptionPayload);

/**
 * Whether the call in which `devices` are is transcribed. The agent in the call is the truth where EDGE hosts the
 * participant process; a process running in its starter's tab has no agent, so the starter still in the call stands in.
 */
export const isTranscribing = (devices: readonly string[], payload: unknown): boolean =>
  devices.some(CallsService.isAgentParticipant) ||
  (isTranscriptionPayload(payload) && payload.device !== undefined && devices.includes(payload.device));

/** Whether somebody in the call has stopped its transcription: a stop leaves a payload that names no device. */
export const isStopped = (payload: unknown): boolean => isTranscriptionPayload(payload) && payload.device === undefined;

/**
 * Whether nobody in the call has started or stopped its transcription. One whose starter has left with no agent in the
 * call is over, so it counts as untouched.
 */
export const isUntouched = (devices: readonly string[], payload: unknown): boolean =>
  !isTranscribing(devices, payload) && !isStopped(payload);

/** Reads the call's meeting URI from its activity; absent when no meeting is shared. */
export const getMeetingId = (payload: unknown): string | undefined =>
  isMeetingPayload(payload) ? payload.meetingId : undefined;
