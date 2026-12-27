//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import type * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import * as Routine from '@dxos/compute/Routine';
import { Filter, Obj } from '@dxos/echo';

import { ROUTINE_NAME, makeTemplate as makeDemoTemplate } from '../seed.ts';

export const TEMPLATE_ID = 'com.example.template.meetingDemoFacts';

/**
 * The meeting demo's space with the Annotate nouns routine's `facts` input set, as a user sets it on the routine's
 * trigger: each new transcript line then also goes through the fact extraction into the space's memory.
 */
export const makeTemplate = (): AppCapabilities.SpaceTemplate => {
  const base = makeDemoTemplate();
  return {
    ...base,
    id: TEMPLATE_ID,
    apply: (options) =>
      base.apply(options).pipe(
        Effect.andThen(
          Effect.promise(async () => {
            const { db } = options.space;
            const routines = await db.query(Filter.type(Routine.Routine, { name: ROUTINE_NAME })).run();
            for (const routine of routines) {
              for (const ref of routine.triggers) {
                const trigger = await ref.load();
                Obj.update(trigger, (trigger) => {
                  trigger.input = { ...trigger.input, facts: true };
                });
              }
            }
            await db.flush();
          }),
        ),
      ),
  };
};
