//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import { useEffect, useLayoutEffect, useState } from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import { withPluginManager } from '@dxos/app-framework/testing';
import { ClientPlugin, initializeIdentity } from '@dxos/plugin-client/testing';
import * as CorePlugins from '@dxos/plugin-testing/CorePlugins';
import { Config } from '@dxos/react-client';

import * as CallsPlugin from '#meta';
import { CallsCapabilities } from '#types';

import {
  type CallManager,
  type GlobalState,
  type LocalMediaState,
  type UserState,
  remoteTrackKey,
} from '../calls/index.ts';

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
 */
export const withCallManager = ({ displayName }: { displayName?: string } = {}) =>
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
    ],
  });

const emptyMedia: LocalMediaState = {
  pulledAudioTracks: {},
  pulledVideoStreams: {},
  remoteParticipants: [],
  presence: {},
  activities: {},
};

/** Builds a mock participant. */
export const makeUser = (
  id: string,
  name: string,
  opts: { raisedHand?: boolean; tracks?: UserState['tracks'] } = {},
): UserState => ({
  id,
  name,
  joined: true,
  raisedHand: opts.raisedHand,
  tracks: opts.tracks ?? { audioEnabled: true, videoEnabled: true },
});

/** Builds deterministic call/media state for stories. */
export const makeCallState = (self: UserState, users: UserState[], media?: Partial<LocalMediaState>): GlobalState => ({
  call: { roomId: 'story-room', joined: true, self, users },
  media: { ...emptyMedia, audioEnabled: true, videoEnabled: true, ...media },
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
    media: {
      ...state.media,
      videoStream: state.media.videoEnabled ? stream : undefined,
      pulledVideoStreams: {
        ...Object.fromEntries(remoteKeys.map((key) => [key, stream])),
        ...state.media.pulledVideoStreams,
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
