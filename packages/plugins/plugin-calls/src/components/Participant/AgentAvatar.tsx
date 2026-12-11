//
// Copyright 2026 DXOS.org
//

import { useAtomValue } from '@effect/atom-react/Hooks';
import React, { useEffect, useState } from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import { DXOS } from '@dxos/brand';
import { log } from '@dxos/log';
import * as Layout from '@dxos/react-ui/Layout';

import { CallsCapabilities } from '#types';

/** The call's audio, mixed into one track the avatar listens to. */
type Mix = { context: AudioContext; destination: MediaStreamAudioDestinationNode };

/**
 * The meeting agent's tile: react-ui-experimental's ink avatar. The agent only listens, so the ink moves with the
 * call's remote audio rather than a voice of its own, and rests as a slow wobble while nobody speaks. The logo stands in
 * until the avatar draws, and stays if it cannot load.
 */
export const AgentAvatar = () => {
  const call = Hooks.useCapability(CallsCapabilities.Manager);
  const tracks = useAtomValue(call.audioTracksToPlayAtom);
  const [container, setContainer] = useState<HTMLDivElement | null>(null);
  const [mix, setMix] = useState<Mix>();
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!container) {
      return;
    }

    const context = new AudioContext();
    const destination = context.createMediaStreamDestination();
    // Created outside a click, the context starts suspended; joining the call was the gesture that lets it run.
    void context.resume();
    let close: (() => void) | undefined;
    let cancelled = false;
    // Loaded on demand, since the visualizations bring three.js and only a call with an agent needs them.
    void import('@dxos/react-ui-experimental')
      .then(({ Avatar }) => {
        if (cancelled) {
          return;
        }
        const runtime = Avatar.createAgentVisualization({
          visualization: Avatar.ink,
          config: Avatar.inkPresets.navy,
          providers: [new Avatar.AudioProvider(context, destination.stream.getAudioTracks()[0])],
        });
        runtime.canvas.className = 'w-full h-full object-cover rounded-md';
        container.append(runtime.canvas);
        close = () => {
          runtime.close();
          runtime.canvas.remove();
        };
        setMix({ context, destination });
        setReady(true);
      })
      .catch((error) => log.catch(error));

    return () => {
      cancelled = true;
      close?.();
      setMix(undefined);
      setReady(false);
      void context.close();
    };
  }, [container]);

  useEffect(() => {
    if (!mix) {
      return;
    }
    const sources = tracks.map((track) => {
      const source = mix.context.createMediaStreamSource(new MediaStream([track]));
      source.connect(mix.destination);
      return source;
    });
    return () => sources.forEach((source) => source.disconnect());
  }, [mix, tracks]);

  return (
    <Layout.Flex align='center' justify='center' classNames='dx-expand' ref={setContainer}>
      {!ready && <DXOS className='size-1/3' />}
    </Layout.Flex>
  );
};
