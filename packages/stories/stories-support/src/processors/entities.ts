//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import { Database } from '@dxos/echo';
import { Entities } from '@dxos/pipeline-support';

import { Contract, EntityExtractor } from '../contracts/index.ts';
import { type SupportCapabilities } from '../plugins/index.ts';

/** Offers the shared entity extraction under the story's contract, over the host's space. */
export const makeEntityExtractor = ({ db }: SupportCapabilities.Host): EntityExtractor.Implementation => ({
  extract: ({ sender }) =>
    Entities.extract({ sender }).pipe(
      Effect.provide(Database.layer(db)),
      Effect.mapError(
        (cause) =>
          new Contract.ProcessorError({
            message: cause.message,
            cause,
            context: { contract: EntityExtractor.EntityExtractor.key, method: 'extract' },
          }),
      ),
    ),
});
