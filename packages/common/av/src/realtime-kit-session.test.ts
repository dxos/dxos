//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { RealtimeKitSessionImpl } from './realtime-kit-session.ts';
import { type ConnectRealtimeKit, type RealtimeKitMeeting } from './realtime-kit.ts';

/** A fake SDK that records every connect and leave, in order. */
const fakeSdk = () => {
  const calls: string[] = [];
  const connect: ConnectRealtimeKit = async (authToken) => {
    calls.push(`connect ${authToken}`);
    const meeting: RealtimeKitMeeting = {
      meetingId: `meeting-${authToken}`,
      self: {
        id: 'self',
        enableAudio: async () => {},
        disableAudio: () => {},
        enableVideo: async () => {},
        disableVideo: () => {},
        enableScreenShare: async () => {},
        disableScreenShare: async () => {},
      },
      getRemoteParticipants: () => [],
      onMediaChanged: () => () => {},
      onTranscript: () => () => {},
      onRoomLeft: () => () => {},
      getStats: async () => ({ outbound: [] }),
      leave: async () => {
        calls.push(`leave ${authToken}`);
      },
    };
    return meeting;
  };
  return { calls, connect };
};

describe('RealtimeKitSession', () => {
  test('join opens one session and reports it', async ({ expect }) => {
    const { connect } = fakeSdk();
    const session = new RealtimeKitSessionImpl(connect);
    const reported: (string | undefined)[] = [];
    session.changed.on((meeting) => {
      reported.push(meeting?.meetingId);
    });

    const meeting = await session.join('t1');

    expect(meeting.meetingId).toBe('meeting-t1');
    expect(session.meeting?.meetingId).toBe('meeting-t1');
    expect(reported).toEqual(['meeting-t1']);
  });

  test('joining again leaves the first session before connecting', async ({ expect }) => {
    const { calls, connect } = fakeSdk();
    const session = new RealtimeKitSessionImpl(connect);

    await session.join('t1');
    await session.join('t2');

    expect(calls).toEqual(['connect t1', 'leave t1', 'connect t2']);
    expect(session.meeting?.meetingId).toBe('meeting-t2');
  });

  test('a join that arrives while another is connecting still leaves it first', async ({ expect }) => {
    const { calls, connect } = fakeSdk();
    const session = new RealtimeKitSessionImpl(connect);

    await Promise.all([session.join('t1'), session.join('t2')]);

    expect(calls).toEqual(['connect t1', 'leave t1', 'connect t2']);
    expect(session.meeting?.meetingId).toBe('meeting-t2');
  });

  test('leave ends the session and reports none', async ({ expect }) => {
    const { calls, connect } = fakeSdk();
    const session = new RealtimeKitSessionImpl(connect);
    await session.join('t1');
    const reported: (string | undefined)[] = [];
    session.changed.on((meeting) => {
      reported.push(meeting?.meetingId);
    });

    await session.leave();

    expect(calls.at(-1)).toBe('leave t1');
    expect(session.meeting).toBeUndefined();
    expect(reported).toEqual([undefined]);
  });

  test('a failing SDK leave still reports none and lets the next join connect', async ({ expect }) => {
    const { calls, connect } = fakeSdk();
    const session = new RealtimeKitSessionImpl(async (authToken) => {
      const meeting = await connect(authToken);
      return authToken === 't1'
        ? {
            ...meeting,
            leave: async () => {
              throw new Error('already disconnected');
            },
          }
        : meeting;
    });
    await session.join('t1');
    const reported: (string | undefined)[] = [];
    session.changed.on((meeting) => {
      reported.push(meeting?.meetingId);
    });

    await session.join('t2');

    expect(reported).toEqual([undefined, 'meeting-t2']);
    expect(calls).toEqual(['connect t1', 'connect t2']);
  });
});
