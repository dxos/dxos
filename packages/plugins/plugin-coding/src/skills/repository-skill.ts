//
// Copyright 2026 DXOS.org
//

import * as Skill from '@dxos/compute/Skill';

import { CodingOperation } from '#types';

const key = 'org.dxos.skill.coding.repository';

/** Lets an agent read the skills a repository has; `RepositoryExtension.skills` lists them. */
const skill: Skill.Definition = {
  key,
  make: () =>
    Skill.make({
      key,
      name: 'Repository',
      description: 'Reads the skills of the repository a chat works in.',
      tools: Skill.toolDefinitions({ operations: [CodingOperation.ReadRepositorySkill] }),
    }),
};

export default skill;
