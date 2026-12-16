//
// Copyright 2026 DXOS.org
//

// @vitest-environment happy-dom

import * as Option from 'effect/Option';
import * as Atom from 'effect/reactivity/Atom';
import * as AtomRegistry from 'effect/reactivity/AtomRegistry';
import { describe, test, vi } from 'vitest';

import { Trigger, waitForCondition } from '@dxos/async';
import { RealtimeKitSessionImpl } from '@dxos/av';
import { type JoinCallRoomRequest, type LiveMeetingParticipant } from '@dxos/client/calls';
import { type SpaceMember } from '@dxos/client/echo';
import { generateName } from '@dxos/display-name';
import { type Identity } from '@dxos/halo';
import { invariant } from '@dxos/invariant';
import { IdentityDid, PublicKey } from '@dxos/keys';
import { createBuf } from '@dxos/protocols/buf';
import { IdentitySchema } from '@dxos/protocols/buf/dxos/client/services_pb';
import { type ContentBlock } from '@dxos/types';
import { arrayToHex } from '@dxos/util';

import { FakeMeeting } from '../testing/fake-meeting.ts';
import { AGENT_TRANSITION_TIMEOUT, CallManager, type CallManagerOptions, type GlobalState } from './call-manager.ts';
import { type SimulatedCall, mergeSimulation } from './call-simulation.ts';
import { MediaServiceImpl, SESSION_STORE, activityKey, presenceKey } from './media-service.ts';
import { AGENT_JOINING_ID } from './participants.ts';
import { type UserState } from './types.ts';

const SELF_DEVICE = PublicKey.random().toHex();
const REMOTE_DEVICE = PublicKey.random().toHex();
const ROOM_ID = 'echo:/room-under-test';

describe('CallManager', () => {
  test("joins the room's meeting through calls-service, and again after leaving", async ({ expect }) => {
    const { manager, joins } = await setup();
    manager.setRoomId(ROOM_ID);
    await manager.join();

    expect(joins.map(({ options }) => options)).toEqual([
      { roomId: ROOM_ID, meetingId: undefined, deviceKey: SELF_DEVICE },
    ]);
    expect(manager.joined).toBe(true);

    await manager.leave();
    expect(isOpen(joins[0])).toBe(false);
    await manager.join();
    expect(joins).toHaveLength(2);
    expect(isOpen(joins[1])).toBe(true);

    await manager.close();
  });

  test('renders the grid from RealtimeKit: roster, shared presence and the active speaker', async ({ expect }) => {
    const { manager, joins, registry } = await setup();
    const users = () => registry.get(manager.usersAtom);
    const user = (id: string) => users().find((candidate) => candidate.id === id);
    manager.setRoomId(ROOM_ID);
    await manager.join();
    const meeting = meetingOf(joins[0]);

    // Self shows at once, from local state.
    expect(users().map(({ id }) => id)).toEqual([SELF_DEVICE]);
    expect(registry.get(manager.selfAtom)).toMatchObject({ id: SELF_DEVICE, name: 'Tester' });

    meeting.setRemoteParticipants([
      { id: 'remote-peer', customParticipantId: REMOTE_DEVICE, name: IdentityDid.random(), audioEnabled: true },
    ]);
    expect(user(REMOTE_DEVICE)).toMatchObject({ raisedHand: false, tracks: { audioEnabled: true } });

    // Name and raised hand are what the participant shares through the session store; presence of a device outside
    // the meeting gets no tile.
    const store = meeting.store(SESSION_STORE);
    await store.set(presenceKey(REMOTE_DEVICE), { name: 'Bob', raisedHand: true });
    await store.set(presenceKey('elsewhere'), { name: 'Carol' });
    expect(user(REMOTE_DEVICE)).toMatchObject({ name: 'Bob', raisedHand: true });
    expect(user('elsewhere')).toBeUndefined();

    meeting.emitActiveSpeaker('remote-peer');
    expect(user(REMOTE_DEVICE)?.speaking).toBe(true);

    // The agent shares no presence and still gets a tile.
    meeting.setRemoteParticipants([
      { id: 'remote-peer', customParticipantId: REMOTE_DEVICE, name: 'did:halo:remote', audioEnabled: true },
      { id: 'agent-peer', customParticipantId: 'dxos-agent-meeting-1', name: 'did:halo:agent' },
    ]);
    expect(user('dxos-agent-meeting-1')).toMatchObject({ name: 'Kai', tracks: { audioEnabled: false } });

    meeting.setRemoteParticipants([{ id: 'agent-peer', customParticipantId: 'dxos-agent-meeting-1' }]);
    expect(users().map(({ id }) => id)).toEqual(['dxos-agent-meeting-1', SELF_DEVICE]);

    await manager.leave();
    expect(users()).toEqual([]);

    await manager.close();
  });

  test('shares its name and raised hand through the session store', async ({ expect }) => {
    const { manager, media, registry } = await setup();
    manager.setRoomId(ROOM_ID);
    await manager.join();
    // `MediaService` reads presence back from the session store.
    const shared = () => registry.get(media.presence)[SELF_DEVICE];

    await waitForCondition({ condition: () => shared() !== undefined, timeout: 3_000 });
    expect(shared()).toEqual({ name: 'Tester' });

    manager.setRaisedHand(true);
    expect(registry.get(manager.raisedHandAtom)).toBe(true);
    await waitForCondition({ condition: () => shared()?.raisedHand === true, timeout: 3_000 });

    await manager.close();
  });

  test('shares activities through the session store and reports them in call state', async ({ expect }) => {
    const { manager, joins, registry } = await setup();
    manager.setRoomId(ROOM_ID);
    await manager.join();
    const store = meetingOf(joins[0]).store(SESSION_STORE);

    manager.setActivity('transcription', { enabled: true });
    await waitForCondition({
      condition: () => store.getAll()[activityKey('transcription')] !== undefined,
      timeout: 3_000,
    });

    await store.set(activityKey('meeting'), { meetingId: 'echo://space/meeting' });
    expect(registry.get(manager.activityAtom('meeting'))).toEqual({ meetingId: 'echo://space/meeting' });
    expect(registry.get(manager.stateAtom).call.activities?.meeting).toEqual({ meetingId: 'echo://space/meeting' });

    await manager.close();
  });

  test('a seeded state replaces the live call, and live changes do not reach it', async ({ expect }) => {
    const { manager, media, joins, registry } = await setup();
    manager.setRoomId(ROOM_ID);
    await manager.join();
    const seeded: GlobalState = {
      call: { roomId: 'seeded-room', joined: true, users: [{ id: 'bob', name: 'Bob' }] },
      media: { connection: 'idle', audio: true, video: false, screenshare: false, speaking: false },
      tracks: { pulledAudioTracks: {}, pulledVideoStreams: {} },
    };
    manager._setState(seeded);
    expect(registry.get(manager.stateAtom)).toBe(seeded);

    // The live roster and the manager's own state change underneath the seed.
    meetingOf(joins[0]).setRemoteParticipants([
      { id: 'remote-peer', customParticipantId: REMOTE_DEVICE, name: IdentityDid.random() },
    ]);
    manager.setRaisedHand(true);
    expect(registry.get(media.remoteParticipants).map(({ device }) => device)).toEqual([REMOTE_DEVICE]);
    expect(registry.get(manager.usersAtom).map(({ id }) => id)).toEqual(['bob']);
    expect(registry.get(manager.roomIdAtom)).toBe('seeded-room');
    expect(registry.get(manager.raisedHandAtom)).toBe(false);
    expect(registry.get(manager.audioEnabledAtom)).toBe(true);

    await manager.close();
  });

  test('silencing a participant is kept per participant and undone by unsilencing', async ({ expect }) => {
    const { manager, registry } = await setup();
    const silenced = () => [...registry.get(manager.silencedAtom)];
    expect(silenced()).toEqual([]);

    manager.setSilenced('bob', true);
    manager.setSilenced('carol', true);
    expect(silenced()).toEqual(['bob', 'carol']);

    manager.setSilenced('bob', false);
    expect(silenced()).toEqual(['carol']);

    await manager.close();
  });

  test("moves to the room's oldest meeting when two devices raced into an empty room", async ({ expect }) => {
    const { manager, joins } = await setup({ roomMeeting: 'meeting-oldest' });
    manager.setRoomId(ROOM_ID);
    await manager.join();

    expect(joins.map(({ options }) => options.meetingId)).toEqual([undefined, 'meeting-oldest']);
    expect(isOpen(joins[0])).toBe(false);
    expect(isOpen(joins[1])).toBe(true);

    await manager.close();
  });

  test("re-checks the room's meeting while alone, in case a racer's meeting was listed late", async ({ expect }) => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    try {
      const { manager, joins, room } = await setup();
      manager.setRoomId(ROOM_ID);
      await manager.join();
      expect(joins).toHaveLength(1);

      room.meeting = 'meeting-racer';
      await vi.advanceTimersByTimeAsync(5_000);
      await vi.waitFor(() => expect(joins).toHaveLength(2));
      expect(joins[1].options.meetingId).toBe('meeting-racer');
      expect(isOpen(joins[1])).toBe(true);

      await manager.close();
    } finally {
      vi.useRealTimers();
    }
  });

  test("does not re-check the room's meeting once someone else is in its meeting", async ({ expect }) => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    try {
      const { manager, joins, room, found } = await setup();
      manager.setRoomId(ROOM_ID);
      await manager.join();
      meetingOf(joins[0]).setRemoteParticipants([{ id: 'remote-peer', customParticipantId: REMOTE_DEVICE }]);
      const lookups = found.length;

      room.meeting = 'meeting-racer';
      await vi.advanceTimersByTimeAsync(20_000);
      expect(found).toHaveLength(lookups);
      expect(joins).toHaveLength(1);

      await manager.close();
    } finally {
      vi.useRealTimers();
    }
  });

  test("stays in its meeting when the room's oldest cannot be joined", async ({ expect }) => {
    const { manager, joins } = await setup({ roomMeeting: 'meeting-gone', unreachable: 'meeting-gone' });
    manager.setRoomId(ROOM_ID);
    await manager.join();

    expect(joins.map(({ options }) => options.meetingId)).toEqual([undefined, 'meeting-gone', 'meeting-1']);
    expect(isOpen(joins[2])).toBe(true);
    expect(manager.joined).toBe(true);

    await manager.close();
  });

  test("stays in its meeting when the SDK cannot connect to the room's oldest", async ({ expect }) => {
    const { manager, joins } = await setup({ roomMeeting: 'meeting-gone', failConnect: 'meeting-gone' });
    manager.setRoomId(ROOM_ID);
    await manager.join();

    expect(joins.map(({ options }) => options.meetingId)).toEqual([undefined, 'meeting-gone', 'meeting-1']);
    expect(isOpen(joins[2])).toBe(true);

    await manager.close();
  });

  test('emits only the final text of its own speech, in order', async ({ expect }) => {
    const { manager, joins } = await setup();
    manager.setRoomId(ROOM_ID);
    const segments: ContentBlock.Transcript[] = [];
    manager.transcript.on((segment) => {
      segments.push(segment);
    });
    await manager.join();

    const meeting = meetingOf(joins[0]);
    const say = (
      id: string,
      transcript: string,
      started: string,
      options: { partial?: boolean; peerId?: string } = {},
    ) =>
      meeting.emitTranscript({
        id,
        name: 'did:halo:self',
        peerId: options.peerId ?? 'self-peer',
        transcript,
        isPartialTranscript: options.partial ?? false,
        date: new Date(started),
      });
    say('s1', 'hello', '2026-11-10T12:00:00.000Z', { partial: true });
    say('s1', 'hello there ', '2026-11-10T12:00:00.000Z');
    say('s2', 'not mine', '2026-11-10T12:00:01.000Z', { peerId: 'other-peer' });
    say('s3', '   ', '2026-11-10T12:00:01.500Z');
    say('s4', 'and again', '2026-11-10T12:00:02.000Z');

    expect(segments).toEqual([
      { _tag: 'transcript', started: '2026-11-10T12:00:00.000Z', text: 'hello there' },
      { _tag: 'transcript', started: '2026-11-10T12:00:02.000Z', text: 'and again' },
    ]);

    await manager.leave();
    say('s5', 'after leaving', '2026-11-10T12:00:03.000Z');
    expect(segments).toHaveLength(2);
    await manager.close();
  });

  test('leaves when the meeting ends and rejoins it when the connection is lost', async ({ expect }) => {
    const { manager, joins } = await setup();
    manager.setRoomId(ROOM_ID);
    await manager.join();

    meetingOf(joins[0]).emitRoomLeft('disconnected');
    await waitForCondition({ condition: () => joins.length === 2, timeout: 3_000 });
    expect(joins[1].options.meetingId).toBe('meeting-1');
    expect(manager.joined).toBe(true);

    meetingOf(joins[1]).emitRoomLeft('ended');
    await waitForCondition({ condition: () => !manager.joined, timeout: 3_000 });
    expect(isOpen(joins[1])).toBe(false);

    await manager.close();
  });

  test("the lobby count reuses the room's meeting and resolves it again after a minute", async ({ expect }) => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      const { manager, found, counted } = await setup({ roomMeeting: 'meeting-room', roster: liveRoster(3) });

      expect(await manager.peek(ROOM_ID)).toBe(3);
      expect(await manager.peek(ROOM_ID)).toBe(3);
      expect(found).toEqual([ROOM_ID]);
      expect(counted).toEqual(['meeting-room', 'meeting-room']);

      vi.advanceTimersByTime(61_000);
      await manager.peek(ROOM_ID);
      expect(found).toEqual([ROOM_ID, ROOM_ID]);

      await manager.close();
    } finally {
      vi.useRealTimers();
    }
  });

  test('a room with no meeting counts nobody and is asked again on the next count', async ({ expect }) => {
    const { manager, found, counted } = await setup({ roster: liveRoster(3) });

    expect(await manager.peek(ROOM_ID)).toBe(0);
    expect(await manager.peek(ROOM_ID)).toBe(0);
    expect(found).toEqual([ROOM_ID, ROOM_ID]);
    expect(counted).toEqual([]);

    await manager.close();
  });
  test("the lobby shows 0 while the roster is read, then the meeting's count", async ({ expect }) => {
    const listGate = new Trigger();
    const { manager, registry, counted } = await setup({
      roomMeeting: 'meeting-room',
      roster: liveRoster(2),
      listGate,
    });
    const count = () => registry.get(manager.lobbyCountAtom(ROOM_ID));

    expect(count()).toBe(0);
    const peek = manager.peek(ROOM_ID);
    await waitForCondition({ condition: () => counted.length === 1, timeout: 1_000 });
    expect(count()).toBe(0);

    listGate.wake();
    expect(await peek).toBe(2);
    expect(count()).toBe(2);
    expect(registry.get(manager.lobbyCountAtom('echo:/another-room'))).toBe(0);

    await manager.close();
  });

  test('the lobby shows 0 when calls-service cannot say', async ({ expect }) => {
    const { manager, registry } = await setup({ roomMeeting: 'meeting-room' });

    expect(await manager.peek(ROOM_ID)).toBeUndefined();
    expect(registry.get(manager.lobbyCountAtom(ROOM_ID))).toBe(0);

    await manager.close();
  });

  test("a join shows the lobby's roster until RealtimeKit's replaces it, with no second roster read", async ({
    expect,
  }) => {
    const remoteDid = IdentityDid.random();
    const connectGate = new Trigger();
    const { manager, joins, registry, counted } = await setup({
      roomMeeting: 'meeting-room',
      roster: [
        { deviceKey: REMOTE_DEVICE, name: remoteDid },
        { deviceKey: 'dxos-agent-meeting-1', name: 'did:halo:agent' },
        // This device's earlier session, which the session has not yet closed.
        { deviceKey: SELF_DEVICE, name: 'did:halo:self' },
      ],
      connectGate,
    });
    const users = () => registry.get(manager.usersAtom);

    expect(await manager.peek(ROOM_ID)).toBe(3);
    manager.setRoomId(ROOM_ID);
    const joined = manager.join();

    // Named from the DID before any presence is shared, with no media yet; the agent is Kai; self once, last.
    await waitForCondition({ condition: () => users().length === 3, timeout: 3_000 });
    expect(users()).toEqual([
      expect.objectContaining({
        id: REMOTE_DEVICE,
        name: generateName(arrayToHex(IdentityDid.decode(remoteDid).buffer)),
        did: remoteDid,
        tracks: { audioEnabled: false, videoEnabled: false, screenshareEnabled: false },
      }),
      expect.objectContaining({ id: 'dxos-agent-meeting-1', name: 'Kai' }),
      expect.objectContaining({ id: SELF_DEVICE, name: 'Tester' }),
    ]);

    connectGate.wake();
    await joined;
    // Connected: RealtimeKit's roster, empty here, is the truth.
    expect(users().map(({ id }) => id)).toEqual([SELF_DEVICE]);
    // The device joined the room's meeting, the one the lobby counted.
    expect(joins.at(-1)?.meetingId).toBe('meeting-room');
    meetingOf(joins[joins.length - 1]).setRemoteParticipants([
      { id: 'remote-peer', customParticipantId: REMOTE_DEVICE, name: remoteDid, videoEnabled: true },
    ]);
    expect(users().map(({ id }) => id)).toEqual([REMOTE_DEVICE, SELF_DEVICE]);
    expect(users()[0].tracks?.videoEnabled).toBe(true);

    // The roster is read once, for the lobby; once connected it is dropped, and a count read then is not kept.
    expect(counted).toEqual(['meeting-room']);
    expect(registry.get(manager.lobbyCountAtom(ROOM_ID))).toBe(0);
    await manager.peek(ROOM_ID);
    expect(registry.get(manager.lobbyCountAtom(ROOM_ID))).toBe(0);

    await manager.close();
  });

  test("a join names the lobby's roster by the display names of the room's space members", async ({ expect }) => {
    const remoteDid = IdentityDid.random();
    const connectGate = new Trigger();
    const members = Atom.make<readonly Pick<SpaceMember, 'identity'>[]>([]);
    const { manager, registry, joins } = await setup({
      roomMeeting: 'meeting-room',
      roster: [{ deviceKey: REMOTE_DEVICE, name: remoteDid }],
      connectGate,
      members: (roomId) => (roomId === ROOM_ID ? members : Atom.make([])),
    });
    const users = () => registry.get(manager.usersAtom);
    const remoteName = () => users().find(({ id }) => id === REMOTE_DEVICE)?.name;

    await manager.peek(ROOM_ID);
    manager.setRoomId(ROOM_ID);
    const joined = manager.join();
    await waitForCondition({ condition: () => users().length === 2, timeout: 3_000 });
    // Until the space's members load, the name is generated from the DID.
    expect(remoteName()).toBe(generateName(arrayToHex(IdentityDid.decode(remoteDid).buffer)));
    registry.set(members, [
      { identity: createBuf(IdentitySchema, { did: remoteDid, profile: { displayName: 'test+d' } }) },
    ]);
    expect(remoteName()).toBe('test+d');

    connectGate.wake();
    await joined;
    // RealtimeKit's roster, before the participant's presence arrives, keeps the member's name.
    meetingOf(joins[joins.length - 1]).setRemoteParticipants([
      { id: 'remote-peer', customParticipantId: REMOTE_DEVICE, name: remoteDid },
    ]);
    expect(remoteName()).toBe('test+d');

    await manager.close();
  });

  describe('the agent this device expects', () => {
    const AGENT_DEVICE = 'dxos-agent-meeting-1';
    const agentPeer = { id: 'agent-peer', customParticipantId: AGENT_DEVICE, name: 'did:halo:agent' };

    /** The joined call, and its agent tiles as id and transition. */
    const joinedCall = async () => {
      const { manager, joins, registry } = await setup();
      manager.setRoomId(ROOM_ID);
      await manager.join();
      const meeting = meetingOf(joins[0]);
      const agentTiles = () =>
        registry
          .get(manager.usersAtom)
          .filter(({ name }) => name === 'Kai')
          .map(({ id, transition }) => ({ id, transition }));
      return { manager, meeting, agentTiles };
    };

    test("shows Kai joining at once, and Kai's own tile once RealtimeKit lists it", async ({ expect }) => {
      const { manager, meeting, agentTiles } = await joinedCall();

      manager.expectAgent('joining');
      expect(agentTiles()).toEqual([{ id: AGENT_JOINING_ID, transition: 'joining' }]);

      meeting.setRemoteParticipants([agentPeer]);
      expect(agentTiles()).toEqual([{ id: AGENT_DEVICE, transition: undefined }]);

      // Met, the expectation is gone: an agent that leaves later is not shown joining again.
      meeting.setRemoteParticipants([]);
      expect(agentTiles()).toEqual([]);

      await manager.close();
    });

    test('shows Kai leaving at once, and no tile once RealtimeKit drops it', async ({ expect }) => {
      const { manager, meeting, agentTiles } = await joinedCall();
      meeting.setRemoteParticipants([agentPeer]);

      manager.expectAgent('leaving');
      expect(agentTiles()).toEqual([{ id: AGENT_DEVICE, transition: 'leaving' }]);

      meeting.setRemoteParticipants([]);
      expect(agentTiles()).toEqual([]);

      // An agent that joins later, another device's start, is shown as it is.
      meeting.setRemoteParticipants([agentPeer]);
      expect(agentTiles()).toEqual([{ id: AGENT_DEVICE, transition: undefined }]);

      await manager.close();
    });

    test('an expectation RealtimeKit does not meet in time gives way to the roster', async ({ expect }) => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      try {
        const { manager, meeting, agentTiles } = await joinedCall();

        manager.expectAgent('joining');
        await vi.advanceTimersByTimeAsync(AGENT_TRANSITION_TIMEOUT - 1);
        expect(agentTiles()).toEqual([{ id: AGENT_JOINING_ID, transition: 'joining' }]);
        await vi.advanceTimersByTimeAsync(1);
        expect(agentTiles()).toEqual([]);

        meeting.setRemoteParticipants([agentPeer]);
        manager.expectAgent('leaving');
        await vi.advanceTimersByTimeAsync(AGENT_TRANSITION_TIMEOUT);
        expect(agentTiles()).toEqual([{ id: AGENT_DEVICE, transition: undefined }]);

        await manager.close();
      } finally {
        vi.useRealTimers();
      }
    });

    test('a cancelled expectation clears at once, unless a later one replaced it', async ({ expect }) => {
      const { manager, agentTiles } = await joinedCall();

      manager.expectAgent('joining').cancel();
      expect(agentTiles()).toEqual([]);

      const first = manager.expectAgent('joining');
      const second = manager.expectAgent('joining');
      first.cancel();
      expect(agentTiles()).toEqual([{ id: AGENT_JOINING_ID, transition: 'joining' }]);
      second.cancel();
      expect(agentTiles()).toEqual([]);

      await manager.close();
    });

    test('leaving the call drops the expectation, and none is set outside a call', async ({ expect }) => {
      const { manager, agentTiles } = await joinedCall();
      manager.expectAgent('joining');

      await manager.leave();
      manager.expectAgent('joining');
      await manager.join();
      expect(agentTiles()).toEqual([]);

      await manager.close();
    });
  });
});

describe('mergeSimulation', () => {
  const live: GlobalState = {
    call: { roomId: ROOM_ID, joined: false, users: [] },
    media: { connection: 'idle', audio: true, video: false, screenshare: false, speaking: false },
    tracks: { pulledAudioTracks: {}, pulledVideoStreams: {} },
  };
  const self: UserState = { id: SELF_DEVICE, name: 'Tester' };
  const simulated: SimulatedCall = {
    joined: true,
    users: [{ id: 'simulated-0', name: 'Lucía', speaking: true }],
    pulledVideoStreams: {},
    pulledAudioTracks: {},
  };

  test('shows the simulated participants, then self, once the local user has joined', ({ expect }) => {
    expect(mergeSimulation(live, simulated, self).call).toMatchObject({
      roomId: ROOM_ID,
      joined: true,
      self,
      users: [simulated.users[0], self],
    });
  });

  test('shows no tiles before the local user joins', ({ expect }) => {
    expect(mergeSimulation(live, { ...simulated, joined: false }, self).call.users).toEqual([]);
    expect(mergeSimulation(live, simulated, undefined).call.users).toEqual([]);
  });

  test('leaves the snapshot it merged unchanged', ({ expect }) => {
    const merged = mergeSimulation(live, simulated, self);
    expect(merged.call.users).not.toBe(simulated.users);
    expect(simulated.users).toHaveLength(1);
    expect(live.call.users).toEqual([]);
  });
});

const identity: Pick<Identity.ServiceApi, 'subscribe' | 'getDevicesSnapshot'> = {
  subscribe: (callback) => {
    callback(Option.some({ did: IdentityDid.random(), displayName: 'Tester' }));
    return () => {};
  },
  getDevicesSnapshot: () => [{ key: SELF_DEVICE, current: true }],
};

const liveRoster = (count: number): LiveMeetingParticipant[] =>
  Array.from({ length: count }, (_, index) => ({ deviceKey: `device-${index}`, name: IdentityDid.random() }));

type Join = { options: JoinCallRoomRequest; meetingId: string; meeting?: FakeMeeting };

/** True while the join's meeting is the one the device is in. */
const isOpen = (join: Join): boolean => join.meeting !== undefined && !join.meeting.left;

const meetingOf = (join: Join): FakeMeeting => {
  invariant(join.meeting, 'the join opened no meeting');
  return join.meeting;
};

type SetupOptions = {
  /** What calls-service names as the room's meeting once the device has joined. */
  roomMeeting?: string;
  /** A meeting calls-service refuses to join. */
  unreachable?: string;
  /** A meeting calls-service grants but the SDK cannot connect to. */
  failConnect?: string;
  /** Who calls-service lists in the room's meeting; undefined when it cannot say. */
  roster?: LiveMeetingParticipant[];
  /** Holds each roster read until it is opened. */
  listGate?: Trigger;
  /** Holds the SDK's connect until it is opened, so a test sees the call before RealtimeKit's roster arrives. */
  connectGate?: Trigger;
  /** The members of each room's space. */
  members?: CallManagerOptions['members'];
};

const setup = async ({
  roomMeeting,
  unreachable,
  failConnect,
  roster,
  listGate,
  connectGate,
  members,
}: SetupOptions = {}) => {
  // What calls-service answers for the room's meeting; a test changes it to stand in for a racer's late listing.
  const room = { meeting: roomMeeting };
  const registry = AtomRegistry.make();
  // Each join request, and the meeting its token opened if calls-service let it join.
  const joins: Join[] = [];
  const found: string[] = [];
  const counted: string[] = [];
  const session = new RealtimeKitSessionImpl(async (authToken) => {
    const join = joins[Number(authToken)];
    await connectGate?.wait();
    if (join.meetingId === failConnect) {
      throw new Error('the SDK could not connect');
    }
    join.meeting = new FakeMeeting(join.meetingId, 'self-peer', join.options.deviceKey);
    return join.meeting;
  });
  const media = new MediaServiceImpl({ session, registry });
  await media.open();
  const manager = new CallManager({
    registry,
    identity,
    session,
    media,
    joinRoom: async (options) => {
      const meetingId = options.meetingId ?? `meeting-${joins.length + 1}`;
      joins.push({ options, meetingId });
      if (options.meetingId !== undefined && options.meetingId === unreachable) {
        throw new Error(`meeting ${options.meetingId} is gone`);
      }
      return { meetingId, authToken: String(joins.length - 1) };
    },
    findRoomMeeting: async (roomId) => {
      found.push(roomId);
      return room.meeting ?? joins.at(-1)?.meetingId;
    },
    listMeetingParticipants: async (meetingId) => {
      counted.push(meetingId);
      await listGate?.wait();
      return roster;
    },
    members,
  });
  await manager.open();
  return { manager, media, joins, registry, found, counted, room };
};
