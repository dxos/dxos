//
// Copyright 2026 DXOS.org
//

import * as SkillManagerSkill from '@dxos/assistant-toolkit/SkillManagerSkill';
import * as Skill from '@dxos/compute/Skill';
import { Ref } from '@dxos/echo';

/**
 * Skills every session has unless its reader turned them off, whatever created it (a chat, a meeting, a routine, a
 * thread): the Skill Manager, without which an agent cannot find the skills it was not started with, and those plugins
 * contribute as an `AssistantCapabilities.DefaultSkill`.
 */
export const sessionDefaultSkills = (contributed: readonly Pick<Skill.Definition, 'key'>[]): Ref.Ref<Skill.Skill>[] =>
  [SkillManagerSkill, ...contributed].map(({ key }) => Ref.fromURI(Skill.registryURI(key)));
