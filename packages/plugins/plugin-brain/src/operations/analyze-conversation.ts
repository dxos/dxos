//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Operation from '@dxos/compute/Operation';
import { Database, Obj } from '@dxos/echo';
import { log } from '@dxos/log';
import { type Conversation, analyze } from '@dxos/pipeline-conversation';
import * as Wire from '@dxos/plugin-routine/Wire';

import { BrainOperation } from '#types';

import * as ConversationRoutine from '../ConversationRoutine.ts';
import { recordRun } from './record-run.ts';

const NOTHING = { read: 0, facts: 0, forgotten: 0 };

/** Reads the conversation, and records what that took beside its facts. */
const analyzeRecorded = (conversation: Conversation, subject: ConversationRoutine.Subject, since: string | undefined) =>
  recordRun(
    { subject, name: Obj.getLabel(subject) ?? ConversationRoutine.ROUTINE_NAME, unit: 'messages' },
    (onProgress) => analyze(conversation, { profile: ConversationRoutine.profileOf(subject), since, onProgress }),
  );

const handler = BrainOperation.AnalyzeConversation.pipe(
  Operation.withHandler(
    Effect.fnUntraced(function* ({ subject: subjectRef, since, routine: routineRef }) {
      const subject = yield* Database.load(subjectRef);
      if (!ConversationRoutine.isSubject(subject)) {
        log.warn('not a conversation', { subject: subjectRef.uri });
        return NOTHING;
      }
      if (routineRef) {
        const routine = yield* Database.load(routineRef);
        if (yield* ConversationRoutine.isDuplicate(subject, routine)) {
          yield* Wire.setRoutineEnabled(routine, false);
          return NOTHING;
        }
      }
      const conversation = yield* ConversationRoutine.load(subject);
      if (!conversation) {
        return NOTHING;
      }
      return yield* analyzeRecorded(conversation, subject, since);
    }),
  ),
  Operation.opaqueHandler,
);

export default handler;
