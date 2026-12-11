//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Atom from 'effect/reactivity/Atom';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as CallsCapabilities from '@dxos/plugin-calls/CallsCapabilities';

import { MeetingActivity, MeetingOperation } from '#types';

import { MeetingNamespace } from '../namespace.ts';

/** Offers Start/Stop transcription in the menu of the call you are in. */
export default Capability.makeModule(
  Effect.fnUntraced(function* () {
    const callManager = yield* Capability.get(CallsCapabilities.Manager);
    const { invokePromise } = yield* Capability.get(Capabilities.OperationInvoker);

    const items = Atom.family((roomId: string) =>
      Atom.make((get): CallsCapabilities.CallMenuItem[] => {
        // Transcription is the joined call's, so another room's article offers nothing.
        if (!get(callManager.joinedAtom) || get(callManager.roomIdAtom) !== roomId) {
          return [];
        }
        const enabled = MeetingActivity.isTranscribing(
          get(callManager.usersAtom).map(({ id }) => id),
          get(callManager.activityAtom(MeetingActivity.TRANSCRIPTION_KEY)),
        );
        return [
          {
            id: 'transcription',
            properties: {
              label: [enabled ? 'stop-transcription.label' : 'start-transcription.label', { ns: MeetingNamespace.key }],
              icon: 'ph--subtitles--regular',
              variant: 'toggle',
              checked: enabled,
              testId: 'call.toolbar.transcription',
            },
            run: async () => {
              await invokePromise(MeetingOperation.SetTranscription, { enabled: !enabled, roomId });
            },
          },
        ];
      }),
    );

    return Capability.contribute(CallsCapabilities.CallMenu, { items });
  }),
);
