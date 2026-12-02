//
// Copyright 2024 DXOS.org
//

import * as Schema from 'effect/Schema';

import { Annotation, DXN, Format, Type } from '@dxos/echo';

/**
 * @deprecated Use (@dxos/echo/testing)
 */
// TODO(burdon): REMOVE
export class Example extends Type.makeObject<Example>(DXN.make('com.example.type.example', '0.1.0'))(
  Schema.Struct({
    name: Schema.optional(
      Schema.String.pipe(
        Schema.annotate({
          description: 'Full name.',
        }),
      ),
    ),
    email: Format.Email.pipe(Schema.optional),
    // TODO(burdon): Define transforms for objects?
    // address: Schema.optional(
    //   Schema.Struct({
    //     city: Schema.optional(S.String),
    //     zip: Schema.optional(
    //       Schema.String.pipe(
    //         Schema.pattern(/^[0-9]{5}(?:-[0-9]{4})?$/),
    //         Schema.annotate({
    //           description: 'ZIP code.',
    //         }),
    //       ),
    //     ),
    //   }),
    // ),
    admin: Schema.optional(Schema.Boolean),
    rating: Schema.optional(Schema.Number),
  }).pipe(Annotation.UserType.set()),
) {}
