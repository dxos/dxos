//
// Copyright 2026 DXOS.org
//

// @vitest-environment happy-dom

import * as Option from 'effect/Option';
import * as AtomRegistry from 'effect/reactivity/AtomRegistry';
import { describe, test } from 'vitest';

import { Stream, waitForCondition } from '@dxos/async';
import { RealtimeKitSessionImpl } from '@dxos/av';
import { type JoinCallRoomRequest } from '@dxos/client/calls';
import { type Identity } from '@dxos/halo';
import { invariant } from '@dxos/invariant';
import { IdentityDid, PublicKey } from '@dxos/keys';
import { buf } from '@dxos/protocols/buf';
import { ActivitySchema } from '@dxos/protocols/buf/dxos/edge/calls_pb';
import {
  ConnectionState,
  PeerSchema,
  type SwarmResponse,
  SwarmResponseSchema,
} from '@dxos/protocols/buf/dxos/edge/messenger_pb';
import { type ContentBlock } from '@dxos/types';

import { FakeMeeting } from '../testing/fake-meeting.ts';
import { CallManager } from './call-manager.ts';
import { type CallNetworkService, MEETING_ACTIVITY_KEY } from './call-swarm-synchronizer.ts';
import { MediaServiceImpl } from './media-service.ts';
import { type UserState, codec } from './types.ts';

const SELF_DEVICE = PublicKey.random().toHex();
const REMOTE_DEVICE = PublicKey.random().toHex();
const OTHER_DEVICE = PublicKey.random().toHex();
const ROOM_ID = 'echo:/room-under-test';

describe('CallManager', () => {
  test('joins through calls-service and advertises the meeting it got', async ({ expect }) => {
    const { manager, joins, network, advertised } = await setup();
    manager.setRoomId(ROOM_ID);
    await manager.join();

    expect(joins.map(({ options }) => options)).toEqual([
      { roomId: ROOM_ID, meetingId: undefined, deviceKey: SELF_DEVICE },
    ]);
    expect(manager.joined).toBe(true);
    expect(advertised()).toBe('meeting-1');

    // A peer already in the room is asked for its meeting.
    network.setQueryPeers([peer(REMOTE_DEVICE, 'meeting-remote')]);
    await manager.leave();
    await manager.join();
    expect(joins.at(-1)?.options).toEqual({
      roomId: ROOM_ID,
      meetingId: 'meeting-remote',
      deviceKey: SELF_DEVICE,
    });

    await manager.close();
  });

  test('takes the call grid from the RealtimeKit roster, with swarm state merged by device', async ({ expect }) => {
    const { manager, joins, network, registry } = await setup();
    const users = () => registry.get(manager.usersAtom);
    const user = (id: string) => users().find((candidate) => candidate.id === id);
    manager.setRoomId(ROOM_ID);
    await manager.join();
    const meeting = meetingOf(joins[0]);

    // Self shows at once, from local state.
    expect(users().map(({ id }) => id)).toEqual([SELF_DEVICE]);
    expect(registry.get(manager.selfAtom).id).toBe(SELF_DEVICE);

    meeting.setRemoteParticipants([
      { customParticipantId: REMOTE_DEVICE, name: 'did:halo:remote', audioEnabled: true },
    ]);
    expect(user(REMOTE_DEVICE)).toMatchObject({ joined: true, tracks: { audioEnabled: true, videoEnabled: false } });

    // Raised hand and name still travel over the swarm; a swarm peer outside the meeting gets no tile.
    network.emitSwarmEvent(
      swarmEvent([
        peer(SELF_DEVICE),
        peer(REMOTE_DEVICE, undefined, 1, { name: 'Bob', raisedHand: true }),
        peer(OTHER_DEVICE, undefined, 1, { name: 'Carol' }),
      ]),
    );
    await waitForCondition({ condition: () => user(REMOTE_DEVICE)?.raisedHand === true, timeout: 3_000 });
    expect(user(REMOTE_DEVICE)?.name).toBe('Bob');
    expect(user(OTHER_DEVICE)).toBeUndefined();

    // The agent has no swarm presence and still gets a tile.
    meeting.setRemoteParticipants([
      { customParticipantId: REMOTE_DEVICE, name: 'did:halo:remote', audioEnabled: true },
      { customParticipantId: 'dxos-agent-meeting-1', name: 'did:halo:agent' },
    ]);
    expect(user('dxos-agent-meeting-1')).toMatchObject({ name: 'Kai', tracks: { audioEnabled: false } });

    meeting.setRemoteParticipants([{ customParticipantId: 'dxos-agent-meeting-1', name: 'did:halo:agent' }]);
    expect(users().map(({ id }) => id)).toEqual(['dxos-agent-meeting-1', SELF_DEVICE]);

    await manager.leave();
    expect(users()).toEqual([]);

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

  test('moves to the meeting the swarm agreed on when two peers raced into an empty room', async ({ expect }) => {
    const { manager, joins, network } = await setup();
    manager.setRoomId(ROOM_ID);
    await manager.join();
    expect(joins[0].meeting?.meetingId).toBe('meeting-1');

    // The remote peer's advertisement wins last-write-wins (a later version).
    network.emitSwarmEvent(swarmEvent([peer(SELF_DEVICE), peer(REMOTE_DEVICE, 'meeting-remote', 5)]));
    await waitForCondition({ condition: () => joins.length === 2, timeout: 3_000 });

    expect(joins[1].options).toEqual({ roomId: ROOM_ID, meetingId: 'meeting-remote', deviceKey: SELF_DEVICE });
    expect(isOpen(joins[0])).toBe(false);
    expect(isOpen(joins[1])).toBe(true);

    await manager.close();
  });

  test('returns to its meeting when the one the swarm agreed on cannot be joined', async ({ expect }) => {
    const { manager, joins, network, advertised } = await setup({ unreachable: 'meeting-gone' });
    manager.setRoomId(ROOM_ID);
    await manager.join();

    network.emitSwarmEvent(swarmEvent([peer(SELF_DEVICE), peer(REMOTE_DEVICE, 'meeting-gone', 5)]));
    await waitForCondition({ condition: () => joins.length === 4, timeout: 5_000 });

    // One retry of the agreed meeting, then back to our own.
    expect(joins.map(({ options }) => options.meetingId)).toEqual([
      undefined,
      'meeting-gone',
      'meeting-gone',
      'meeting-1',
    ]);
    expect(isOpen(joins[3])).toBe(true);
    expect(manager.joined).toBe(true);
    // Returning does not re-advertise our meeting, which would pull every other peer out of the agreed one.
    expect(advertised()).toBe('meeting-gone');

    // Further state updates do not retry the meeting that failed.
    network.emitSwarmEvent(swarmEvent([peer(SELF_DEVICE), peer(REMOTE_DEVICE, 'meeting-gone', 6)]));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(joins).toHaveLength(4);

    await manager.close();
  });

  test('returns to its meeting when the agreed one is resolved but the SDK cannot connect to it', async ({
    expect,
  }) => {
    const { manager, joins, network } = await setup({ failConnect: 'meeting-gone' });
    manager.setRoomId(ROOM_ID);
    await manager.join();

    network.emitSwarmEvent(swarmEvent([peer(SELF_DEVICE), peer(REMOTE_DEVICE, 'meeting-gone', 5)]));
    await waitForCondition({ condition: () => joins.length === 4, timeout: 5_000 });

    expect(joins.map(({ options }) => options.meetingId)).toEqual([
      undefined,
      'meeting-gone',
      'meeting-gone',
      'meeting-1',
    ]);
    expect(isOpen(joins[3])).toBe(true);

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
});

type MockNetwork = {
  service: CallNetworkService;
  emitSwarmEvent: (event: SwarmResponse) => void;
  setQueryPeers: (peers: SwarmResponse['peers']) => void;
};

const createMockNetwork = (): MockNetwork => {
  let onSwarmEvent: ((event: SwarmResponse) => void) | undefined;
  let queryPeers: SwarmResponse['peers'] = [];
  return {
    service: {
      subscribeSwarmState: () =>
        new Stream<SwarmResponse>(({ next }) => {
          onSwarmEvent = next;
        }),
      joinSwarm: async () => {},
      leaveSwarm: async () => {},
      querySwarm: async () => swarmEvent(queryPeers),
    },
    emitSwarmEvent: (event) => onSwarmEvent?.(event),
    setQueryPeers: (peers) => {
      queryPeers = peers;
    },
  };
};

const identity: Pick<Identity.ServiceApi, 'subscribe' | 'getDevicesSnapshot'> = {
  subscribe: (callback) => {
    callback(Option.some({ did: IdentityDid.random(), displayName: 'Tester' }));
    return () => {};
  },
  getDevicesSnapshot: () => [{ key: SELF_DEVICE, current: true }],
};

type Join = { options: JoinCallRoomRequest; meetingId: string; meeting?: FakeMeeting };

/** True while the join's meeting is the one the device is in. */
const isOpen = (join: Join): boolean => join.meeting !== undefined && !join.meeting.left;

const meetingOf = (join: Join): FakeMeeting => {
  invariant(join.meeting, 'the join opened no meeting');
  return join.meeting;
};

const setup = async ({ unreachable, failConnect }: { unreachable?: string; failConnect?: string } = {}) => {
  const network = createMockNetwork();
  const registry = AtomRegistry.make();
  // Each join request, and the meeting its token opened if calls-service let it join.
  const joins: Join[] = [];
  const session = new RealtimeKitSessionImpl(async (authToken) => {
    const join = joins[Number(authToken)];
    if (join.meetingId === failConnect) {
      throw new Error('the SDK could not connect');
    }
    join.meeting = new FakeMeeting(join.meetingId);
    return join.meeting;
  });
  const media = new MediaServiceImpl({ session, registry });
  await media.open();
  const manager = new CallManager({
    registry,
    identity,
    networkService: network.service,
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
  });
  await manager.open();
  const advertised = (): unknown => registry.get(manager.activityAtom(MEETING_ACTIVITY_KEY))?.payload?.meetingId;
  return { manager, joins, network, advertised, registry };
};

const swarmEvent = (peers: SwarmResponse['peers']): SwarmResponse => buf.create(SwarmResponseSchema, { peers });

/** Encodes a peer entry the way the synchronizer broadcasts it. */
const peer = (id: string, meetingId?: string, version = 1, user: Pick<UserState, 'name' | 'raisedHand'> = {}) =>
  buf.create(PeerSchema, {
    peerKey: id,
    connectionState: ConnectionState.CONNECTED,
    state: codec.encode({
      ...user,
      id,
      joined: true,
      activities: meetingId
        ? {
            [MEETING_ACTIVITY_KEY]: buf.create(ActivitySchema, {
              lamportTimestamp: { id, version },
              payload: { meetingId },
            }),
          }
        : {},
    }),
  });
