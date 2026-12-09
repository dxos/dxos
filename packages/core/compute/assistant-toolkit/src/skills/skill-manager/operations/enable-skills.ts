//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Result from 'effect/Result';

import { AiContext } from '@dxos/assistant';
import * as Operation from '@dxos/compute/Operation';
import * as Skill from '@dxos/compute/Skill';
import { Database, Filter } from '@dxos/echo';

import { EnableSkills } from './definitions.ts';

export default EnableSkills.pipe(
  Operation.withHandler(
    Effect.fnUntraced(function* ({ keys }) {
      const enabled: Skill.Skill[] = [];
      const rejected: { key: string; reason: string }[] = [];

      for (const key of keys) {
        const result = yield* Skill.resolve(key).pipe(
          Effect.mapError(() => ({ key, reason: 'Skill not found in registry.' })),
          Effect.result,
        );
        if (Result.isFailure(result)) {
          rejected.push(result.failure);
          continue;
        }
        if (!result.success.agentCanEnable) {
          rejected.push({ key, reason: 'Skill does not allow agent auto-enable (agentCanEnable is not set).' });
          continue;
        }
        // A space copy wins, as in the skill picker: it is a fork that carries the user's edits.
        const [fork] = yield* Database.query(Filter.and(Filter.type(Skill.Skill), Filter.key(key))).run;
        enabled.push(fork ?? result.success);
      }

      if (enabled.length > 0) {
        yield* AiContext.bindCurrent({
          skills: enabled.map(Skill.makeRef),
        });
      }

      return { enabled, rejected };
    }),
  ),
);
