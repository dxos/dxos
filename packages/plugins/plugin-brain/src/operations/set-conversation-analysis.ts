//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Operation from '@dxos/compute/Operation';
import { Database } from '@dxos/echo';
import { invariant } from '@dxos/invariant';

import { BrainOperation } from '#types';

import * as ConversationRoutine from '../ConversationRoutine.ts';

const handler = BrainOperation.SetConversationAnalysis.pipe(
  Operation.withHandler(
    Effect.fnUntraced(function* ({ subject: subjectRef, enabled, remote = true }) {
      const subject = yield* Database.load(subjectRef);
      invariant(ConversationRoutine.isSubject(subject), 'Not a conversation');
      if (enabled) {
        yield* ConversationRoutine.enable(subject, { remote });
      } else {
        yield* ConversationRoutine.disable(subject);
      }
    }),
  ),
  Operation.opaqueHandler,
);

export default handler;
