//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import * as LayoutOperation from '@dxos/app-toolkit/LayoutOperation';

import { createExitResponder } from '../exit-responder.ts';

/** Emitted by the shell when an exit is requested: any Quit, closing the window, or a macOS logout. */
const EXIT_REQUESTED_EVENT = 'composer://exit-requested';

/** Answers the shell's exit requests. The shell holds the exit until this module confirms or cancels it. */
export default Capability.makeModule(
  Effect.fnUntraced(function* () {
    const capabilities = yield* Capability.Service;
    const { invokePromise } = yield* Capabilities.OperationInvoker;

    const unlisten = yield* Effect.promise(async () => {
      const { listen } = await import('@tauri-apps/api/event');
      const { invoke } = await import('@tauri-apps/api/core');

      return listen(
        EXIT_REQUESTED_EVENT,
        createExitResponder({
          guards: () => capabilities.getAll(AppCapabilities.UnsavedChanges),
          answer: (command) => invoke(command),
          showToast: (toast) => invokePromise(LayoutOperation.AddToast, toast),
        }),
      );
    });

    yield* Effect.addFinalizer(() => Effect.sync(() => unlisten()));
    return [];
  }),
);
