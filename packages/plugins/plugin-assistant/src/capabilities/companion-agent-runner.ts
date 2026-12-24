//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import * as ReadOnly from '@dxos/app-toolkit/ReadOnly';
import { Obj } from '@dxos/echo';

import { AssistantOperation } from '#types';

import { ReadOnlyHostError } from '../errors.ts';

/** Asks an object's companion chat, the same one its assistant panel shows. */
export default Capability.makeModule(
  Effect.fnUntraced(function* () {
    const invoker = yield* Capabilities.OperationInvoker;
    const manager = yield* Capability.Service;

    const runner: AppCapabilities.CompanionAgentRunner = {
      run: Effect.fnUntraced(function* ({ subject, prompt, context }) {
        if (ReadOnly.isActive(manager)) {
          return yield* Effect.fail(new ReadOnlyHostError());
        }
        yield* invoker.invoke(
          AssistantOperation.RunPromptInChat,
          { companionTo: subject, prompt, context, wait: true },
          { spaceId: Obj.getDatabase(subject)?.spaceId },
        );
      }),
    };

    return Capability.contribute(AppCapabilities.CompanionAgentRunner, runner);
  }),
);
