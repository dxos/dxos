//
// Copyright 2026 DXOS.org
//

import * as Cause from 'effect/Cause';
import * as Effect from 'effect/Effect';
import { useCallback } from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import * as LayoutOperation from '@dxos/app-toolkit/LayoutOperation';
import * as Operation from '@dxos/compute/Operation';
import * as EffectEx from '@dxos/effect/EffectEx';
import { Attention } from '@dxos/react-ui-attention/types';

/**
 * Opens a companion of the plank by its variant. A layout without companions, as a story has, has no handler for it,
 * which is not a failure.
 */
export const useOpenCompanion = (attendableId: string | undefined): ((variant: string) => void) => {
  const { invoke } = Hooks.useOperationInvoker();
  return useCallback(
    (variant: string) => {
      void EffectEx.runPromise(
        invoke(LayoutOperation.UpdateCompanion, {
          subject: Attention.linkedSegment(variant),
          anchor: attendableId,
        }).pipe(
          Effect.catchCause((cause) => {
            const error = Cause.squash(cause);
            return error instanceof Operation.NoHandlerError ? Effect.void : Effect.failCause(cause);
          }),
        ),
      );
    },
    [invoke, attendableId],
  );
};
