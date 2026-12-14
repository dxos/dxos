//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import { useEffect, useLayoutEffect, useState } from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import type * as Plugin from '@dxos/app-framework/Plugin';
import { withPluginManager } from '@dxos/app-framework/testing';
import { EID, EntityId, PublicKey, SpaceId } from '@dxos/keys';
import { ClientPlugin, initializeIdentity } from '@dxos/plugin-client/testing';
import * as CorePlugins from '@dxos/plugin-testing/CorePlugins';
import { Config } from '@dxos/react-client';

import * as CallsPlugin from '#meta';
import { CallsCapabilities, type MediaService } from '#types';

import { type CallManager, type GlobalState, type UserState, remoteTrackKey } from '../calls/index.ts';

// CallManager reads the edge service config on construction and throws without it; the URL is never
// dialed because stories seed state directly rather than joining a meeting.
const storyConfig = new Config({
  runtime: {
    services: {
      edge: { url: 'https://dev.dxos.network/' },
      iceProviders: [{ urls: 'https://dxos.network/ice' }],
    },
  },
});

/**
 * Story decorator providing a live (but unconnected) `CallManager` via the real `CallsPlugin`.
 * Pair with `useSeedCallManager` to present deterministic participants without a meeting.
 * `plugins` adds contributors to the call (e.g. a `CallMenu`).
 */
export const withCallManager = ({
  displayName,
  plugins = [],
}: { displayName?: string; plugins?: Plugin.Plugin[] } = {}) =>
  withPluginManager({
    plugins: [
      ...CorePlugins.make(),
      ClientPlugin.make({
        config: storyConfig,
        onClientInitialized: ({ client }) =>
          Effect.gen(function* () {
            yield* initializeIdentity(client, { displayName });
          }),
      }),
      CallsPlugin.make(),
      ...plugins,
    ],
  });

/** A seeded call has no SDK session, so it is idle, whatever its tiles show. */
const seededMedia: MediaService.MediaState = {
  connection: 'idle',
  audio: true,
  video: true,
  screenshare: false,
  speaking: false,
};

/** The seeded call's room: an object in a space, as a meeting's or a channel's call is. */
export const STORY_ROOM_ID: string = EID.make({ spaceId: SpaceId.random(), entityId: EntityId.random() });

/** Builds a mock participant. */
export const makeUser = (
  id: string,
  name: string,
  opts: { raisedHand?: boolean; tracks?: UserState['tracks'] } = {},
): UserState => ({
  id,
  name,
  identityKey: PublicKey.random().toHex(),
  raisedHand: opts.raisedHand,
  tracks: opts.tracks ?? { audioEnabled: true, videoEnabled: true },
});

/** Builds deterministic call/media state for stories. */
export const makeCallState = (
  self: UserState,
  users: UserState[],
  media?: Partial<MediaService.MediaState>,
): GlobalState => ({
  call: { roomId: STORY_ROOM_ID, joined: true, self, users },
  media: { ...seededMedia, ...media },
  tracks: { pulledAudioTracks: {}, pulledVideoStreams: {} },
});

/**
 * Plays the fixture video off screen and returns its picture as a stream.
 * Off screen rather than detached: a detached element's captured stream stops producing frames.
 */
export const useFixtureVideoStream = (): MediaStream | undefined => {
  const [stream, setStream] = useState<MediaStream>();
  useEffect(() => {
    const video = document.createElement('video');
    video.src = new URL('./video.mp4', import.meta.url).href;
    video.muted = true;
    video.loop = true;
    video.playsInline = true;
    video.style.cssText = 'position:fixed;width:1px;height:1px;opacity:0;pointer-events:none;';
    document.body.appendChild(video);
    let captured: MediaStream | undefined;
    const handleLoaded = () => {
      captured = video.captureStream();
      setStream(captured);
      void video.play();
    };
    video.addEventListener('loadeddata', handleLoaded, { once: true });
    return () => {
      video.removeEventListener('loadeddata', handleLoaded);
      captured?.getTracks().forEach((track) => track.stop());
      video.pause();
      video.remove();
      setStream(undefined);
    };
  }, []);
  return stream;
};

/** Gives the local camera and every remote participant whose camera is on the same video stream. */
const withVideo = (state: GlobalState, stream: MediaStream | undefined): GlobalState => {
  if (!stream) {
    return state;
  }
  const remoteKeys = (state.call.users ?? []).flatMap((user) =>
    user.id !== undefined && user.id !== state.call.self?.id && user.tracks?.videoEnabled
      ? [remoteTrackKey(user.id, 'video')]
      : [],
  );
  return {
    ...state,
    tracks: {
      ...state.tracks,
      videoStream: state.media.video ? stream : undefined,
      pulledVideoStreams: {
        ...Object.fromEntries(remoteKeys.map((key) => [key, stream])),
        ...state.tracks.pulledVideoStreams,
      },
    },
  };
};

/**
 * Seeds the contributed `CallManager` with deterministic state for the lifetime of the story.
 * Cameras that are on show the fixture video, since a seeded call has no transport to pull real tracks from.
 */
export const useSeedCallManager = (state: GlobalState): CallManager => {
  const callManager = Hooks.useCapability(CallsCapabilities.Manager);
  const stream = useFixtureVideoStream();
  useLayoutEffect(() => {
    callManager._setState(withVideo(state, stream));
  }, [callManager, state, stream]);
  return callManager;
};
