//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import { log } from '@dxos/log';
import * as CallsCapabilities from '@dxos/plugin-calls/CallsCapabilities';

import { MeetingCapabilities, MeetingOperation } from '#types';

import { autoStart } from '../transcript/auto-start.ts';

/**
 * Starts transcription, and with it the agent and the meeting's routines, for the first device in a call when the
 * `autoTranscribe` setting is on.
 */
export default Capability.makeModule(
  Effect.fnUntraced(function* () {
    const calls = yield* Capability.get(CallsCapabilities.Manager);
    const media = yield* Capability.get(CallsCapabilities.MediaService);
    const settings = yield* Capability.get(MeetingCapabilities.SettingsAtom);
    const registry = yield* Capability.get(Capabilities.AtomRegistry);
    const { invokePromise } = yield* Capability.get(Capabilities.OperationInvoker);

    const unsubscribe = autoStart({
      registry,
      calls,
      media,
      enabled: () => registry.get(settings).autoTranscribe === true,
      start: (roomId) => {
        log.info('starting transcription with the call', { roomId });
        void invokePromise(MeetingOperation.SetTranscription, { enabled: true, roomId }).then(
          ({ error }) => error && log.warn('transcription not started with the call', { roomId, error }),
        );
      },
    });
    yield* Effect.addFinalizer(() => Effect.sync(unsubscribe));
    return [];
  }),
);
