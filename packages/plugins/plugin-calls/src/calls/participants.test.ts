//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { IdentityDid, PublicKey } from '@dxos/keys';
import { createBuf, fromPublicKey } from '@dxos/protocols/buf';
import { IdentitySchema } from '@dxos/protocols/buf/dxos/client/services_pb';

import { CallsService } from '#types';

import {
  AGENT_JOINING_ID,
  AGENT_NAME,
  findMemberAvatar,
  findMemberIdentityKey,
  fromLiveParticipants,
  toCallUsers,
} from './participants.ts';
import { type UserState } from './types.ts';

const participant = (device: string, overrides: Partial<CallsService.Participant> = {}): CallsService.Participant => ({
  identity: `did:halo:${device}`,
  device,
  hidden: false,
  audio: true,
  video: false,
  screenshare: false,
  ...overrides,
});

const self: UserState = {
  id: 'self-device',
  name: 'Alice',
  raisedHand: false,
  speaking: true,
  tracks: { audioEnabled: true, videoEnabled: true },
};

describe('toCallUsers', () => {
  test('takes who is in the call and their tracks from RealtimeKit', ({ expect }) => {
    const users = toCallUsers({
      participants: [participant('bob', { video: true, screenshare: true })],
      presence: {},
    });

    expect(users).toHaveLength(1);
    expect(users[0]).toMatchObject({
      id: 'bob',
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

  test('a muted active speaker is not shown speaking', ({ expect }) => {
    const [user] = toCallUsers({
      participants: [participant('bob', { audio: false })],
      presence: {},
      activeSpeaker: 'bob',
    });

    expect(user.speaking).toBe(false);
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

  test('resolves a participant to the identity key of the space member with its DID, but not the agent', ({
    expect,
  }) => {
    const identity = IdentityDid.random();
    const identityKey = PublicKey.random();
    const members = [
      {
        identity: createBuf(IdentitySchema, {
          did: IdentityDid.random(),
          identityKey: fromPublicKey(PublicKey.random()),
        }),
      },
      { identity: createBuf(IdentitySchema, { did: identity, identityKey: fromPublicKey(identityKey) }) },
    ];
    const [user, agent] = toCallUsers({
      participants: [participant('bob', { identity }), participant('dxos-agent-meeting-1', { identity })],
      presence: {},
    });

    expect(user.did && findMemberIdentityKey(members, user.did)).toBe(identityKey.toHex());
    expect(agent.did).toBeUndefined();
  });

  test('names a participant that shares no name by the display name of the space member with its DID', ({ expect }) => {
    const identity = IdentityDid.random();
    const members = [
      { identity: createBuf(IdentitySchema, { did: identity, profile: { displayName: 'Bob Lee' } }) },
      { identity: createBuf(IdentitySchema, { did: IdentityDid.random(), profile: { displayName: 'Carol' } }) },
    ];
    const users = toCallUsers({
      participants: [
        participant('bob', { identity }),
        participant('bob-laptop', { identity }),
        participant('guest-astrid', { identity: `${identity}/Astrid Holm` }),
        participant('dxos-agent-transcription', { identity: 'Kai' }),
      ],
      presence: { 'bob-laptop': { name: 'Bobby' } },
      members,
    });

    expect(users.map(({ name }) => name)).toEqual(['Bob Lee', 'Bobby', 'Astrid Holm', AGENT_NAME]);
  });

  test('names a guest that shares no name by the label its identity gave it', ({ expect }) => {
    const identity = IdentityDid.random();
    const users = toCallUsers({
      participants: [
        participant('guest-astrid', { identity: `${identity}/Astrid Holm` }),
        participant('guest-tomas', { identity: `${identity}/Tomás Reyes` }),
        participant('bob', { identity }),
      ],
      presence: { 'guest-tomas': { name: 'Tomás' } },
    });

    expect(users.map(({ name }) => name)).toEqual(['Astrid Holm', 'Tomás', expect.stringMatching(/^\S+ \S+$/)]);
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

describe('toCallUsers: the agent this device expects', () => {
  const agent = participant('dxos-agent-meeting-1', { audio: false, identity: 'did:halo:agent' });

  test('an agent expected to join shows as Kai, marked joining, before RealtimeKit lists it', ({ expect }) => {
    const users = toCallUsers({ participants: [participant('bob')], presence: {}, self, agent: 'joining' });

    expect(users.map(({ id }) => id)).toEqual(['bob', AGENT_JOINING_ID, 'self-device']);
    expect(users[1]).toMatchObject({ name: AGENT_NAME, transition: 'joining' });
    expect(CallsService.isAgentParticipant(users[1].id)).toBe(true);
  });

  test("the agent's own tile stands in for the joining one once RealtimeKit lists it", ({ expect }) => {
    const users = toCallUsers({ participants: [agent], presence: {}, agent: 'joining' });

    expect(users).toEqual([expect.objectContaining({ id: 'dxos-agent-meeting-1', name: AGENT_NAME })]);
    expect(users[0].transition).toBeUndefined();
  });

  test('an agent expected to leave is marked leaving until RealtimeKit drops it', ({ expect }) => {
    const leaving = toCallUsers({ participants: [agent, participant('bob')], presence: {}, agent: 'leaving' });
    expect(leaving.map(({ id, transition }) => ({ id, transition }))).toEqual([
      { id: 'dxos-agent-meeting-1', transition: 'leaving' },
      { id: 'bob', transition: undefined },
    ]);

    const gone = toCallUsers({ participants: [participant('bob')], presence: {}, agent: 'leaving' });
    expect(gone.map(({ id }) => id)).toEqual(['bob']);
  });
});

describe('findMemberAvatar', () => {
  test('takes the hue and emoji the member with that identity key chose, and nothing for anyone else', ({ expect }) => {
    const identityKey = PublicKey.random();
    const members = [
      {
        identity: createBuf(IdentitySchema, {
          did: IdentityDid.random(),
          identityKey: fromPublicKey(identityKey),
          profile: { data: { hue: 'teal', emoji: '🦘' } },
        }),
      },
      {
        identity: createBuf(IdentitySchema, {
          did: IdentityDid.random(),
          identityKey: fromPublicKey(PublicKey.random()),
          profile: { data: { hue: 7 } },
        }),
      },
    ];

    expect(findMemberAvatar(members, identityKey.toHex())).toEqual({ hue: 'teal', emoji: '🦘' });
    expect(findMemberAvatar(members, PublicKey.random().toHex())).toEqual({ hue: undefined, emoji: undefined });
  });
});

describe('parseParticipantName', () => {
  test('a DID is the identity itself', ({ expect }) => {
    const identity = IdentityDid.random();

    expect(CallsService.parseParticipantName(identity)).toEqual({ identity });
  });

  test('a DID and a label are a guest of that identity', ({ expect }) => {
    const identity = IdentityDid.random();

    expect(CallsService.parseParticipantName(`${identity}/Astrid Holm`)).toEqual({ identity, label: 'Astrid Holm' });
    expect(CallsService.parseParticipantName(`${identity}/R&D / Ops`)).toEqual({ identity, label: 'R&D / Ops' });
  });

  test('any other name is kept whole', ({ expect }) => {
    const identity = IdentityDid.random();

    expect(CallsService.parseParticipantName('Astrid Holm')).toEqual({ identity: 'Astrid Holm' });
    expect(CallsService.parseParticipantName('A/B tester')).toEqual({ identity: 'A/B tester' });
    expect(CallsService.parseParticipantName(`${identity}/`)).toEqual({ identity: `${identity}/` });
  });
});

describe('fromLiveParticipants', () => {
  test("lists the lobby's roster as participants with no media, dropping entries with no device", ({ expect }) => {
    expect(
      fromLiveParticipants([
        { deviceKey: 'bob', name: 'did:halo:bob' },
        { deviceKey: 'carol' },
        { name: 'did:halo:x' },
      ]),
    ).toEqual([
      participant('bob', { audio: false }),
      { identity: '', device: 'carol', hidden: false, audio: false, video: false, screenshare: false },
    ]);
  });

  test("RealtimeKit's roster replaces the lobby's tiles", ({ expect }) => {
    const lobby = toCallUsers({ participants: fromLiveParticipants([{ deviceKey: 'bob' }]), presence: {}, self });
    expect(lobby.map(({ id, tracks }) => ({ id, video: tracks?.videoEnabled }))).toEqual([
      { id: 'bob', video: false },
      { id: 'self-device', video: true },
    ]);
    const live = toCallUsers({ participants: [participant('carol', { video: true })], presence: {}, self });
    expect(live.map(({ id }) => id)).toEqual(['carol', 'self-device']);
  });
});
