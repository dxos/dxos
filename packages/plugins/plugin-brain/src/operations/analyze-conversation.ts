//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as Option from 'effect/Option';

import { AiService, AiUsage } from '@dxos/ai';
import * as Operation from '@dxos/compute/Operation';
import * as ServiceBroker from '@dxos/compute/ServiceBroker';
import { Database, Obj } from '@dxos/echo';
import * as RdfStore from '@dxos/echo-memory/RdfStore';
import { log } from '@dxos/log';
import { type AnalyzeProgress, type Conversation, Profile, analyze } from '@dxos/pipeline-conversation';
import * as Wire from '@dxos/plugin-routine/Wire';

import { BrainOperation } from '#types';

import * as ConversationRoutine from '../ConversationRoutine.ts';
import * as ConversationRun from '../ConversationRun.ts';

const NOTHING = { read: 0, facts: 0, forgotten: 0 };

/** Reads the conversation, and records what that took beside its facts. */
const analyzeRecorded = Effect.fnUntraced(function* (
  conversation: Conversation,
  subject: ConversationRoutine.Subject,
  since: string | undefined,
) {
  const ai = yield* AiService.AiService;
  const store = yield* ServiceBroker.get(RdfStore.RdfStore).pipe(Effect.option);
  const calls: AiUsage.Call[] = [];
  let progress: AnalyzeProgress = { read: 0, facts: 0, total: 0 };
  const start = Date.now();

  const record = Effect.fnUntraced(function* (status: ConversationRun.Run['status']) {
    if (Option.isNone(store) || (progress.read === 0 && calls.length === 0)) {
      return;
    }
    yield* ConversationRun.record(store.value, {
      id: Profile.uriOf(subject),
      name: Obj.getLabel(subject) ?? ConversationRoutine.ROUTINE_NAME,
      status,
      start,
      end: Date.now(),
      read: progress.read,
      facts: progress.facts,
      firstItemAt: progress.firstAt,
      lastItemAt: progress.lastAt,
      calls,
    }).pipe(
      // The facts are stored by now, and the record is only about them.
      Effect.catch((error) => Effect.sync(() => log.warn('run not recorded', { error }))),
    );
  });

  return yield* analyze(conversation, {
    profile: ConversationRoutine.profileOf(subject),
    since,
    onProgress: (next) => {
      progress = next;
    },
  }).pipe(
    Effect.provideService(
      AiService.AiService,
      AiUsage.instrument(ai, (call) => calls.push(call)),
    ),
    Effect.onExit((exit) => record(Exit.isSuccess(exit) ? 'done' : 'failed')),
  );
}, Effect.scoped);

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
