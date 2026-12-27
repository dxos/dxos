//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as Option from 'effect/Option';

import { AiService, AiUsage } from '@dxos/ai';
import * as ServiceBroker from '@dxos/compute/ServiceBroker';
import { type Obj } from '@dxos/echo';
import * as RdfStore from '@dxos/echo-memory/RdfStore';
import { log } from '@dxos/log';
import { type AnalyzeProgress, Profile } from '@dxos/pipeline-conversation';

import * as ConversationRun from '../ConversationRun.ts';

/** Runs `analyze`, and records what it took beside the facts it stored, in the space's store where the host has one. */
export const recordRun = <A, E, R>(
  { subject, name, unit }: { subject: Obj.Unknown } & Pick<ConversationRun.Run, 'name' | 'unit'>,
  analyze: (onProgress: (progress: AnalyzeProgress) => void) => Effect.Effect<A, E, R | AiService.AiService>,
) =>
  Effect.gen(function* () {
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
        name,
        unit,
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

    return yield* analyze((next) => {
      progress = next;
    }).pipe(
      Effect.provideService(
        AiService.AiService,
        AiUsage.instrument(ai, (call) => calls.push(call)),
      ),
      // One that is stopped has done what it was asked to.
      Effect.onExit((exit) => record(Exit.isSuccess(exit) || Exit.hasInterrupts(exit) ? 'done' : 'failed')),
    );
  }).pipe(Effect.scoped);
