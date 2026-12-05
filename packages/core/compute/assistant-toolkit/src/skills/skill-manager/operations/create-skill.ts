//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import { ToolId } from '@dxos/ai';
import * as ContainerModel from '@dxos/app-toolkit/ContainerModel';
import * as DefaultParent from '@dxos/app-toolkit/DefaultParent';
import { AiContext } from '@dxos/assistant';
import * as Operation from '@dxos/compute/Operation';
import * as Skill from '@dxos/compute/Skill';
import * as Template from '@dxos/compute/Template';
import { Database, Filter, Obj, Query, Ref } from '@dxos/echo';

import { registered, sameKey, skillKey } from './catalog.ts';
import { CreateSkill, SkillKeyTakenError } from './definitions.ts';

/**
 * Where a derived key lives: no plugin publishes under it, since plugin keys start with their author's reverse domain,
 * and a key a skill already has is refused anyway.
 */
const USER_SKILL_PREFIX = 'user.skill';

export default CreateSkill.pipe(
  Operation.withHandler(
    Effect.fnUntraced(function* ({
      name,
      description,
      instructions,
      key: requested,
      agentCanEnable = true,
      tools = [],
      enable = true,
    }) {
      const taken = [
        ...(yield* registered(Query.select(Filter.type(Skill.Skill)))),
        ...(yield* Database.query(Filter.type(Skill.Skill)).run),
      ].map(skillKey);
      const isTaken = (key: string) => taken.some((other) => sameKey(other, key));

      let key = requested;
      if (key === undefined) {
        const base = `${USER_SKILL_PREFIX}.${camelCase(name)}`;
        key = base;
        for (let suffix = 2; isTaken(key); suffix++) {
          key = `${base}${suffix}`;
        }
      } else if (isTaken(key)) {
        return yield* Effect.fail(
          new SkillKeyTakenError({
            message: `A skill already has the key \`${key}\`; pick another, or change that skill with update-skill.`,
            context: { key },
          }),
        );
      }

      const skill = Skill.make({
        key,
        name,
        description,
        instructions: Template.make({ source: instructions }),
        tools: tools.map((tool) => ToolId.make(Operation.toolNameFromKey(tool))),
        agentCanEnable,
      });
      // Filed where the app files a new skill, so the user finds it in the navigator.
      yield* ContainerModel.add({ object: skill, target: yield* DefaultParent.resolve(skill) });

      const enabled = enable
        ? yield* AiContext.bindCurrent({ skills: [Ref.make(skill)] }).pipe(
            Effect.as(true),
            // An MCP script runs with no conversation behind it: the skill is created all the same.
            Effect.catchTag('NoCurrentSessionError', () => Effect.succeed(false)),
          )
        : false;

      return { key, uri: String(Obj.getURI(skill)), enabled };
    }),
  ),
);

/** The final segment of a derived key: camelCase letters and digits, starting with a letter, as a DXN name needs. */
const camelCase = (text: string): string => {
  const words = text.match(/[a-zA-Z0-9]+/g) ?? [];
  const joined = words
    .map((word, index) =>
      index === 0 ? word.toLowerCase() : word.charAt(0).toUpperCase() + word.slice(1).toLowerCase(),
    )
    .join('');
  return /^[a-z]/.test(joined) ? joined : `skill${joined.charAt(0).toUpperCase()}${joined.slice(1)}`;
};
