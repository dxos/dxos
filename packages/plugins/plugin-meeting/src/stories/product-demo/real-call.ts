//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import { Client, type Config } from '@dxos/client';
import { Invitation_AuthMethod, Invitation_State } from '@dxos/client/invitations';
import { fromHost } from '@dxos/client/local';
import type * as Process from '@dxos/compute/Process';
import { Obj } from '@dxos/echo';
import * as EffectEx from '@dxos/effect/EffectEx';
import { log } from '@dxos/log';
import * as CallGuest from '@dxos/plugin-calls/CallGuest';
import type * as CallManager from '@dxos/plugin-calls/CallManager';
import * as CallsService from '@dxos/plugin-calls/CallsService';
import { bindTestAccount, initializeIdentity } from '@dxos/plugin-client/testing';
import { type Space } from '@dxos/react-client/echo';

import * as ParticipantControl from '../../process/ParticipantControl.ts';
import { type DemoCall } from './call.ts';
import { SPEAKERS } from './script.ts';

export type RealCallOptions = {
  callManager: CallManager.CallManager;
  processManager: Process.Manager;
  /** The device's own `CallsService`, which resolves the room's RealtimeKit meeting once the device has joined. */
  calls: CallsService.Client;
  /** Each speaker's client is made from it, so every peer reaches the same EDGE. */
  config: Config;
  /** Hub-service base URL, where each speaker's identity is bound to a test account. */
  hubUrl: string;
};

/** A speaker of the script as a peer: its own client and identity, and its place in the call. */
type Peer = { client: Client; guest?: CallGuest.CallGuest };

/** Admits `client` to `space` through a one-off invitation with no auth step. */
const admit = (space: Space, client: Client): Promise<void> =>
  new Promise((resolve, reject) => {
    const invitation = space.share({ authMethod: Invitation_AuthMethod.NONE });
    let joining = false;
    invitation.subscribe((state) => {
      if (state.state === Invitation_State.CONNECTING && !joining) {
        joining = true;
        client.spaces.join(state).subscribe((guest) => {
          if (guest.state === Invitation_State.SUCCESS) {
            resolve();
          }
        }, reject);
      }
    }, reject);
  });

/**
 * A real call on the configured EDGE: each speaker of the script is a peer with its own identity, admitted to the
 * meeting's space, joined to the room's RealtimeKit meeting through calls-service and publishing its track as its
 * microphone and camera. The transcript is RealtimeKit's transcription of that sound, read by the participant process
 * through plugin-calls' own `CallsService`, so what the lines say and when they arrive is whatever the service heard.
 * Kai has no voice here: an agent participant is one only calls-service may add.
 */
export const makeRealCall = ({ callManager, processManager, calls, config, hubUrl }: RealCallOptions): DemoCall => {
  const peers = new Map<string, Peer>();
  let ended: ReturnType<typeof setTimeout> | undefined;

  return {
    prepare: async ({ space, meeting, media }) => {
      if (!media) {
        // A peer's microphone and camera are its track.
        throw new Error(
          'A real call needs a track for each speaker: run autocue/product-demo-tracks.mjs for this story.',
        );
      }
      callManager.setRoomId(Obj.getURI(meeting));
      await Promise.all(
        Object.entries(SPEAKERS).map(async ([id, displayName]) => {
          const client = new Client({ config, services: fromHost(config) });
          peers.set(id, { client });
          await client.initialize();
          log('speaker client initialized', { id });
          await EffectEx.runAndForwardErrors(initializeIdentity(client, { displayName }));
          log('speaker identity created', { id, did: client.halo.identity.get()?.did });
          // calls-service serves account holders that are members of the room's space.
          await EffectEx.runAndForwardErrors(bindTestAccount(client, { hubUrl }));
          log('speaker account bound', { id });
          await admit(space, client);
          log('speaker admitted to the space', { id });
        }),
      );
    },

    start: async ({ meeting, media, timeline }) => {
      const roomId = Obj.getURI(meeting);
      await callManager.join();
      log('device joined the call', { roomId });
      // The device's transcript exists once its session is in the meeting, so the process starts after the join.
      const meetingId = await EffectEx.runAndForwardErrors(
        calls.findMeeting({ roomId: CallsService.RoomId.make(roomId) }),
      );
      if (!meetingId) {
        throw new Error('The room has no meeting after the join.');
      }
      log('room meeting found', { meetingId });
      await EffectEx.runAndForwardErrors(
        ParticipantControl.start(processManager, { roomId, meeting, meetingId, location: 'local' }),
      );
      await Promise.all(
        Object.entries(SPEAKERS).map(async ([id, name]) => {
          const peer = peers.get(id);
          if (peer) {
            peer.guest = await CallGuest.CallGuest.join({
              client: peer.client,
              roomId,
              src: `${media}/${id}.webm`,
              name,
            });
            log('speaker joined the call', { id });
          }
        }),
      );
      // On one cue, once every speaker is in the room, so the conversation keeps its timing.
      await Promise.all([...peers.values()].map((peer) => peer.guest?.start()));
      // A timeline that is a cut of its tracks ends before they do, and nothing past it may be heard.
      ended = setTimeout(() => peers.forEach((peer) => peer.guest?.pause()), timeline.duration * 1_000);
    },

    // RealtimeKit transcribes what the speakers publish.
    said: () => {},

    close: async () => {
      clearTimeout(ended);
      await EffectEx.runAndForwardErrors(
        Effect.forEach(
          [...peers.values()],
          (peer) =>
            Effect.promise(async () => {
              await peer.guest?.leave();
              await peer.client.destroy();
              log('speaker left and destroyed');
            }).pipe(Effect.catchCause((cause) => Effect.sync(() => log.warn('speaker teardown failed', { cause })))),
          { concurrency: 'unbounded' },
        ),
      );
      peers.clear();
      await callManager.leave();
      log('call closed');
    },
  };
};
