//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Capability from '@dxos/app-framework/Capability';
import * as AssistantCapabilities from '@dxos/plugin-assistant/AssistantCapabilities';

import * as Workspace from '../Workspace.ts';

/** A chat made from another, by a fork or a delegation, takes over the folder it works in. */
export default Capability.makeModule(() =>
  Effect.succeed(Capability.contribute(AssistantCapabilities.SessionAspect, Workspace.aspect)),
);
