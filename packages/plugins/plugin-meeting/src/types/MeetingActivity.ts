//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import { Type } from '@dxos/echo';
import { invariant } from '@dxos/invariant';

import * as Meeting from './Meeting.ts';

/** The meeting a call is for, shared through the call's session store under {@link meetingKey}. */
export type MeetingPayload = {
  /** The Meeting's ECHO URI; empty when the call has none. */
  meetingId: string;
};

/** Whether the call's transcript is being kept, shared through the call's session store under {@link TRANSCRIPTION_KEY}. */
export type TranscriptionPayload = { enabled: boolean };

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

/** Reads the transcription flag from its activity's payload; absent means off. */
export const isTranscriptionEnabled = (activity: { payload?: { enabled?: unknown } } | undefined): boolean =>
  activity?.payload?.enabled === true;

/** Reads the call's meeting URI from its activity's payload; absent when no meeting is shared. */
export const getMeetingId = (activity: { payload?: { meetingId?: unknown } } | undefined): string | undefined =>
  typeof activity?.payload?.meetingId === 'string' ? activity.payload.meetingId : undefined;
