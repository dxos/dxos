//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { IdentityDid } from '@dxos/keys';

import { type CallsService } from '#types';

import { AGENT_NAME, isAgentParticipant, toCallUsers } from './participants.ts';
import { type UserState } from './types.ts';

const participant = (device: string, overrides: Partial<CallsService.Participant> = {}): CallsService.Participant => ({
  identity: `did:halo:${device}`,
  device,
  host: false,
  hidden: false,
  audio: true,
  video: false,
  screenshare: false,
  ...overrides,
});

const self: UserState = {
  id: 'self-device',
  name: 'Alice',
  joined: true,
  raisedHand: false,
  speaking: true,
  tracks: { audioEnabled: true, videoEnabled: true },
  activities: {},
};

describe('isAgentParticipant', () => {
  test('matches only the agent id prefix calls-service reserves', ({ expect }) => {
    expect(isAgentParticipant('dxos-agent-meeting-1')).toBe(true);
    expect(isAgentParticipant('a1b2c3')).toBe(false);
    expect(isAgentParticipant('x-dxos-agent-')).toBe(false);
    expect(isAgentParticipant(undefined)).toBe(false);
  });
});

describe('toCallUsers', () => {
  test('takes who is in the call and their tracks from RealtimeKit', ({ expect }) => {
    const users = toCallUsers({
      participants: [participant('bob', { video: true, screenshare: true })],
      swarmUsers: [],
    });

    expect(users).toHaveLength(1);
    expect(users[0]).toMatchObject({
      id: 'bob',
      joined: true,
      tracks: { audioEnabled: true, videoEnabled: true, screenshareEnabled: true },
    });
  });

  test('merges swarm state onto the participant by device', ({ expect }) => {
    const users = toCallUsers({
      participants: [participant('bob', { audio: false })],
      swarmUsers: [
        {
          id: 'bob',
          name: 'Bob',
          raisedHand: true,
          speaking: true,
          // The swarm's track flags are stale next to RealtimeKit's.
          tracks: { audioEnabled: true },
          activities: { note: { payload: { text: 'hi' } } },
        },
      ],
    });

    expect(users[0]).toMatchObject({
      id: 'bob',
      name: 'Bob',
      raisedHand: true,
      speaking: true,
      tracks: { audioEnabled: false },
      activities: { note: { payload: { text: 'hi' } } },
    });
  });

  test('drops a swarm peer that is not in the meeting', ({ expect }) => {
    const users = toCallUsers({
      participants: [participant('bob')],
      swarmUsers: [{ id: 'carol', name: 'Carol', joined: true }],
    });

    expect(users.map(({ id }) => id)).toEqual(['bob']);
  });

  test('names a participant with no swarm presence from its identity', ({ expect }) => {
    const identity = IdentityDid.random();
    const [first] = toCallUsers({ participants: [participant('bob', { identity })], swarmUsers: [] });
    const [second] = toCallUsers({ participants: [participant('bob', { identity })], swarmUsers: [] });

    expect(first.name).toMatch(/^\S+ \S+$/);
    expect(second.name).toBe(first.name);
  });

  test('shows the agent as Kai, with no swarm presence', ({ expect }) => {
    const users = toCallUsers({
      participants: [participant('dxos-agent-meeting-1', { audio: false, identity: 'did:halo:agent' })],
      swarmUsers: [],
    });

    expect(users).toEqual([
      expect.objectContaining({
        id: 'dxos-agent-meeting-1',
        name: AGENT_NAME,
        tracks: { audioEnabled: false, videoEnabled: false, screenshareEnabled: false },
      }),
    ]);
  });

  test('skips hidden participants, participants without a device, and duplicates', ({ expect }) => {
    const users = toCallUsers({
      participants: [participant('bob'), participant('ghost', { hidden: true }), participant(''), participant('bob')],
      swarmUsers: [],
    });

    expect(users.map(({ id }) => id)).toEqual(['bob']);
  });

  test('adds self last from local state, replacing its roster entry', ({ expect }) => {
    const users = toCallUsers({
      participants: [participant('self-device', { audio: false, video: false }), participant('bob')],
      swarmUsers: [],
      self,
    });

    expect(users.map(({ id }) => id)).toEqual(['bob', 'self-device']);
    expect(users[1]).toMatchObject({
      name: 'Alice',
      speaking: true,
      tracks: { audioEnabled: true, videoEnabled: true },
    });
  });
});
