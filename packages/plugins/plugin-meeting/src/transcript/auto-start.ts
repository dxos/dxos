//
// Copyright 2026 DXOS.org
//

import * as Atom from 'effect/reactivity/Atom';
import type * as Registry from 'effect/reactivity/AtomRegistry';

import type * as CallManager from '@dxos/plugin-calls/CallManager';
import type * as MediaService from '@dxos/plugin-calls/MediaService';

import { MeetingActivity } from '#types';

export type AutoStartOptions = {
  registry: Registry.AtomRegistry;
  calls: Pick<CallManager.CallManager, 'roomIdAtom' | 'selfAtom' | 'usersAtom'>;
  media: Pick<MediaService.Service, 'activities' | 'presence' | 'state'>;
  /** Read at each join, so a changed setting applies to the next call. */
  enabled: () => boolean;
  start: (roomId: string) => void;
};

/**
 * Calls `start` when this device joins a call whose transcription nobody has started or stopped. It decides once per
 * join, so a Stop stands for as long as the call goes on. Returns the unsubscribe.
 */
export const autoStart = ({ registry, calls, media, enabled, start }: AutoStartOptions): (() => void) => {
  // This device's own presence shows once the call's session store is read, and only then is its activity known.
  const joinedMeetingAtom = Atom.make((get) => {
    const { connection, meetingId } = get(media.state);
    const device = get(calls.selfAtom)?.id;
    return connection === 'joined' && device !== undefined && device in get(media.presence) ? meetingId : undefined;
  });

  return registry.subscribe(
    joinedMeetingAtom,
    (meetingId) => {
      const roomId = registry.get(calls.roomIdAtom);
      if (meetingId === undefined || roomId === undefined || !enabled()) {
        return;
      }
      const devices = registry.get(calls.usersAtom).map(({ id }) => id);
      if (MeetingActivity.isUntouched(devices, registry.get(media.activities)[MeetingActivity.TRANSCRIPTION_KEY])) {
        start(roomId);
      }
    },
    { immediate: true },
  );
};
