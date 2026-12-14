//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Fiber from 'effect/Fiber';
import * as Stream from 'effect/Stream';
import { describe, test } from 'vitest';

import { waitForCondition } from '@dxos/async';
import {
  type RealtimeKitMeeting,
  type RealtimeKitRemoteParticipant,
  RealtimeKitSessionImpl,
  type RealtimeKitTranscript,
} from '@dxos/av';
import { CallsServiceClient } from '@dxos/client/calls';
import * as Service from '@dxos/compute/Service';
import { type Context } from '@dxos/context';
import * as EffectEx from '@dxos/effect/EffectEx';

import { CallsService } from '#types';

import { makeLocalCallsService } from './local-calls-service.ts';

/** A joined meeting whose transcript events and roster a test drives. */
const fakeMeeting = (meetingId: string, remote: RealtimeKitRemoteParticipant[] = []) => {
  let listener: ((transcript: RealtimeKitTranscript) => void) | undefined;
  const meeting: RealtimeKitMeeting = {
    meetingId,
    self: {
      id: 'self-peer',
      customParticipantId: 'self-device',
      name: 'did:halo:self',
      audioEnabled: true,
      enableAudio: async () => {},
      disableAudio: () => {},
      enableVideo: async () => {},
      disableVideo: () => {},
      enableScreenShare: async () => {},
      disableScreenShare: async () => {},
    },
    getRemoteParticipants: () => remote,
    onMediaChanged: () => () => {},
    onTranscript: (callback) => {
      listener = callback;
      return () => {
        listener = undefined;
      };
    },
    onActiveSpeaker: () => () => {},
    openStore: async () => ({ getAll: () => ({}), set: async () => {}, onChanged: () => () => {} }),
    onRoomLeft: () => () => {},
    getStats: async () => ({ outbound: [] }),
    leave: async () => {},
  };
  const say = (segment: Partial<RealtimeKitTranscript> & Pick<RealtimeKitTranscript, 'id' | 'transcript'>) =>
    listener?.({
      name: 'did:halo:alice',
      peerId: 'alice-peer',
      isPartialTranscript: false,
      date: new Date('2026-12-09T12:00:00Z'),
      ...segment,
    });
  return { meeting, say, listening: () => listener !== undefined };
};

/** A fake EDGE answering calls-service's proxy by `METHOD path`; an unrouted call throws, as its 404 would. */
const fakeEdge = (answers: Record<string, unknown>) => {
  const routes: string[] = [];
  const requests: { route: string; body?: unknown }[] = [];
  const client = new CallsServiceClient({
    request: async (_ctx: Context, path: string, { method, body }: { method?: string; body?: unknown }) => {
      const route = `${method} ${path.replace(/^\/calls\/realtimekit/, '')}`;
      routes.push(route);
      requests.push({ route, body });
      if (!(route in answers)) {
        throw new Error(`unrouted ${route}`);
      }
      return answers[route];
    },
  });
  return { client, routes, requests };
};

const setup = async (meetingId = 'meeting-1', remote: RealtimeKitRemoteParticipant[] = []) => {
  const fake = fakeMeeting(meetingId, remote);
  const session = new RealtimeKitSessionImpl(async () => fake.meeting);
  await session.join('token');
  return { ...fake, session };
};

/** Waits until the stream has subscribed to the session's transcript events. */
const untilListening = (listening: () => boolean) =>
  Effect.promise(() => waitForCondition({ condition: listening, timeout: 1_000 }));

describe('local CallsService', () => {
  test('transcript fails with NotJoined for a meeting the session is not in', async ({ expect }) => {
    const { session } = await setup('meeting-1');
    const service = makeLocalCallsService({ client: () => fakeEdge({}).client, session });

    const error = await EffectEx.runPromise(
      Effect.flip(Stream.runCollect(service.transcript({ meetingId: CallsService.MeetingId.make('meeting-2') }))),
    );

    expect(error).toBeInstanceOf(Service.CallError);
    expect(error.cause).toBeInstanceOf(CallsService.NotJoinedError);
  });

  test('transcript yields every speaker once, final text only', async ({ expect }) => {
    const { session, say, listening } = await setup();
    const service = makeLocalCallsService({ client: () => fakeEdge({}).client, session });

    const segments = await EffectEx.runPromise(
      Effect.gen(function* () {
        const fiber = yield* Effect.forkChild(
          Stream.runCollect(
            service.transcript({ meetingId: CallsService.MeetingId.make('meeting-1') }).pipe(Stream.take(2)),
          ),
        );
        yield* untilListening(listening);
        say({ id: 's1', transcript: 'hel', isPartialTranscript: true });
        say({ id: 's1', transcript: ' hello ' });
        say({ id: 's1', transcript: ' hello ' });
        say({ id: 's2', name: 'did:halo:bob', peerId: 'bob-peer', transcript: 'hi' });
        return yield* Fiber.join(fiber);
      }),
    );

    expect(segments).toEqual([
      { speaker: 'did:halo:alice', text: 'hello', started: '2026-12-09T12:00:00.000Z' },
      { speaker: 'did:halo:bob', text: 'hi', started: '2026-12-09T12:00:00.000Z' },
    ]);
  });

  test('transcript completes when the device leaves the call', async ({ expect }) => {
    const { session, say, listening } = await setup();
    const service = makeLocalCallsService({ client: () => fakeEdge({}).client, session });

    const segments = await EffectEx.runPromise(
      Effect.gen(function* () {
        const fiber = yield* Effect.forkChild(
          Stream.runCollect(service.transcript({ meetingId: CallsService.MeetingId.make('meeting-1') })),
        );
        yield* untilListening(listening);
        say({ id: 's1', transcript: 'before leaving' });
        yield* Effect.promise(() => session.leave());
        return yield* Fiber.join(fiber);
      }),
    );

    expect(segments).toMatchObject([{ text: 'before leaving' }]);
  });

  test('participants reads the session roster while joined', async ({ expect }) => {
    const { session } = await setup('meeting-1', [
      { customParticipantId: 'bob-device', name: 'did:halo:bob', videoEnabled: true },
      { customParticipantId: 'agent', name: 'agent', flags: { hiddenParticipant: true } },
    ]);
    const edge = fakeEdge({});
    const service = makeLocalCallsService({ client: () => edge.client, session });

    const participants = await EffectEx.runPromise(
      service.participants({ meetingId: CallsService.MeetingId.make('meeting-1') }),
    );

    expect(participants).toEqual([
      {
        identity: 'did:halo:self',
        device: 'self-device',
        hidden: false,
        audio: true,
        video: false,
        screenshare: false,
      },
      {
        identity: 'did:halo:bob',
        device: 'bob-device',
        hidden: false,
        audio: false,
        video: true,
        screenshare: false,
      },
      { identity: 'agent', device: 'agent', hidden: true, audio: false, video: false, screenshare: false },
    ]);
    expect(edge.routes).toEqual([]);
  });

  test('participants fails with NotJoined for a meeting the session is not in', async ({ expect }) => {
    const { session } = await setup('meeting-1');
    const service = makeLocalCallsService({ client: () => fakeEdge({}).client, session });

    const error = await EffectEx.runPromise(
      Effect.flip(service.participants({ meetingId: CallsService.MeetingId.make('meeting-2') })),
    );

    expect(error.cause).toBeInstanceOf(CallsService.NotJoinedError);
  });

  test('joinRoom returns a ticket for the room', async ({ expect }) => {
    const { session } = await setup();
    const { client } = fakeEdge({
      'GET /meetings?search=echo%3A%2Froom&status=ACTIVE&per_page=50': [{ id: 'meeting-1', title: 'echo:/room' }],
      'GET /meetings/meeting-1/participants?page_no=1&per_page=100': [],
      'POST /meetings/meeting-1/participants': { id: 'participant-1', token: 'auth-token' },
    });
    const service = makeLocalCallsService({ client: () => client, session });

    const ticket = await EffectEx.runPromise(
      service.joinRoom({ roomId: CallsService.RoomId.make('echo:/room'), deviceKey: 'device' }),
    );

    expect(ticket).toEqual({
      roomId: CallsService.RoomId.make('echo:/room'),
      meetingId: CallsService.MeetingId.make('meeting-1'),
      authToken: 'auth-token',
    });
  });

  test('joinRoom asks calls-service to name a guest', async ({ expect }) => {
    const { session } = await setup();
    const { client, requests } = fakeEdge({
      'GET /meetings?search=echo%3A%2Froom&status=ACTIVE&per_page=50': [{ id: 'meeting-1', title: 'echo:/room' }],
      'GET /meetings/meeting-1/participants?page_no=1&per_page=100': [],
      'POST /meetings/meeting-1/participants': { id: 'participant-2', token: 'guest-token' },
    });
    const service = makeLocalCallsService({ client: () => client, session });

    const ticket = await EffectEx.runPromise(
      service.joinRoom({
        roomId: CallsService.RoomId.make('echo:/room'),
        deviceKey: 'guest-astrid',
        guestName: 'Astrid Holm',
      }),
    );

    expect(ticket.authToken).toBe('guest-token');
    expect(requests.at(-1)?.body).toEqual({ custom_participant_id: 'guest-astrid', guest_name: 'Astrid Holm' });
  });

  test('findMeeting returns the room meeting', async ({ expect }) => {
    const { session } = await setup();
    const { client } = fakeEdge({
      'GET /meetings?search=echo%3A%2Froom&status=ACTIVE&per_page=50': [{ id: 'meeting-1', title: 'echo:/room' }],
    });
    const service = makeLocalCallsService({ client: () => client, session });

    expect(await EffectEx.runPromise(service.findMeeting({ roomId: CallsService.RoomId.make('echo:/room') }))).toBe(
      'meeting-1',
    );
  });

  test('a calls-service failure is a CallsError', async ({ expect }) => {
    const { session } = await setup();
    const service = makeLocalCallsService({ client: () => fakeEdge({}).client, session });

    const error = await EffectEx.runPromise(
      Effect.flip(service.findMeeting({ roomId: CallsService.RoomId.make('echo:/room') })),
    );

    expect(error.cause).toBeInstanceOf(CallsService.CallsError);
  });
});
