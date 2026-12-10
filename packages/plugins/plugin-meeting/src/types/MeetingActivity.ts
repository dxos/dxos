//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Schema from 'effect/Schema';

import { Type } from '@dxos/echo';
import { invariant } from '@dxos/invariant';

import * as Meeting from './Meeting.ts';

/** The meeting a call is for, shared through the call's session store under {@link meetingKey}. */
export const MeetingPayload = Schema.Struct({
  /** The Meeting's ECHO URI; empty when the call has none. */
  meetingId: Schema.String,
});
export type MeetingPayload = Schema.Schema.Type<typeof MeetingPayload>;

/** Whether the call's transcript is being kept, shared through the call's session store under {@link TRANSCRIPTION_KEY}. */
export const TranscriptionPayload = Schema.Struct({ enabled: Schema.Boolean });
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

/** Reads the transcription flag from its activity; absent means off. */
export const isTranscriptionEnabled = (payload: unknown): boolean => isTranscriptionPayload(payload) && payload.enabled;

/** Reads the call's meeting URI from its activity; absent when no meeting is shared. */
export const getMeetingId = (payload: unknown): string | undefined =>
  isMeetingPayload(payload) ? payload.meetingId : undefined;
