//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Capability from '@dxos/app-framework/Capability';
import * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';

import { GitHubMountSkill, GitHubSkill } from '#skills';

const skillDefinition = () =>
  Effect.succeed([
    Capability.contribute(AppCapabilities.SkillDefinition, GitHubSkill),
    Capability.contribute(AppCapabilities.SkillDefinition, GitHubMountSkill),
  ]);

export default skillDefinition;
