//
// Copyright 2025 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';

import * as Capability from '@dxos/app-framework/Capability';
import * as Operation from '@dxos/compute/Operation';
import { Format, Type } from '@dxos/echo';
import { PropertyMetaAnnotationId } from '@dxos/echo/internal';
import * as SpaceCapabilities from '@dxos/plugin-space/SpaceCapabilities';
import * as SpaceOperation from '@dxos/plugin-space/SpaceOperation';

import { Markdown } from '#types';

/** The create dialog's form: the format is chosen once, since a document never changes format. */
const CreateDocumentSchema = Schema.Struct({
  name: Schema.optional(Schema.String.annotate({ title: 'Name' })),
  format: Markdown.DocumentFormat.pipe(
    Format.FormatAnnotation.set(Format.TypeFormat.SingleSelect),
    Schema.annotate({
      title: 'Format',
      [PropertyMetaAnnotationId]: {
        singleSelect: {
          options: [
            { id: 'markdown', title: 'Markdown' },
            { id: 'richtext', title: 'Rich text' },
          ],
        },
      },
    }),
    // Left empty, a document is markdown, as agents and specs expect.
    Schema.optional,
  ),
});

export default Capability.makeModule(
  Effect.fnUntraced(function* () {
    return Capability.contribute(SpaceCapabilities.CreateObjectEntry, {
      id: Type.getTypename(Markdown.Document),
      inputSchema: CreateDocumentSchema,
      createObject: (props, options) =>
        Effect.gen(function* () {
          const object = Markdown.make(props);
          return yield* Operation.invoke(
            SpaceOperation.AddObject,
            {
              object,
              target: options.target,
            },
            { spaceId: options.db.spaceId },
          );
        }),
    });
  }),
);
