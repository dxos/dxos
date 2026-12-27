//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as Operation from '@dxos/compute/Operation';
import { Database, Ref } from '@dxos/echo';
import * as TranscriptionCapabilities from '@dxos/plugin-transcription/TranscriptionCapabilities';

import { MeetingOperation } from '#types';

import * as ExtractionRoutine from '../extraction/ExtractionRoutine.ts';

/** The transcription setting, which is on unless the transcription plugin's settings turn it off. */
const entityExtractionEnabled = Effect.fnUntraced(function* () {
  const [settings] = yield* Capability.getAll(TranscriptionCapabilities.Settings);
  const [registry] = yield* Capability.getAll(Capabilities.AtomRegistry);
  return !settings || !registry || registry.get(settings).entityExtraction !== false;
});

const handler: Operation.WithHandler<typeof MeetingOperation.EnsureExtraction> = MeetingOperation.EnsureExtraction.pipe(
  Operation.withHandler(
    Effect.fnUntraced(function* ({ meeting: meetingRef }) {
      if (!(yield* entityExtractionEnabled())) {
        return { created: false };
      }
      const meeting = yield* Database.load(meetingRef);
      const { routine, created } = yield* ExtractionRoutine.ensure(meeting);
      return { routine: Ref.make(routine), created };
    }),
  ),
);

export default handler;
