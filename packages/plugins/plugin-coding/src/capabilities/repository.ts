//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Capability from '@dxos/app-framework/Capability';
import * as AssistantCapabilities from '@dxos/plugin-assistant/AssistantCapabilities';
import * as ClientCapabilities from '@dxos/plugin-client/ClientCapabilities';
import { toPublicKey } from '@dxos/protocols/buf';

import { RepositorySkill } from '#skills';

import { repositoryInstructions, repositorySkills } from '../repository/extensions.ts';

/** A chat with a working folder gets the instructions of the repository there, the list of its skills, and what reads one. */
export default Capability.makeModule(
  Effect.fnUntraced(function* () {
    const manager = yield* Capability.Service;
    // Read per call, as the client can start after this module.
    const device = () => toPublicKey(manager.getAll(ClientCapabilities.Client).at(0)?.halo.device?.deviceKey)?.toHex();
    return [
      Capability.contribute(AssistantCapabilities.HarnessExtension, repositoryInstructions({ device })),
      Capability.contribute(AssistantCapabilities.HarnessExtension, repositorySkills({ device })),
      Capability.contribute(AssistantCapabilities.DefaultSkill, RepositorySkill),
    ];
  }),
);
