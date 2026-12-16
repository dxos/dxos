//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Operation from '@dxos/compute/Operation';
import * as Skill from '@dxos/compute/Skill';
import { Database, Filter, Obj } from '@dxos/echo';

import { sameKey, skillKey } from './catalog.ts';
import { UpdateSkill } from './definitions.ts';

export default UpdateSkill.pipe(
  Operation.withHandler(
    Effect.fnUntraced(function* ({ key, append, instructions, name, description }) {
      // Only a space's own skills: a plugin's skill is rebuilt from code, so an edit to it would not last.
      const skill = (yield* Database.query(Filter.type(Skill.Skill)).run).find((candidate) =>
        sameKey(skillKey(candidate), key),
      );
      if (skill === undefined) {
        return yield* Effect.fail(
          new Skill.NotFoundError({
            message: `This space has no skill \`${key}\`; a plugin's skill cannot be changed, so create one instead.`,
            context: { key },
          }),
        );
      }

      if (instructions !== undefined || append !== undefined) {
        const text = yield* Database.load(skill.instructions.source);
        Obj.update(text, (text) => {
          const base = instructions ?? text.content;
          text.content = append === undefined ? base : `${base.trimEnd()}\n\n${append.trim()}`;
        });
      }
      if (name !== undefined || description !== undefined) {
        Obj.update(skill, (skill) => {
          if (name !== undefined) {
            skill.name = name;
          }
          if (description !== undefined) {
            skill.description = description;
          }
        });
      }

      return { key: skillKey(skill), uri: String(Obj.getURI(skill)) };
    }),
  ),
);
