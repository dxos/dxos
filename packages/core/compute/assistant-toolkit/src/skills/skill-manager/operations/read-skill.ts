//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Operation from '@dxos/compute/Operation';
import * as Skill from '@dxos/compute/Skill';
import * as Template from '@dxos/compute/Template';
import { Database, Filter, Query } from '@dxos/echo';

import { enabledSkillsIfBound, knownSkills, registered, sameKey, skillKey } from './catalog.ts';
import { ReadSkill } from './definitions.ts';

export default ReadSkill.pipe(
  Operation.withHandler(
    Effect.fnUntraced(function* ({ key, resource }) {
      const spaceSkills = yield* Database.query(Filter.type(Skill.Skill)).run.pipe(
        Effect.orElseSucceed((): Skill.Skill[] => []),
      );
      const matches = (candidate: Skill.Skill) => sameKey(skillKey(candidate), key);
      // A space copy wins: it is a fork that carries the user's edits.
      const skill =
        spaceSkills.find(matches) ??
        knownSkills(
          [...(yield* registered(Query.select(Filter.type(Skill.Skill)))), ...spaceSkills],
          yield* enabledSkillsIfBound,
        ).find(matches);
      if (skill === undefined) {
        return yield* Effect.fail(new Skill.NotFoundError({ context: { key } }));
      }
      const names = Skill.getResourceNames(skill);
      if (resource !== undefined) {
        const text = yield* Skill.loadResource(skill, resource);
        if (text === undefined) {
          return yield* Effect.fail(
            new Skill.NotFoundError({
              message: `Skill \`${key}\` has no resource \`${resource}\`; it has: ${names.join(', ') || 'none'}.`,
              context: { key, resource },
            }),
          );
        }
        return text;
      }
      const instructions = yield* Template.processTemplate(skill.instructions);
      return names.length === 0
        ? instructions
        : `${instructions}\n\nResources (read one with its name): ${names.map((name) => `\`${name}\``).join(', ')}`;
    }),
  ),
);
