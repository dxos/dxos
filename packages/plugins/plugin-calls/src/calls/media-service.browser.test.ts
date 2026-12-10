//
// Copyright 2026 DXOS.org
//

import * as AtomRegistry from 'effect/reactivity/AtomRegistry';
import { describe, test, vi } from 'vitest';

import { Trigger, waitForCondition } from '@dxos/async';
import { RealtimeKitSessionImpl } from '@dxos/av';

import { FakeMeeting, fakeSession } from '../testing/fake-meeting.ts';
import { MediaServiceImpl } from './media-service.ts';
import { remoteTrackKey } from './types.ts';

const makeVideoTrack = (): MediaStreamTrack => {
  const canvas = document.createElement('canvas');
  canvas.width = 16;
  canvas.height = 16;
  return canvas.captureStream(1).getVideoTracks()[0];
};

// `getUserMediaTrack` hits real `getUserMedia`, which has no camera/mic in headless CI. Stub only that
// export so enable/disable behavior can be exercised offline.
vi.mock('./util/index.ts', async (importActual) => {
  const actual = await importActual<typeof import('./util/index.ts')>();
  const makeTrack = (): MediaStreamTrack => {
    const canvas = document.createElement('canvas');
    canvas.width = 16;
    canvas.height = 16;
    return canvas.captureStream(1).getVideoTracks()[0];
  };
  const makeAudioTrack = (): MediaStreamTrack =>
    new AudioContext().createMediaStreamDestination().stream.getAudioTracks()[0];
  return {
    ...actual,
    getUserMediaTrack: async (kind: 'audioinput' | 'videoinput') =>
      kind === 'videoinput' ? makeTrack() : makeAudioTrack(),
  };
});

const ticket = (meetingId = 'meeting-1') => ({ roomId: 'echo:/room', meetingId, authToken: meetingId });

/** A MediaService over a session that joins `meeting`, opened and joined to it. */
const setup = async (meeting = new FakeMeeting('meeting-1')) => {
  const registry = AtomRegistry.make();
  const media = new MediaServiceImpl({ session: fakeSession(() => meeting), registry });
  await media.open();
  await media.join(ticket(meeting.meetingId));
  return { media, meeting, registry };
};

describe('MediaService', () => {
  test('does not publish a placeholder on join; publishes real media only once enabled', async ({ expect }) => {
    const { media, meeting } = await setup();

    await media.setVideo(true);
    await waitForCondition({ condition: () => meeting.events.length > 0, timeout: 3_000 });
    expect(meeting.events[0]).toMatchObject({ op: 'enable', kind: 'video' });
    expect(meeting.published.video?.kind).toBe('video');

    await media.close();
  });

  test('toggling the camera unpublishes via disable, never republishing a placeholder', async ({ expect }) => {
    const { media, meeting } = await setup();
    const videoOps = () => meeting.events.filter((event) => event.kind === 'video').map((event) => event.op);

    await media.setVideo(true);
    await waitForCondition({ condition: () => videoOps().length === 1, timeout: 3_000 });
    await media.setVideo(false);
    await waitForCondition({ condition: () => videoOps().length === 2, timeout: 3_000 });
    await media.setVideo(true);
    await waitForCondition({ condition: () => videoOps().length === 3, timeout: 3_000 });

    expect(videoOps()).toEqual(['enable', 'disable', 'enable']);

    await media.close();
  });

  test('caches remote tracks by device on media changes and clears them when the peer leaves', async ({ expect }) => {
    const { media, meeting } = await setup();
    const videoTrack = makeVideoTrack();
    const pulledStream = () => media._getState().pulledVideoStreams[remoteTrackKey('peer-1', 'video')];

    expect(pulledStream()).toBeUndefined();

    meeting.setRemoteParticipants([{ customParticipantId: 'peer-1', videoTrack }]);
    const stream = pulledStream();
    expect(stream?.getVideoTracks()[0]).toBe(videoTrack);

    // The same track keeps the same `MediaStream`, so a bound `<video>` never re-binds.
    meeting.setRemoteParticipants([{ customParticipantId: 'peer-1', videoTrack }]);
    expect(pulledStream()).toBe(stream);

    meeting.setRemoteParticipants([]);
    expect(pulledStream()).toBeUndefined();

    await media.close();
  });

  test('the remote roster follows RealtimeKit as participants join, change and leave', async ({ expect }) => {
    const { media, meeting, registry } = await setup();
    const devices = () => registry.get(media.remoteParticipants).map(({ device }) => device);

    expect(registry.get(media.remoteParticipants)).toEqual([]);

    meeting.setRemoteParticipants([
      { customParticipantId: 'peer-1', name: 'did:halo:peer-1', audioEnabled: true },
      { customParticipantId: 'dxos-agent-meeting-1', name: 'did:halo:agent' },
      { customParticipantId: 'ghost', flags: { hiddenParticipant: true } },
    ]);
    expect(registry.get(media.remoteParticipants)).toEqual([
      expect.objectContaining({ device: 'peer-1', identity: 'did:halo:peer-1', audio: true, video: false }),
      expect.objectContaining({ device: 'dxos-agent-meeting-1', audio: false }),
    ]);

    meeting.setRemoteParticipants([
      { customParticipantId: 'peer-1', name: 'did:halo:peer-1', audioEnabled: false, videoEnabled: true },
    ]);
    expect(registry.get(media.remoteParticipants)).toEqual([
      expect.objectContaining({ device: 'peer-1', audio: false, video: true }),
    ]);

    meeting.setRemoteParticipants([]);
    expect(devices()).toEqual([]);

    await media.close();
  });

  test('the remote roster includes participants already in the meeting and empties on leave', async ({ expect }) => {
    const meeting = new FakeMeeting('meeting-1');
    meeting.setRemoteParticipants([{ customParticipantId: 'peer-1', name: 'did:halo:peer-1' }]);
    const { media, registry } = await setup(meeting);

    expect(registry.get(media.remoteParticipants).map(({ device }) => device)).toEqual(['peer-1']);

    await media.leave();
    expect(registry.get(media.remoteParticipants)).toEqual([]);

    await media.close();
  });

  test('skips ended tracks and participants without a device', async ({ expect }) => {
    const { media, meeting } = await setup();
    const ended = makeVideoTrack();
    ended.stop();

    meeting.setRemoteParticipants([
      { customParticipantId: 'peer-1', videoTrack: ended },
      { videoTrack: makeVideoTrack() },
    ]);

    expect(media._getState().pulledVideoStreams).toEqual({});

    await media.close();
  });

  test('screen share goes through the SDK screen-share API, never the camera path', async ({ expect }) => {
    const meeting = new FakeMeeting('meeting-1');
    meeting.screenShareLocalTrack = makeVideoTrack();
    const { media } = await setup(meeting);

    await media.setScreenShare(true);
    expect(media._getState().screenshareEnabled).toBe(true);
    expect(media._getState().screenshareTrack).toBe(meeting.screenShareLocalTrack);
    expect(meeting.events.some((event) => event.op === 'enable' && event.kind === 'screenshare')).toBe(true);
    expect(meeting.events.some((event) => event.kind === 'video')).toBe(false);

    await media.setScreenShare(false);
    expect(media._getState().screenshareEnabled).toBe(false);
    expect(media._getState().screenshareTrack).toBeUndefined();

    await media.close();
  });

  test('a share ends with the session, so a rejoin does not show it as on', async ({ expect }) => {
    const meeting = new FakeMeeting('meeting-1');
    meeting.screenShareLocalTrack = makeVideoTrack();
    const { media } = await setup(meeting);
    await media.setScreenShare(true);

    await media.leave();
    await media.join(ticket('meeting-1'));

    expect(media._getState().screenshareEnabled).toBe(false);
    expect(media._getState().screenshareVideoStream).toBeUndefined();

    await media.close();
  });

  test('state reports the joined meeting and the local media', async ({ expect }) => {
    const { media, registry } = await setup();

    expect(registry.get(media.state)).toMatchObject({
      roomId: 'echo:/room',
      meetingId: 'meeting-1',
      connection: 'joined',
      audio: false,
      video: false,
    });

    await media.setAudio(true);
    expect(registry.get(media.state).audio).toBe(true);

    await media.leave();
    expect(registry.get(media.state)).toMatchObject({ connection: 'idle', roomId: undefined, meetingId: undefined });

    await media.close();
  });

  test('RealtimeKit leaving the room reports why', async ({ expect }) => {
    const { media, meeting, registry } = await setup();
    const reasons: string[] = [];
    media.closed.on((reason) => {
      reasons.push(reason);
    });

    meeting.emitRoomLeft('disconnected');
    expect(registry.get(media.state)).toMatchObject({ connection: 'left', leftReason: 'lost' });

    meeting.emitRoomLeft('kicked');
    expect(registry.get(media.state)).toMatchObject({ connection: 'left', leftReason: 'ended' });

    expect(reasons).toEqual(['lost', 'ended']);

    await media.close();
  });

  test('a failed replacement join clears the meeting it left', async ({ expect }) => {
    const first = new FakeMeeting('meeting-1');
    const registry = AtomRegistry.make();
    const session = new RealtimeKitSessionImpl(async (authToken) => {
      if (authToken === 'meeting-1') {
        return first;
      }
      throw new Error('the SDK could not connect');
    });
    const media = new MediaServiceImpl({ session, registry });
    await media.open();
    await media.join(ticket('meeting-1'));
    first.setRemoteParticipants([{ customParticipantId: 'bob-device', videoTrack: makeVideoTrack() }]);
    expect(Object.keys(registry.get(media.tracks).pulledVideoStreams)).toHaveLength(1);

    await expect(media.join(ticket('meeting-2'))).rejects.toThrow('could not connect');

    expect(registry.get(media.state)).toMatchObject({ connection: 'idle', roomId: undefined, meetingId: undefined });
    expect(registry.get(media.tracks).pulledVideoStreams).toEqual({});

    await media.close();
  });

  test('joining another meeting without leaving publishes the microphone there too', async ({ expect }) => {
    const first = new FakeMeeting('meeting-1');
    const second = new FakeMeeting('meeting-2');
    const registry = AtomRegistry.make();
    const media = new MediaServiceImpl({
      session: fakeSession((authToken) => (authToken === 'meeting-1' ? first : second)),
      registry,
    });
    await media.open();
    await media.join(ticket('meeting-1'));
    await media.setAudio(true);
    await waitForCondition({ condition: () => first.published.audio !== undefined, timeout: 3_000 });

    await media.join(ticket('meeting-2'));

    await waitForCondition({ condition: () => second.published.audio !== undefined, timeout: 3_000 });
    expect(second.events).toContainEqual({ op: 'enable', kind: 'audio' });

    await media.close();
  });

  test('a publish to the old meeting that finishes after joining another does not block publishing there', async ({
    expect,
  }) => {
    const first = new FakeMeeting('meeting-1');
    let release = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const started = new Trigger();
    let stalePublish = Promise.resolve();
    const enableAudio = first.self.enableAudio;
    first.self.enableAudio = (track) =>
      (stalePublish = (async () => {
        started.wake();
        await gate;
        await enableAudio(track);
      })());
    const second = new FakeMeeting('meeting-2');
    const registry = AtomRegistry.make();
    const media = new MediaServiceImpl({
      session: fakeSession((authToken) => (authToken === 'meeting-1' ? first : second)),
      registry,
    });
    await media.open();
    await media.join(ticket('meeting-1'));
    await media.setAudio(true);
    await started.wait();

    await media.join(ticket('meeting-2'));
    release();
    await stalePublish;

    await waitForCondition({ condition: () => second.published.audio !== undefined, timeout: 3_000 });
    expect(second.events).toContainEqual({ op: 'enable', kind: 'audio' });

    await media.close();
  });

  test('a failed join leaves the state idle', async ({ expect }) => {
    const registry = AtomRegistry.make();
    const session = new RealtimeKitSessionImpl(async () => {
      throw new Error('the SDK could not connect');
    });
    const media = new MediaServiceImpl({ session, registry });
    await media.open();

    await expect(media.join(ticket())).rejects.toThrow('could not connect');
    expect(registry.get(media.state)).toMatchObject({ connection: 'idle', roomId: undefined });

    await media.close();
  });

  test('a publish still in flight when the device leaves is published again on rejoin', async ({ expect }) => {
    const first = new FakeMeeting('meeting-1');
    let release = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const enableAudio = first.self.enableAudio;
    const started = new Trigger();
    let stalePublish = Promise.resolve();
    first.self.enableAudio = (track) =>
      (stalePublish = (async () => {
        started.wake();
        await gate;
        await enableAudio(track);
      })());
    const second = new FakeMeeting('meeting-2');
    const registry = AtomRegistry.make();
    const media = new MediaServiceImpl({
      session: fakeSession((authToken) => (authToken === 'meeting-1' ? first : second)),
      registry,
    });
    await media.open();
    await media.join(ticket('meeting-1'));

    await media.setAudio(true);
    // The publish is under way and stalled when the device leaves.
    await started.wait();
    await media.leave();
    release();
    await stalePublish;
    await media.join(ticket('meeting-2'));

    await waitForCondition({ condition: () => second.published.audio !== undefined, timeout: 3_000 });
    expect(second.events).toContainEqual({ op: 'enable', kind: 'audio' });

    await media.close();
  });
});
