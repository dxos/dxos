//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Capability from '@dxos/app-framework/Capability';
import * as ClientCapabilities from '@dxos/plugin-client/ClientCapabilities';
import { toPublicKey } from '@dxos/protocols/buf';

import { AssistantCapabilities } from '#types';

import { repositoryInstructions, repositorySkills } from '../util/repository-extensions.ts';

/** A chat with a working folder gets the instructions and the skills of the repository there. */
export default Capability.makeModule(
  Effect.fnUntraced(function* () {
    const manager = yield* Capability.Service;
    // Read per call, as the client can start after this module.
    const device = () => toPublicKey(manager.getAll(ClientCapabilities.Client).at(0)?.halo.device?.deviceKey)?.toHex();
    return [
      Capability.contribute(AssistantCapabilities.HarnessExtension, repositoryInstructions({ device })),
      Capability.contribute(AssistantCapabilities.HarnessExtension, repositorySkills({ device })),
    ];
  }),
);
