//
// Copyright 2026 DXOS.org
//

import { type RealtimeKitRemoteParticipant, type RealtimeKitSelf } from '@dxos/av';
import { generateName } from '@dxos/display-name';
import { IdentityDid } from '@dxos/keys';
import { arrayToHex } from '@dxos/util';

import { type CallsService, type MediaService } from '#types';

import { type UserState } from './types.ts';

/** calls-service reserves this `custom_participant_id` prefix for agents and refuses it from clients. */
export const AGENT_ID_PREFIX = 'dxos-agent-';

/** The name the meeting's agent participant shows under. */
export const AGENT_NAME = 'Kai';

/** True for the meeting's agent participant, by its device id (`customParticipantId`). */
export const isAgentParticipant = (device: string | undefined): boolean => device?.startsWith(AGENT_ID_PREFIX) ?? false;

/** One RealtimeKit participant as a `CallsService.Participant`. */
export const toParticipant = (
  participant: RealtimeKitSelf | RealtimeKitRemoteParticipant,
  device: string,
): CallsService.Participant => ({
  identity: participant.name ?? '',
  device,
  host: 'isHost' in participant ? (participant.isHost ?? false) : false,
  hidden: ('flags' in participant && participant.flags?.hiddenParticipant) ?? false,
  audio: participant.audioEnabled ?? false,
  video: participant.videoEnabled ?? false,
  screenshare: participant.screenShareEnabled ?? false,
});

/** RealtimeKit's `name` is the identity DID, so a participant that shares no name gets one generated from it. */
const nameFromIdentity = (identity: string): string | undefined =>
  IdentityDid.isValid(identity) ? generateName(arrayToHex(IdentityDid.decode(identity).buffer)) : undefined;

export type ToCallUsersProps = {
  /** RealtimeKit's roster: who is in the call and what each publishes. */
  participants: readonly CallsService.Participant[];
  /** What each participant shares about itself through the session store, by device. */
  presence: Readonly<Record<string, MediaService.Presence>>;
  /** The device RealtimeKit hears loudest. */
  activeSpeaker?: string;
  /** This device, from local state; omitted while it is not in the call. */
  self?: UserState;
};

/**
 * The call's tiles: each RealtimeKit participant with its shared presence, then self. The agent shares no presence
 * and is named Kai.
 */
export const toCallUsers = ({ participants, presence, activeSpeaker, self }: ToCallUsersProps): UserState[] => {
  const users = new Map<string, UserState>();
  for (const participant of participants) {
    const { device } = participant;
    if (!device || participant.hidden || device === self?.id || users.has(device)) {
      continue;
    }
    const shared = presence[device];
    users.set(device, {
      id: device,
      name: isAgentParticipant(device) ? AGENT_NAME : (shared?.name ?? nameFromIdentity(participant.identity)),
      joined: true,
      raisedHand: shared?.raisedHand ?? false,
      speaking: device === activeSpeaker,
      tracks: {
        audioEnabled: participant.audio,
        videoEnabled: participant.video,
        screenshareEnabled: participant.screenshare,
      },
      activities: {},
    });
  }
  return self ? [...users.values(), { ...self, joined: true }] : [...users.values()];
};
