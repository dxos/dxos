//
// Copyright 2026 DXOS.org
//

import * as AtomRegistry from 'effect/reactivity/AtomRegistry';
import { describe, test, vi } from 'vitest';

import { Trigger, waitForCondition } from '@dxos/async';
import { RealtimeKitSessionImpl } from '@dxos/av';

import { CallsService } from '#types';

import { FakeMeeting, fakeSession } from '../testing/fake-meeting.ts';
import { MediaServiceImpl, SESSION_STORE, activityKey, presenceKey } from './media-service.ts';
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

const ticket = (meetingId = 'meeting-1'): CallsService.RoomTicket => ({
  roomId: CallsService.RoomId.make('echo:/room'),
  meetingId: CallsService.MeetingId.make(meetingId),
  authToken: meetingId,
});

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

  test('turning the camera or mic off unpublishes the live track before releasing it', async ({ expect }) => {
    const { media, meeting } = await setup();
    await media.setVideo(true);
    await media.setAudio(true);
    await waitForCondition({ condition: () => !!meeting.published.video && !!meeting.published.audio, timeout: 3_000 });
    const video = meeting.published.video!;
    const audio = meeting.published.audio!;

    await media.setVideo(false);
    await media.setAudio(false);
    // The SDK skips a disable whose track already ended, which left peers on the camera's last frame.
    await waitForCondition({ condition: () => !meeting.published.video && !meeting.published.audio, timeout: 3_000 });
    await waitForCondition({
      condition: () => video.readyState === 'ended' && audio.readyState === 'ended',
      timeout: 3_000,
    });

    await media.close();
  });

  test('caches remote tracks by device on media changes and clears them when the peer leaves', async ({ expect }) => {
    const { media, meeting, registry } = await setup();
    const videoTrack = makeVideoTrack();
    const pulledStream = () => registry.get(media.tracks).pulledVideoStreams[remoteTrackKey('peer-1', 'video')];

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

  test("shares presence through the session store and reads everyone else's by device", async ({ expect }) => {
    const meeting = new FakeMeeting('meeting-1', 'self-peer', 'self-device');
    const registry = AtomRegistry.make();
    const media = new MediaServiceImpl({ session: fakeSession(() => meeting), registry });
    await media.open();
    // Set before joining, so it is written once the session's store opens.
    await media.setPresence({ name: 'Alice' });
    await media.join(ticket('meeting-1'));
    const presence = () => registry.get(media.presence);

    await waitForCondition({ condition: () => presence()['self-device']?.name === 'Alice', timeout: 3_000 });
    await media.setPresence({ raisedHand: true });
    expect(presence()['self-device']).toEqual({ name: 'Alice', raisedHand: true });

    await meeting.store(SESSION_STORE).set(presenceKey('peer-1'), { name: 'Bob', raisedHand: true });
    expect(presence()['peer-1']).toEqual({ name: 'Bob', raisedHand: true });

    await media.leave();
    expect(presence()).toEqual({});

    await media.close();
  });

  test('retries opening the session store after a failed first read', async ({ expect }) => {
    const meeting = new FakeMeeting('meeting-1', 'self-peer', 'self-device');
    meeting.failStoreOpens = 1;
    const registry = AtomRegistry.make();
    const media = new MediaServiceImpl({ session: fakeSession(() => meeting), registry });
    await media.open();
    await media.setPresence({ name: 'Alice' });
    await media.join(ticket('meeting-1'));

    await waitForCondition({
      condition: () => registry.get(media.presence)['self-device'] !== undefined,
      timeout: 5_000,
    });
    expect(meeting.failStoreOpens).toBe(0);

    await media.close();
  });

  test('shares activities through the session store, last write wins', async ({ expect }) => {
    const { media, meeting, registry } = await setup();
    const activities = () => registry.get(media.activities);

    await media.setActivity('transcription', { enabled: true });
    await waitForCondition({ condition: () => activities().transcription !== undefined, timeout: 3_000 });
    expect(activities().transcription).toEqual({ enabled: true });

    await meeting.store(SESSION_STORE).set(activityKey('transcription'), { enabled: false });
    expect(activities().transcription).toEqual({ enabled: false });

    await media.close();
  });

  test('an activity set outside a meeting does not overwrite the one the meeting already has', async ({ expect }) => {
    const meeting = new FakeMeeting('meeting-1');
    await meeting.store(SESSION_STORE).set(activityKey('meeting'), { meetingId: 'theirs' });
    const registry = AtomRegistry.make();
    const media = new MediaServiceImpl({ session: fakeSession(() => meeting), registry });
    await media.open();
    await media.setActivity('meeting', { meetingId: 'mine' });
    await media.setActivity('transcription', { enabled: true });
    await media.join(ticket('meeting-1'));

    await waitForCondition({
      condition: () => registry.get(media.activities).transcription !== undefined,
      timeout: 3_000,
    });
    expect(registry.get(media.activities)).toEqual({
      meeting: { meetingId: 'theirs' },
      transcription: { enabled: true },
    });

    await media.close();
  });

  test('names the active speaker by device and clears it for self, an unknown peer or one that left', async ({
    expect,
  }) => {
    const { media, meeting, registry } = await setup();
    meeting.setRemoteParticipants([
      { id: 'peer-1-session', customParticipantId: 'peer-1' },
      { id: 'peer-2-session', customParticipantId: 'peer-2' },
    ]);

    meeting.emitActiveSpeaker('peer-2-session');
    expect(registry.get(media.activeSpeaker)).toBe('peer-2');

    // This device's own speech, or a peer not in the roster, is no remote speaker.
    meeting.emitActiveSpeaker('self-peer');
    expect(registry.get(media.activeSpeaker)).toBeUndefined();

    meeting.emitActiveSpeaker('peer-2-session');
    meeting.emitActiveSpeaker('unknown-session');
    expect(registry.get(media.activeSpeaker)).toBeUndefined();

    meeting.emitActiveSpeaker('peer-2-session');
    expect(registry.get(media.activeSpeaker)).toBe('peer-2');

    meeting.setRemoteParticipants([{ id: 'peer-1-session', customParticipantId: 'peer-1' }]);
    expect(registry.get(media.activeSpeaker)).toBeUndefined();

    await media.close();
  });

  test('skips ended tracks and participants without a device', async ({ expect }) => {
    const { media, meeting, registry } = await setup();
    const ended = makeVideoTrack();
    ended.stop();

    meeting.setRemoteParticipants([
      { customParticipantId: 'peer-1', videoTrack: ended },
      { videoTrack: makeVideoTrack() },
    ]);

    expect(registry.get(media.tracks).pulledVideoStreams).toEqual({});

    await media.close();
  });

  test('screen share goes through the SDK screen-share API, never the camera path', async ({ expect }) => {
    const meeting = new FakeMeeting('meeting-1');
    meeting.screenShareLocalTrack = makeVideoTrack();
    const { media, registry } = await setup(meeting);

    await media.setScreenShare(true);
    expect(registry.get(media.state).screenshare).toBe(true);
    expect(registry.get(media.tracks).screenshareTrack).toBe(meeting.screenShareLocalTrack);
    expect(meeting.events.some((event) => event.op === 'enable' && event.kind === 'screenshare')).toBe(true);
    expect(meeting.events.some((event) => event.kind === 'video')).toBe(false);

    await media.setScreenShare(false);
    expect(registry.get(media.state).screenshare).toBe(false);
    expect(registry.get(media.tracks).screenshareTrack).toBeUndefined();

    await media.close();
  });

  test('a cancelled screen-share picker leaves the share off', async ({ expect }) => {
    // The SDK swallows the picker's rejection, so `enableScreenShare` resolves with no track.
    const { media, registry } = await setup(new FakeMeeting('meeting-1'));

    await media.setScreenShare(true);
    expect(registry.get(media.state).screenshare).toBe(false);
    expect(registry.get(media.tracks).screenshareVideoStream).toBeUndefined();

    await media.close();
  });

  test("a share stopped from the browser's own control turns the share off", async ({ expect }) => {
    const meeting = new FakeMeeting('meeting-1');
    meeting.screenShareLocalTrack = makeVideoTrack();
    const { media, registry } = await setup(meeting);
    await media.setScreenShare(true);

    meeting.screenShareLocalTrack.dispatchEvent(new Event('ended'));
    await waitForCondition({ condition: () => !registry.get(media.state).screenshare, timeout: 3_000 });
    expect(registry.get(media.tracks).screenshareVideoStream).toBeUndefined();

    await media.close();
  });

  test('a share ends with the session, so a rejoin does not show it as on', async ({ expect }) => {
    const meeting = new FakeMeeting('meeting-1');
    meeting.screenShareLocalTrack = makeVideoTrack();
    const { media, registry } = await setup(meeting);
    await media.setScreenShare(true);

    await media.leave();
    await media.join(ticket('meeting-1'));

    expect(registry.get(media.state).screenshare).toBe(false);
    expect(registry.get(media.tracks).screenshareVideoStream).toBeUndefined();

    await media.close();
  });

  test('turning the mic on again releases the previous capture', async ({ expect }) => {
    const { media, registry } = await setup();
    await media.setAudio(true);
    const first = registry.get(media.tracks).audioTrack;

    await media.setAudio(true);
    await waitForCondition({ condition: () => first?.readyState === 'ended', timeout: 3_000 });
    expect(registry.get(media.tracks).audioTrack?.readyState).toBe('live');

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

  test('leaving and joining again publishes the same microphone and camera, still live', async ({ expect }) => {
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
    await media.setVideo(true);
    await waitForCondition({
      condition: () => first.published.audio !== undefined && first.published.video !== undefined,
      timeout: 3_000,
    });

    await media.leave();
    expect(registry.get(media.tracks).audioTrack?.readyState).toBe('live');
    expect(registry.get(media.tracks).videoTrack?.readyState).toBe('live');
    await media.join(ticket('meeting-2'));

    await waitForCondition({
      condition: () => second.published.audio !== undefined && second.published.video !== undefined,
      timeout: 3_000,
    });
    expect(second.published.audio?.readyState).toBe('live');
    expect(second.published.video?.readyState).toBe('live');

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
    // The SDK refuses it when its track was released with the meeting it was for.
    await Promise.allSettled([stalePublish]);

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
    // The SDK refuses it when its track was released with the meeting it was for.
    await Promise.allSettled([stalePublish]);
    await media.join(ticket('meeting-2'));

    await waitForCondition({ condition: () => second.published.audio !== undefined, timeout: 3_000 });
    expect(second.events).toContainEqual({ op: 'enable', kind: 'audio' });

    await media.close();
  });
});
