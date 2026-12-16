//
// Copyright 2025 DXOS.org
//

import React, { useEffect, useMemo, useState } from 'react';

import type * as Util from '@dxos/react-ui/Util';

import { CallsService } from '#types';

import { type UserState } from '../../calls/index.ts';
import { ResponsiveGrid } from '../ResponsiveGrid/index.ts';
import { Participant, SCREENSHARE_SUFFIX } from './Participant.tsx';

/**
 * The grid key every agent camera tile shares: a meeting has one agent, so its joining placeholder and its live tile
 * stay one mounted tile.
 */
export const AGENT_TILE_KEY = 'agent';

/**
 * A tile's grid key. The agent's joining placeholder and its live tile have different device ids; keyed apart, the
 * placeholder would unmount and the live tile would mount a fresh avatar, restarting its animation.
 */
export const tileKey = (user: UserState): string =>
  CallsService.isAgentParticipant(user.id) && !user.id.endsWith(SCREENSHARE_SUFFIX) ? AGENT_TILE_KEY : user.id;

export type ParticipantGridProps = Util.ThemedClassName<{
  /** This device's tile; absent while it is not in the call. */
  self?: UserState;
  users: UserState[];
  fullscreen?: boolean;
  debug?: boolean;
}>;

export const ParticipantGrid = ({ classNames, self, users, fullscreen, debug }: ParticipantGridProps) => {
  const [pinned, setPinned] = useState<string | undefined>();

  const allUsers = useMemo(() => {
    const allUsers: (UserState & { isSelf?: boolean })[] = [];
    users.forEach((user) => {
      allUsers.push({ ...user, isSelf: user.id === self?.id });
      if (user.tracks?.screenshareEnabled) {
        const screenshare: UserState = {
          ...user,
          id: user.id + SCREENSHARE_SUFFIX,
          tracks: { ...user.tracks, videoEnabled: user.tracks.screenshareEnabled },
        };

        allUsers.push(screenshare);
      }
    });

    return allUsers;
  }, [self, users]);

  useEffect(() => {
    if (pinned) {
      // Check expanded user is still in call.
      if (!allUsers.find((user) => tileKey(user) === pinned)) {
        setPinned(undefined);
      }
    }
  }, [pinned, allUsers]);

  // TODO(burdon): Put self last.
  const sortedUsers: UserState[] = allUsers.sort((a, b) => {
    if (a.isSelf) {
      return 1;
    } else if (b.isSelf) {
      return -1;
    } else if (a.tracks?.screenshareEnabled) {
      return -1;
    } else if (b.tracks?.screenshareEnabled) {
      return 1;
    } else {
      return 0;
    }
  });

  // TODO(burdon): Show ghost view of user for a second before leaving.
  return (
    <ResponsiveGrid<UserState>
      classNames={classNames}
      Cell={Participant}
      debug={debug}
      getId={tileKey}
      items={sortedUsers}
      pinned={pinned}
      autoHideGallery={fullscreen}
      onPinnedChange={setPinned}
    />
  );
};
