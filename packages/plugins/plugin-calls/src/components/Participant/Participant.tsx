//
// Copyright 2024 DXOS.org
//

import { useAtomValue } from '@effect/atom-react/Hooks';
import * as Atom from 'effect/reactivity/Atom';
import React, { memo, useCallback, useMemo } from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import { EID } from '@dxos/keys';
import * as SpaceOperation from '@dxos/plugin-space/SpaceOperation';
import { toPublicKey } from '@dxos/protocols/buf';
import { useMembers } from '@dxos/react-client/echo';
import { useIdentity } from '@dxos/react-client/halo';
import * as UiHooks from '@dxos/react-ui/Hooks';
import { toLocalizedString } from '@dxos/ui-types';

import { CallsCapabilities, CallsService } from '#types';

import { type UserState, findMemberAvatar, findMemberIdentityKey } from '../../calls/index.ts';
import { CallsNamespace } from '../../namespace.ts';
import { VideoObject } from '../Media/index.ts';
import { ResponsiveGridItem, type ResponsiveGridItemProps } from '../ResponsiveGrid/index.ts';
import { AgentAvatar } from './AgentAvatar.tsx';
import { ParticipantAvatar } from './ParticipantAvatar.tsx';
import { ParticipantToolbar } from './ParticipantToolbar.tsx';

export const SCREENSHARE_SUFFIX = '_screenshare';

export const Participant = memo(({ item: user, debug, ...props }: ResponsiveGridItemProps<UserState>) => {
  const { t } = UiHooks.useTranslation(CallsNamespace.key);
  const call = Hooks.useCapability(CallsCapabilities.Manager);
  const self = useAtomValue(call.selfAtom);
  const videoEnabled = useAtomValue(call.videoEnabledAtom);
  const localVideoStream = useAtomValue(call.localVideoStreamAtom);
  const screenshareVideoStream = useAtomValue(call.screenshareVideoStreamAtom);
  const roomId = useAtomValue(call.roomIdAtom);
  // A call for an object (a meeting, a channel) is in that object's space, where the participant's presence is.
  const roomKey = roomId ? EID.tryParse(roomId) : undefined;
  const spaceId = roomKey && EID.getSpaceId(roomKey);
  const isSelf = self !== undefined && user.id.startsWith(self.id);
  const isScreenshare = user.id.endsWith(SCREENSHARE_SUFFIX);
  const silenced = useAtomValue(call.silencedAtom).has(user.id);
  const handleSilence = useCallback(() => call.setSilenced(user.id, !silenced), [call, user.id, silenced]);
  const statusProviders = Hooks.useCapabilities(CallsCapabilities.ParticipantStatus);
  const statusAtom = useMemo(
    () =>
      Atom.make((get) => {
        for (const provider of statusProviders) {
          const status = get(provider.status(user.id));
          if (status) {
            return status;
          }
        }
        return undefined;
      }),
    [statusProviders, user.id],
  );
  const reported = useAtomValue(statusAtom);
  // An agent this device expects to join or leave says so, whatever its contributor reports.
  const status: CallsCapabilities.ParticipantStatusValue | undefined = user.transition
    ? { id: `agent-${user.transition}`, label: [`agent-${user.transition}.label`, { ns: CallsNamespace.key }] }
    : reported;
  // The call verified the participant's DID, a hash of its identity key; presence knows it by the key itself.
  const members = useMembers(spaceId);
  const identityKey = user.identityKey ?? (user.did ? findMemberIdentityKey(members, user.did) : undefined);
  // The local tile has no verified DID of its own, so it takes the client's identity.
  const identity = useIdentity();
  const avatarKey = identityKey ?? (isSelf ? toPublicKey(identity?.identityKey)?.toHex() : undefined);
  const chosen = avatarKey ? findMemberAvatar(members, avatarKey) : undefined;
  const { invokePromise } = Hooks.useOperationInvoker();
  const handleGoTo = useCallback(() => {
    if (spaceId && identityKey) {
      void invokePromise(SpaceOperation.NavigateToPeer, { spaceId, identityKey });
    }
  }, [invokePromise, spaceId, identityKey]);
  const handleFollow = useCallback(() => {
    if (spaceId && identityKey) {
      void invokePromise(SpaceOperation.StartFollowingPeer, { spaceId, identityKey });
    }
  }, [invokePromise, spaceId, identityKey]);

  // A remote tile shows its device's camera, or for the screenshare tile its screen, once RealtimeKit says it is on.
  const remoteVideoEnabled = Boolean(isScreenshare ? user.tracks?.screenshareEnabled : user.tracks?.videoEnabled);
  const deviceKey = isScreenshare ? user.id.slice(0, -SCREENSHARE_SUFFIX.length) : user.id;
  // An agent's camera tile shows its avatar; a screen it shares is still video.
  const agent = !isScreenshare && CallsService.isAgentParticipant(deviceKey);
  const pulledVideoStream = useAtomValue(
    call.videoStreamAtom(
      !isSelf && remoteVideoEnabled ? deviceKey : undefined,
      isScreenshare ? 'screenshare' : 'video',
    ),
  );

  const videoStream = useMemo<MediaStream | undefined>(() => {
    if (isSelf) {
      return isScreenshare ? screenshareVideoStream : localVideoStream;
    }
    return pulledVideoStream;
  }, [isSelf, isScreenshare, localVideoStream, screenshareVideoStream, pulledVideoStream]);

  // For self tiles use local media state; for remote tiles use the participant's RealtimeKit state.
  // Self screenshare tiles gate on screenshareVideoStream, not camera state.
  const participantVideo = isSelf
    ? isScreenshare
      ? Boolean(screenshareVideoStream)
      : videoEnabled
    : remoteVideoEnabled;

  return (
    <ResponsiveGridItem
      {...props}
      item={user}
      name={isSelf && user.name ? t('self-name.label', { name: user.name }) : user.name}
      self={isSelf}
      screenshare={isScreenshare && participantVideo}
      video={participantVideo}
      // The agent only listens, so a mute badge on it says nothing.
      mute={!agent && !user.tracks?.audioEnabled}
      wave={user.raisedHand}
      // A screen is not the participant, so only the camera tile says what they are doing.
      status={
        status && !isScreenshare
          ? { id: status.id, label: toLocalizedString(status.label, t), active: status.active }
          : undefined
      }
      speaking={user.speaking}
      silenced={silenced}
      // A screen has no sound of its own, and the local user's is never played back.
      onSilence={isSelf || isScreenshare ? undefined : handleSilence}
      debug={debug}
      toolbar={
        !isSelf && !isScreenshare && spaceId && identityKey ? (
          <ParticipantToolbar onGoTo={handleGoTo} onFollow={handleFollow} />
        ) : undefined
      }
    >
      {agent ? (
        <AgentAvatar />
      ) : (
        <>
          <VideoObject
            // The local stream outlives its camera track, so only a tile whose video is on gets a stream.
            videoStream={participantVideo ? videoStream : undefined}
            flip={isSelf && !isScreenshare}
            contain={!!isScreenshare}
            classNames='rounded-md'
          />
          {!participantVideo && !isScreenshare && (
            <ParticipantAvatar identityKey={avatarKey} hue={chosen?.hue} emoji={chosen?.emoji} name={user.name} />
          )}
        </>
      )}
    </ResponsiveGridItem>
  );
});

Participant.displayName = 'Participant';
