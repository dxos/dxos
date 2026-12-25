//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import * as MeetingActivity from './MeetingActivity.ts';

describe('MeetingActivity', () => {
  test('a call is transcribed while its agent is in it', ({ expect }) => {
    expect(MeetingActivity.isTranscribing(['alice', 'dxos-agent-transcription'], {})).toBe(true);
    expect(MeetingActivity.isTranscribing(['alice', 'dxos-agent-transcription'], undefined)).toBe(true);
  });

  test('with no agent, a call is transcribed only while the device that started it is in it', ({ expect }) => {
    expect(MeetingActivity.isTranscribing(['alice', 'bob'], { device: 'alice' })).toBe(true);
    expect(MeetingActivity.isTranscribing(['bob'], { device: 'alice' })).toBe(false);
    expect(MeetingActivity.isTranscribing(['alice', 'bob'], {})).toBe(false);
  });

  test('a call is untouched until its transcription is started or stopped', ({ expect }) => {
    expect(MeetingActivity.isUntouched(['alice'], undefined)).toBe(true);
    expect(MeetingActivity.isUntouched(['alice', 'bob'], { device: 'alice' })).toBe(false);
    expect(MeetingActivity.isUntouched(['alice', 'dxos-agent-transcription'], undefined)).toBe(false);
    // Stopped by somebody.
    expect(MeetingActivity.isUntouched(['alice'], {})).toBe(false);
    // Left over from a starter who is gone.
    expect(MeetingActivity.isUntouched(['bob'], { device: 'alice' })).toBe(true);
  });

  test('reads the meeting only from a payload of its shape', ({ expect }) => {
    expect(MeetingActivity.getMeetingId({ meetingId: 'echo://space/meeting' })).toBe('echo://space/meeting');
    expect(MeetingActivity.getMeetingId({ meetingId: 7 })).toBeUndefined();
    expect(MeetingActivity.getMeetingId(undefined)).toBeUndefined();
  });
});
