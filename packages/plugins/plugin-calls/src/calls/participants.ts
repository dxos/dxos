//
// Copyright 2026 DXOS.org
//

import { type RealtimeKitRemoteParticipant, type RealtimeKitSelf } from '@dxos/av';
import { type LiveMeetingParticipant } from '@dxos/client/calls';
import { type SpaceMember } from '@dxos/client/echo';
import { generateName } from '@dxos/display-name';
import { IdentityDid } from '@dxos/keys';
import { toPublicKey } from '@dxos/protocols/buf';
import { arrayToHex } from '@dxos/util';

import { CallsService, type MediaService } from '#types';

import { type AgentTransition, type UserState } from './types.ts';

/** The name the meeting's agent participant shows under. */
export const AGENT_NAME = 'Kai';

/** The device of the agent's tile while it is expected to join and RealtimeKit lists no agent yet. */
export const AGENT_JOINING_ID = `${CallsService.AGENT_ID_PREFIX}joining`;

/** One RealtimeKit participant as a `CallsService.Participant`. */
export const toParticipant = (
  participant: RealtimeKitSelf | RealtimeKitRemoteParticipant,
  device: string,
): CallsService.Participant => ({
  identity: participant.name ?? '',
  device,
  hidden: ('flags' in participant && participant.flags?.hiddenParticipant) ?? false,
  audio: participant.audioEnabled ?? false,
  video: participant.videoEnabled ?? false,
  screenshare: participant.screenShareEnabled ?? false,
});

/**
 * The live session roster calls-service read for the lobby, as participants with no media yet: tiles for them show
 * until RealtimeKit's roster arrives. The session API carries no hidden flag.
 */
export const fromLiveParticipants = (live: readonly LiveMeetingParticipant[]): CallsService.Participant[] =>
  live.flatMap(({ deviceKey, name }) =>
    deviceKey
      ? [{ identity: name ?? '', device: deviceKey, hidden: false, audio: false, video: false, screenshare: false }]
      : [],
  );

/**
 * A participant that shares no name is named from RealtimeKit's `name`: a guest by the label its identity gave it,
 * anyone else by a name generated from the identity DID.
 */
const nameFromParticipant = (name: string): string | undefined => {
  const { identity, label } = CallsService.parseParticipantName(name);
  return (
    label ?? (IdentityDid.isValid(identity) ? generateName(arrayToHex(IdentityDid.decode(identity).buffer)) : undefined)
  );
};

/** The hex identity key presence knows a participant by: the space member whose DID the call verified. */
export const findMemberIdentityKey = (
  members: readonly Pick<SpaceMember, 'identity'>[],
  did: string,
): string | undefined =>
  toPublicKey(members.find(({ identity }) => identity?.did === did)?.identity?.identityKey)?.toHex();

/** The hue and emoji a space member chose for their avatar, by hex identity key. */
export const findMemberAvatar = (
  members: readonly Pick<SpaceMember, 'identity'>[],
  identityKey: string,
): { hue?: string; emoji?: string } => {
  const data = members.find(({ identity }) => toPublicKey(identity?.identityKey)?.toHex() === identityKey)?.identity
    ?.profile?.data;
  return {
    hue: typeof data?.hue === 'string' ? data.hue : undefined,
    emoji: typeof data?.emoji === 'string' ? data.emoji : undefined,
  };
};

/** The display name of the space member whose DID the call verified. */
const findMemberName = (members: readonly Pick<SpaceMember, 'identity'>[], did: string): string | undefined =>
  members.find(({ identity }) => identity?.did === did)?.identity?.profile?.displayName || undefined;

export type ToCallUsersProps = {
  /** RealtimeKit's roster: who is in the call and what each publishes. */
  participants: readonly CallsService.Participant[];
  /** What each participant shares about itself through the session store, by device. */
  presence: Readonly<Record<string, MediaService.Presence>>;
  /** The device RealtimeKit hears loudest. */
  activeSpeaker?: string;
  /** This device, from local state; omitted while it is not in the call. */
  self?: UserState;
  /** The members of the call's space, which name a participant that shares no presence (yet). */
  members?: readonly Pick<SpaceMember, 'identity'>[];
  /** The agent this device expects to join or leave (see `CallManager.expectAgent`). */
  agent?: AgentTransition;
};

/**
 * The call's tiles: each RealtimeKit participant with its shared presence, then self. The agent shares no presence
 * and is named Kai. A participant with no presence yet, such as a tile from the lobby's roster before the call
 * connects, is named by its space member's display name. An agent expected to join shows as a Kai tile marked
 * joining until RealtimeKit lists one; an agent expected to leave is marked leaving until RealtimeKit drops it.
 */
export const toCallUsers = ({
  participants,
  presence,
  activeSpeaker,
  self,
  members = [],
  agent: expected,
}: ToCallUsersProps): UserState[] => {
  const users = new Map<string, UserState>();
  for (const participant of participants) {
    const { device } = participant;
    if (!device || participant.hidden || device === self?.id || users.has(device)) {
      continue;
    }
    const shared = presence[device];
    const agent = CallsService.isAgentParticipant(device);
    const did = !agent && IdentityDid.isValid(participant.identity) ? participant.identity : undefined;
    users.set(device, {
      id: device,
      name: agent
        ? AGENT_NAME
        : (shared?.name ?? (did && findMemberName(members, did)) ?? nameFromParticipant(participant.identity)),
      ...(did && { did }),
      raisedHand: shared?.raisedHand ?? false,
      // RealtimeKit keeps the last speaker active after they mute; a muted tile is not speaking.
      speaking: participant.audio && device === activeSpeaker,
      tracks: {
        audioEnabled: participant.audio,
        videoEnabled: participant.video,
        screenshareEnabled: participant.screenshare,
      },
      ...(agent && expected === 'leaving' && { transition: expected }),
    });
  }
  if (expected === 'joining' && ![...users.keys()].some(CallsService.isAgentParticipant)) {
    users.set(AGENT_JOINING_ID, {
      id: AGENT_JOINING_ID,
      name: AGENT_NAME,
      raisedHand: false,
      speaking: false,
      tracks: { audioEnabled: false, videoEnabled: false, screenshareEnabled: false },
      transition: expected,
    });
  }
  return self ? [...users.values(), self] : [...users.values()];
};
