//
// Copyright 2026 DXOS.org
//

import * as Skill from '@dxos/compute/Skill';

import { CodingOperation } from '#types';

const SKILL_KEY = 'org.dxos.skill.coding.repository';

/** Lets an agent read the skills a repository has; the chat's `repositorySkills` extension lists them. */
const skill: Skill.Definition = {
  key: SKILL_KEY,
  make: () =>
    Skill.make({
      key: SKILL_KEY,
      name: 'Repository',
      description: 'Reads the skills of the repository a chat works in.',
      tools: Skill.toolDefinitions({ operations: [CodingOperation.ReadRepositorySkill] }),
    }),
};

export default skill;
