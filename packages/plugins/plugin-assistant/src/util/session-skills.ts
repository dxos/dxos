//
// Copyright 2026 DXOS.org
//

import * as SkillManagerSkill from '@dxos/assistant-toolkit/SkillManagerSkill';
import * as Skill from '@dxos/compute/Skill';
import { Ref } from '@dxos/echo';

import { RepositorySkill } from '#skills';

/**
 * Skills every session has unless its reader turned them off, whatever created it (a chat, a meeting, a routine, a
 * thread): without the Skill Manager an agent cannot find the skills it was not started with, and without Repository it
 * cannot read those its working folder is listed to have.
 */
export const sessionDefaultSkills: readonly Ref.Ref<Skill.Skill>[] = [
  Ref.fromURI(Skill.registryURI(SkillManagerSkill.key)),
  Ref.fromURI(Skill.registryURI(RepositorySkill.key)),
];
