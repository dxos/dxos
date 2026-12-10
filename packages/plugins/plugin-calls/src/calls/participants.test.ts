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
      presence: {},
    });

    expect(users).toHaveLength(1);
    expect(users[0]).toMatchObject({
      id: 'bob',
      joined: true,
      tracks: { audioEnabled: true, videoEnabled: true, screenshareEnabled: true },
    });
  });

  test('takes name and raised hand from presence, and speaking from the active speaker', ({ expect }) => {
    const users = toCallUsers({
      participants: [participant('bob', { audio: false }), participant('carol')],
      presence: { bob: { name: 'Bob', raisedHand: true }, carol: { name: 'Carol' } },
      activeSpeaker: 'carol',
    });

    expect(users).toEqual([
      expect.objectContaining({ id: 'bob', name: 'Bob', raisedHand: true, speaking: false }),
      expect.objectContaining({ id: 'carol', name: 'Carol', raisedHand: false, speaking: true }),
    ]);
  });

  test('ignores presence of a device that is not in the meeting', ({ expect }) => {
    const users = toCallUsers({
      participants: [participant('bob')],
      presence: { carol: { name: 'Carol' } },
    });

    expect(users.map(({ id }) => id)).toEqual(['bob']);
  });

  test('names a participant that shares no name from its identity', ({ expect }) => {
    const identity = IdentityDid.random();
    const [first] = toCallUsers({ participants: [participant('bob', { identity })], presence: {} });
    const [second] = toCallUsers({ participants: [participant('bob', { identity })], presence: {} });

    expect(first.name).toMatch(/^\S+ \S+$/);
    expect(second.name).toBe(first.name);
  });

  test('shows the agent as Kai, with no presence', ({ expect }) => {
    const users = toCallUsers({
      participants: [participant('dxos-agent-meeting-1', { audio: false, identity: 'did:halo:agent' })],
      presence: {},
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
      presence: {},
    });

    expect(users.map(({ id }) => id)).toEqual(['bob']);
  });

  test('adds self last from local state, replacing its roster entry', ({ expect }) => {
    const users = toCallUsers({
      participants: [participant('self-device', { audio: false, video: false }), participant('bob')],
      presence: {},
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
