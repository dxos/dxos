//
// Copyright 2026 DXOS.org
//

import * as SkillManagerSkill from '@dxos/assistant-toolkit/SkillManagerSkill';
import * as Skill from '@dxos/compute/Skill';
import { Ref } from '@dxos/echo';

/**
 * Skills every session has unless its reader turned them off, whatever created it (a chat, a meeting, a routine, a
 * thread): without the Skill Manager an agent cannot find the skills it was not started with. `contributed` are those
 * plugins add with `AssistantCapabilities.DefaultSkill`.
 */
export const sessionDefaultSkills = (contributed: readonly Ref.Ref<Skill.Skill>[]): readonly Ref.Ref<Skill.Skill>[] => [
  Ref.fromURI(Skill.registryURI(SkillManagerSkill.key)),
  ...contributed,
];
