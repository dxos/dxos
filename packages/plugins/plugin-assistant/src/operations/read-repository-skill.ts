//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Agent from '@dxos/compute/Agent';
import * as Operation from '@dxos/compute/Operation';
import * as Workspace from '@dxos/compute/Workspace';
import { Identity } from '@dxos/halo';

import { AssistantOperation } from '#types';

import { RepositorySkillNotFoundError } from '../errors.ts';
import { listSkills } from '../util/repository.ts';

const handler: Operation.WithHandler<typeof AssistantOperation.ReadRepositorySkill> =
  AssistantOperation.ReadRepositorySkill.pipe(
    Operation.withHandler(
      Effect.fnUntraced(function* ({ name }) {
        const device = (yield* Identity.getDevicesSnapshot).find(({ current }) => current);
        const folder = yield* Workspace.resolve(yield* Agent.currentSession, device?.key);
        if (!folder) {
          return yield* Effect.fail(
            new RepositorySkillNotFoundError({
              message: 'This chat has no working folder, so there is no repository to read skills from.',
              context: { name },
            }),
          );
        }
        const skills = yield* listSkills(folder);
        // Repositories also refer to a skill by its folder, whose name its frontmatter can differ from.
        const skill =
          skills.find((candidate) => candidate.name === name) ??
          skills.find((candidate) => candidate.path.split('/').at(-2) === name);
        if (!skill) {
          const names = skills.map((candidate) => candidate.name).join(', ') || 'none';
          return yield* Effect.fail(
            new RepositorySkillNotFoundError({
              message: `The repository has no skill '${name}'. It has: ${names}.`,
              context: { name, folder: folder.path },
            }),
          );
        }
        const { bytes } = yield* folder.machine.readFile(skill.path);
        const directory = skill.path.slice(0, skill.path.lastIndexOf('/'));
        return `Files the skill names are relative to ${directory}.\n\n${new TextDecoder().decode(bytes)}`;
      }),
    ),
  );

export default handler;
