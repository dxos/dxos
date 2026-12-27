//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Skill from '@dxos/compute/Skill';

import { AssistantOperation } from '#types';

/** Registry key of the skill. */
export const key = 'org.dxos.skill.assistant.repository';

/** Lets an agent read the skills a repository has; the chat's `repositorySkills` extension lists them. */
export const make = (): Skill.Skill =>
  Skill.make({
    key,
    name: 'Repository',
    description: 'Reads the skills of the repository a chat works in.',
    tools: Skill.toolDefinitions({ operations: [AssistantOperation.ReadRepositorySkill] }),
  });
