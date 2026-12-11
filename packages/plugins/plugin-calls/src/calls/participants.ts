//
// Copyright 2026 DXOS.org
//

import { type RealtimeKitRemoteParticipant, type RealtimeKitSelf } from '@dxos/av';
import { generateName } from '@dxos/display-name';
import { IdentityDid } from '@dxos/keys';
import { arrayToHex } from '@dxos/util';

import { CallsService, type MediaService } from '#types';

import { type UserState } from './types.ts';

/** The name the meeting's agent participant shows under. */
export const AGENT_NAME = 'Kai';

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

/** RealtimeKit's `name` is the identity DID that calls-service verified. */
const identityKeyFromDid = (identity: string): string | undefined =>
  IdentityDid.isValid(identity) ? arrayToHex(IdentityDid.decode(identity).buffer) : undefined;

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
    const agent = CallsService.isAgentParticipant(device);
    const identityKey = agent ? undefined : identityKeyFromDid(participant.identity);
    // A participant that shares no name gets one generated from its identity.
    const name = agent ? AGENT_NAME : (shared?.name ?? (identityKey && generateName(identityKey)));
    users.set(device, {
      id: device,
      name,
      ...(identityKey && { identityKey }),
      raisedHand: shared?.raisedHand ?? false,
      // RealtimeKit keeps the last speaker active after they mute; a muted tile is not speaking.
      speaking: participant.audio && device === activeSpeaker,
      tracks: {
        audioEnabled: participant.audio,
        videoEnabled: participant.video,
        screenshareEnabled: participant.screenshare,
      },
    });
  }
  return self ? [...users.values(), self] : [...users.values()];
};
