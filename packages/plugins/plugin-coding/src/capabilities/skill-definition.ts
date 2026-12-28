//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Capability from '@dxos/app-framework/Capability';
import * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import * as Skill from '@dxos/compute/Skill';
import { Ref } from '@dxos/echo';
import * as AssistantCapabilities from '@dxos/plugin-assistant/AssistantCapabilities';

import { RepositorySkill } from '#skills';

/** Every session has the skill: without it an agent cannot read those its working folder is listed to have. */
export default Capability.makeModule(() =>
  Effect.succeed([
    Capability.contribute(AppCapabilities.SkillDefinition, RepositorySkill),
    Capability.contribute(AssistantCapabilities.DefaultSkill, Ref.fromURI(Skill.registryURI(RepositorySkill.key))),
  ]),
);
