//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Capability from '@dxos/app-framework/Capability';
import * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';

import { RepositorySkill } from '#skills';

/** Puts the plugin's skill in the registry, where a chat's skills are looked up. */
export default Capability.makeModule(() =>
  Effect.succeed([Capability.contribute(AppCapabilities.SkillDefinition, RepositorySkill)]),
);
