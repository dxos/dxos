//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';

import { AiContext } from '@dxos/assistant';
import * as Agent from '@dxos/compute/Agent';
import * as Process from '@dxos/compute/Process';
import type * as Skill from '@dxos/compute/Skill';
import { type Database } from '@dxos/echo';

// Apart from `catalog.ts`, which code mode's sandbox loads: the conversation's binder brings the assistant with it.

/** The skills enabled in this conversation, or none where it has no binder. */
export const enabledSkills: Effect.Effect<
  Skill.Skill[],
  never,
  Agent.Service | Process.ManagerService | Database.Service
> = AiContext.useCurrentBinder((binder) =>
  Effect.promise(() => binder.sync()).pipe(Effect.map(() => binder.getSkills())),
).pipe(Effect.orElseSucceed((): Skill.Skill[] => []));

/**
 * {@link enabledSkills} where an agent's conversation is bound, and none elsewhere, since an operation that only reads a skill
 * runs with no conversation behind it too.
 */
export const enabledSkillsIfBound: Effect.Effect<Skill.Skill[], never, Database.Service> = Effect.gen(function* () {
  const agent = yield* Effect.serviceOption(Agent.Service);
  const manager = yield* Effect.serviceOption(Process.ManagerService);
  if (Option.isNone(agent) || Option.isNone(manager)) {
    return [];
  }
  return yield* enabledSkills.pipe(
    Effect.provideService(Agent.Service, agent.value),
    Effect.provideService(Process.ManagerService, manager.value),
  );
});
