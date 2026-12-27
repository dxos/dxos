//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { RealtimeKitSessionImpl } from './realtime-kit-session.ts';
import { type ConnectRealtimeKit, type RealtimeKitMeeting } from './realtime-kit.ts';

/** A fake SDK that records every connect and leave, in order. */
const fakeSdk = () => {
  const calls: string[] = [];
  const roomLeft = new Map<string, (state: string) => unknown>();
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
      onActiveSpeaker: () => () => {},
      openStore: async () => ({ getAll: () => ({}), set: async () => {}, onChanged: () => () => {} }),
      onRoomLeft: (callback) => {
        roomLeft.set(authToken, callback);
        return () => roomLeft.delete(authToken);
      },
      getStats: async () => ({ outbound: [] }),
      leave: async () => {
        calls.push(`leave ${authToken}`);
      },
    };
    return meeting;
  };
  /** RealtimeKit leaving the room on its own, as when the device is kicked. */
  const leaveRoom = (authToken: string, state: string) => roomLeft.get(authToken)?.(state);
  return { calls, connect, leaveRoom };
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

  test('RealtimeKit leaving the room ends the session and reports none', async ({ expect }) => {
    const { calls, connect, leaveRoom } = fakeSdk();
    const session = new RealtimeKitSessionImpl(connect);
    const reported: (string | undefined)[] = [];
    session.changed.on((meeting) => {
      reported.push(meeting?.meetingId);
    });
    await session.join('t1');

    await leaveRoom('t1', 'kicked');

    expect(session.meeting).toBeUndefined();
    expect(reported).toEqual(['meeting-t1', undefined]);
    // The SDK's meeting is still left once, so it releases its resources.
    expect(calls).toEqual(['connect t1', 'leave t1']);
  });

  test('a room left by a replaced meeting does not end the current one', async ({ expect }) => {
    const { connect, leaveRoom } = fakeSdk();
    const session = new RealtimeKitSessionImpl(connect);
    await session.join('t1');
    await session.join('t2');

    leaveRoom('t1', 'left');

    expect(session.meeting?.meetingId).toBe('meeting-t2');
  });

  test('a room left while a new join is queued does not end the new meeting', async ({ expect }) => {
    const { connect, leaveRoom } = fakeSdk();
    const session = new RealtimeKitSessionImpl(connect);
    await session.join('t1');

    const joined = session.join('t2');
    const handled = leaveRoom('t1', 'kicked');
    await joined;
    await handled;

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
