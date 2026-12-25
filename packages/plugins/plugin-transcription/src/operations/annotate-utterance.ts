//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Operation from '@dxos/compute/Operation';
import { Database, Type } from '@dxos/echo';
import { type EntityLookup, annotateUtterance, makeDatabaseLookup } from '@dxos/pipeline-transcription';
import { Organization, Person } from '@dxos/types';

import { TranscriptOperation } from '#types';

/** Only people and organizations are linked, so a name that matches the meeting or a document is not. */
const ENTITY_TYPES = [Person.Person, Organization.Organization].flatMap((schema) => Type.getTypename(schema) ?? []);

/** Finds the proper nouns of an utterance; one with no clear match in the space is annotated but not linked. */
const handler: Operation.WithHandler<typeof TranscriptOperation.AnnotateUtterance> =
  TranscriptOperation.AnnotateUtterance.pipe(
    Operation.withHandler(
      Effect.fnUntraced(function* ({ utterance }) {
        const { db } = yield* Database.Service;
        const search = makeDatabaseLookup(db);
        const lookup: EntityLookup = (noun, context) => search(noun, { types: ENTITY_TYPES, ...context });
        const annotations = yield* Effect.promise(() => annotateUtterance(utterance, lookup));
        return { annotations };
      }),
    ),
  );

export default handler;
