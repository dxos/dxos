//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { Context } from '@dxos/context';
import { type EdgeRequestArgs } from '@dxos/edge-client/http';
import { EdgeCallFailedError } from '@dxos/protocols';

import { CallsServiceClient } from './calls-service-client.ts';

type Request = { route: string; body?: unknown };

/** A fake EDGE answering calls-service's proxy by `METHOD path`; an unrouted call throws, as its 404 would. */
const fakeEdge = (answers: Record<string, unknown>) => {
  const requests: Request[] = [];
  const client = new CallsServiceClient({
    request: async (_ctx: Context, path: string, { method, body }: EdgeRequestArgs) => {
      const route = `${method} ${path.replace(/^\/calls\/realtimekit/, '')}`;
      requests.push({ route, body });
      if (!(route in answers)) {
        throw new Error(`unrouted ${route}`);
      }
      const answer = answers[route];
      if (answer instanceof Error) {
        throw answer;
      }
      return answer;
    },
  });
  return { client, requests };
};

const ctx = Context.default();

describe('CallsServiceClient', () => {
  test('a first joiner creates the room meeting and adds itself', async ({ expect }) => {
    const { client, requests } = fakeEdge({
      'GET /meetings?search=echo%3A%2Froom&status=ACTIVE&per_page=50': [{ id: 'other', title: 'echo:/room/child' }],
      'POST /meetings': { id: 'meeting-1', title: 'echo:/room' },
      'GET /meetings/meeting-1/participants?page_no=1&per_page=100': [],
      'POST /meetings/meeting-1/participants': { id: 'participant-1', token: 'auth-token' },
    });

    expect(await client.joinCallRoom(ctx, { roomId: 'echo:/room', deviceKey: 'device' })).toEqual({
      meetingId: 'meeting-1',
      authToken: 'auth-token',
    });
    expect(requests.find(({ route }) => route === 'POST /meetings')?.body).toEqual({ title: 'echo:/room' });
    expect(requests.at(-1)?.body).toEqual({ custom_participant_id: 'device' });
  });

  test('a guest joins under an id of its own and asks for its name', async ({ expect }) => {
    const { client, requests } = fakeEdge({
      'GET /meetings?search=echo%3A%2Froom&status=ACTIVE&per_page=50': [{ id: 'meeting-1', title: 'echo:/room' }],
      'GET /meetings/meeting-1/participants?page_no=1&per_page=100': [{ id: 'self', custom_participant_id: 'device' }],
      'POST /meetings/meeting-1/participants': { id: 'participant-2', token: 'guest-token' },
    });

    expect(
      await client.joinCallRoom(ctx, { roomId: 'echo:/room', deviceKey: 'guest-astrid', guestName: 'Astrid Holm' }),
    ).toEqual({ meetingId: 'meeting-1', authToken: 'guest-token' });
    expect(requests.at(-1)?.body).toEqual({ custom_participant_id: 'guest-astrid', guest_name: 'Astrid Holm' });
  });

  test('a meeting with no creation time is never taken for the oldest', async ({ expect }) => {
    const { client } = fakeEdge({
      'GET /meetings?search=echo%3A%2Froom&status=ACTIVE&per_page=50': [
        { id: 'undated', title: 'echo:/room' },
        { id: 'dated', title: 'echo:/room', created_at: '2026-11-10T10:00:00Z' },
      ],
    });

    expect(await client.findCallRoomMeeting(ctx, 'echo:/room')).toBe('dated');
  });

  test('joiners without a meeting id converge on the oldest meeting with the title', async ({ expect }) => {
    const { client, requests } = fakeEdge({
      'GET /meetings?search=echo%3A%2Froom&status=ACTIVE&per_page=50': [
        { id: 'newer', title: 'echo:/room', created_at: '2026-11-10T10:00:01Z' },
        { id: 'older', title: 'echo:/room', created_at: '2026-11-10T10:00:00Z' },
      ],
      'GET /meetings/older/participants?page_no=1&per_page=100': [],
      'POST /meetings/older/participants': { id: 'participant-1', token: 'auth-token' },
    });

    expect((await client.joinCallRoom(ctx, { roomId: 'echo:/room', deviceKey: 'device' })).meetingId).toBe('older');
    expect(requests.some(({ route }) => route === 'POST /meetings')).toBe(false);
  });

  test('findCallRoomMeeting returns the oldest meeting with the exact title and creates none', async ({ expect }) => {
    const { client, requests } = fakeEdge({
      'GET /meetings?search=echo%3A%2Froom&status=ACTIVE&per_page=50': [
        { id: 'newer', title: 'echo:/room', created_at: '2026-11-10T10:00:01Z' },
        { id: 'child', title: 'echo:/room/child', created_at: '2026-11-10T09:00:00Z' },
        { id: 'older', title: 'echo:/room', created_at: '2026-11-10T10:00:00Z' },
      ],
    });

    expect(await client.findCallRoomMeeting(ctx, 'echo:/room')).toBe('older');
    expect(requests.map(({ route }) => route)).toEqual([
      'GET /meetings?search=echo%3A%2Froom&status=ACTIVE&per_page=50',
    ]);
  });

  test('findCallRoomMeeting returns undefined for a room with no meeting', async ({ expect }) => {
    const { client, requests } = fakeEdge({
      'GET /meetings?search=echo%3A%2Froom&status=ACTIVE&per_page=50': [],
    });

    expect(await client.findCallRoomMeeting(ctx, 'echo:/room')).toBeUndefined();
    expect(requests).toHaveLength(1);
  });

  test('a returning participant refreshes its token rather than adding another', async ({ expect }) => {
    const { client, requests } = fakeEdge({
      'GET /meetings?search=echo%3A%2Froom&status=ACTIVE&per_page=50': [{ id: 'meeting-1', title: 'echo:/room' }],
      'GET /meetings/meeting-1/participants?page_no=1&per_page=100': Array.from({ length: 100 }, (_, index) => ({
        id: `p-${index}`,
        custom_participant_id: `d-${index}`,
      })),
      'GET /meetings/meeting-1/participants?page_no=2&per_page=100': [
        { id: 'participant-1', custom_participant_id: 'device' },
      ],
      'POST /meetings/meeting-1/participants/participant-1/token': { token: 'refreshed-token' },
    });

    expect(
      await client.joinCallRoom(ctx, { roomId: 'echo:/room', meetingId: 'meeting-1', deviceKey: 'device' }),
    ).toEqual({ meetingId: 'meeting-1', authToken: 'refreshed-token' });
    expect(requests.some(({ route }) => route === 'POST /meetings/meeting-1/participants')).toBe(false);
  });

  test("an agreed meeting that is not the room's is refused", async ({ expect }) => {
    const { client, requests } = fakeEdge({
      'GET /meetings?search=echo%3A%2Froom&status=ACTIVE&per_page=50': [
        { id: 'meeting-1', title: 'echo:/room' },
        { id: 'elsewhere', title: 'echo:/room/child' },
      ],
    });

    await expect(
      client.joinCallRoom(ctx, { roomId: 'echo:/room', meetingId: 'elsewhere', deviceKey: 'device' }),
    ).rejects.toThrow('not an active meeting of this room');
    expect(requests.some(({ route }) => route.includes('/participants'))).toBe(false);
  });

  test('an identity transcribes in its own meeting', async ({ expect }) => {
    const { client } = fakeEdge({
      'GET /meetings?search=transcription%3Adid%3Ahalo%3Aabc&status=ACTIVE&per_page=50': [
        { id: 'solo', title: 'transcription:did:halo:abc' },
      ],
      'GET /meetings/solo/participants?page_no=1&per_page=100': [],
      'POST /meetings/solo/participants': { id: 'participant-1', token: 'solo-token' },
    });

    expect(await client.joinTranscription(ctx, 'did:halo:abc')).toEqual({ meetingId: 'solo', authToken: 'solo-token' });
  });

  test('an answer of the wrong shape fails the join', async ({ expect }) => {
    const { client } = fakeEdge({ 'GET /meetings?search=room&status=ACTIVE&per_page=50': { not: 'a list' } });
    await expect(client.joinCallRoom(ctx, { roomId: 'room', deviceKey: 'device' })).rejects.toThrow();
  });

  test('counts who is in a meeting now', async ({ expect }) => {
    const { client, requests } = fakeEdge({
      'GET /meetings/meeting-1/active-session': { id: 'session-1' },
      'GET /sessions/session-1/participants?page_no=1&per_page=100&include_peer_events=true': {
        participants: [
          { custom_participant_id: 'a', left_at: null },
          { custom_participant_id: 'b', left_at: '2026-12-10T10:00:00Z' },
          { custom_participant_id: 'dxos-agent-transcription' },
        ],
      },
    });

    expect(await client.countMeetingParticipants(ctx, 'meeting-1')).toBe(2);
    expect(requests).toHaveLength(2);
  });

  test("lists who is in a meeting now by device and RealtimeKit's name", async ({ expect }) => {
    const { client, requests } = fakeEdge({
      'GET /meetings/meeting-1/active-session': { id: 'session-1' },
      'GET /sessions/session-1/participants?page_no=1&per_page=100&include_peer_events=true': {
        participants: [
          { custom_participant_id: 'a', display_name: 'did:halo:a', left_at: null },
          { custom_participant_id: 'b', display_name: 'did:halo:b', left_at: '2026-12-10T10:00:00Z' },
          { custom_participant_id: 'dxos-agent-transcription' },
        ],
      },
    });

    expect(await client.listMeetingParticipants(ctx, 'meeting-1')).toEqual([
      { deviceKey: 'a', name: 'did:halo:a' },
      { deviceKey: 'dxos-agent-transcription' },
    ]);
    expect(requests).toHaveLength(2);
  });

  test('a participant with a connection that never left is in the meeting, whatever its row says', async ({
    expect,
  }) => {
    // RealtimeKit's answer for an agent that reconnected: the new connection joined before the old one left, so the
    // row took the old connection's leave time while the new one is still in the call.
    const peer = (peer_id: string, event_name: string) => ({ peer_id, event_name });
    const { client } = fakeEdge({
      'GET /meetings/meeting-1/active-session': { id: 'session-1' },
      'GET /sessions/session-1/participants?page_no=1&per_page=100&include_peer_events=true': {
        participants: [
          {
            custom_participant_id: 'dxos-agent-transcription',
            display_name: 'Kai',
            left_at: '2026-12-14T16:16:40.867Z',
            peer_events: [
              peer('conn-1', 'PEER_JOINING'),
              peer('conn-2', 'PEER_JOINING'),
              peer('conn-1', 'PEER_LEAVING'),
              peer('conn-3', 'PEER_JOINING'),
              peer('conn-2', 'PEER_LEAVING'),
            ],
          },
          {
            custom_participant_id: 'b',
            display_name: 'did:halo:b',
            left_at: null,
            peer_events: [peer('conn-4', 'PEER_JOINING'), peer('conn-4', 'PEER_LEAVING')],
          },
        ],
      },
    });

    expect(await client.listMeetingParticipants(ctx, 'meeting-1')).toEqual([
      { deviceKey: 'dxos-agent-transcription', name: 'Kai' },
    ]);
  });

  test('a meeting with no session has nobody in it', async ({ expect }) => {
    const { client } = fakeEdge({ 'GET /meetings/meeting-1/active-session': null });
    expect(await client.countMeetingParticipants(ctx, 'meeting-1')).toBe(0);
    expect(await client.listMeetingParticipants(ctx, 'meeting-1')).toEqual([]);
  });

  test('a refused session read leaves the count unknown rather than zero', async ({ expect }) => {
    // calls-service answers 502 for any RealtimeKit refusal: a rate limit or an outage, not an empty room.
    const { client } = fakeEdge({
      'GET /meetings/meeting-1/active-session': new EdgeCallFailedError({ message: 'refused', status: 502 }),
    });
    expect(await client.countMeetingParticipants(ctx, 'meeting-1')).toBeUndefined();
  });

  test('an EDGE without the session routes cannot count', async ({ expect }) => {
    const { client } = fakeEdge({
      'GET /meetings/meeting-1/active-session': new EdgeCallFailedError({ message: 'not allowed', status: 404 }),
    });
    expect(await client.countMeetingParticipants(ctx, 'meeting-1')).toBeUndefined();
  });
  test('starts a meeting listener with the Meeting object, and stops it with the object in the query', async ({
    expect,
  }) => {
    const meeting = 'echo://SPACE/01JMEETING';
    const { client, requests } = fakeEdge({
      'POST /meetings/meeting-1/listener': { pid: 'pid-1' },
      [`DELETE /meetings/meeting-1/listener?meeting=${encodeURIComponent(meeting)}`]: { stopped: ['pid-1'] },
    });

    expect(await client.startMeetingListener(ctx, { meetingId: 'meeting-1', meeting })).toEqual({ pid: 'pid-1' });
    expect(await client.stopMeetingListener(ctx, { meetingId: 'meeting-1', meeting })).toEqual({ stopped: ['pid-1'] });
    expect(requests).toEqual([
      { route: 'POST /meetings/meeting-1/listener', body: { meeting } },
      { route: `DELETE /meetings/meeting-1/listener?meeting=${encodeURIComponent(meeting)}`, body: undefined },
    ]);
  });

  test('a refused listener start surfaces the failure', async ({ expect }) => {
    const { client } = fakeEdge({
      'POST /meetings/meeting-1/listener': new EdgeCallFailedError({
        message: 'Not a member of the space.',
        status: 403,
      }),
    });
    await expect(
      client.startMeetingListener(ctx, { meetingId: 'meeting-1', meeting: 'echo://S/01J' }),
    ).rejects.toThrow();
  });
});
