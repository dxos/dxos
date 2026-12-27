//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as Operation from '@dxos/compute/Operation';
import { Database, Ref } from '@dxos/echo';

import { MeetingCapabilities, MeetingOperation } from '#types';

import * as SummaryRoutine from '../extraction/SummaryRoutine.ts';

const handler: Operation.WithHandler<typeof MeetingOperation.EnsureSummary> = MeetingOperation.EnsureSummary.pipe(
  Operation.withHandler(
    Effect.fnUntraced(function* ({ meeting: meetingRef }) {
      const settings = yield* Capability.get(MeetingCapabilities.SettingsAtom);
      const registry = yield* Capability.get(Capabilities.AtomRegistry);
      if (!registry.get(settings).liveSummary) {
        return { created: false };
      }
      const meeting = yield* Database.load(meetingRef);
      const { routine, created } = yield* SummaryRoutine.ensure(meeting);
      return { routine: Ref.make(routine), created };
    }),
  ),
);

export default handler;
