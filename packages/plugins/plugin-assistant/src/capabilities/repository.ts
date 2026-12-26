//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Capability from '@dxos/app-framework/Capability';

import { AssistantCapabilities } from '#types';

import { repositoryInstructions, repositorySkills } from '../util/repository-extensions.ts';

/** A chat with a working folder gets the instructions and the skills of the repository there. */
export default Capability.makeModule(() =>
  Effect.succeed([
    Capability.contribute(AssistantCapabilities.HarnessExtension, repositoryInstructions),
    Capability.contribute(AssistantCapabilities.HarnessExtension, repositorySkills),
  ]),
);
