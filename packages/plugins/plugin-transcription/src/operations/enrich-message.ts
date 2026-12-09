//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Operation from '@dxos/compute/Operation';
import { Database, Type } from '@dxos/echo';
import { type EntityLookup, linkTranscriptMessage, makeDatabaseLookup } from '@dxos/pipeline-transcription';
import { Organization, Person } from '@dxos/types';

import { TranscriptOperation } from '#types';

/** Only people and organizations are linked, so a name that matches the meeting or a document is not. */
const ENTITY_TYPES = [Person.Person, Organization.Organization].flatMap((schema) => Type.getTypename(schema) ?? []);

/**
 * Links the proper nouns in a transcript message to the space's people and organizations, rewriting the
 * text with reference links; a noun with no clear match is kept as a candidate.
 */
const handler: Operation.WithHandler<typeof TranscriptOperation.EnrichMessage> = TranscriptOperation.EnrichMessage.pipe(
  Operation.withHandler(
    Effect.fnUntraced(function* ({ message }) {
      const { db } = yield* Database.Service;
      const search = makeDatabaseLookup(db);
      const lookup: EntityLookup = (noun, context) => search(noun, { types: ENTITY_TYPES, ...context });
      const enriched = yield* Effect.promise(() => linkTranscriptMessage(message, lookup));
      return { message: enriched };
    }),
  ),
);

export default handler;
