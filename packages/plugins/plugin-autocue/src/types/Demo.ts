//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';

import { Annotation, DXN, Obj, Type } from '@dxos/echo';
import { FormatAnnotation, TypeFormat } from '@dxos/echo/Format';

/**
 * A demo: the root object for both linking a recorded autocue bundle (a folder of demos with an `autocue.json`
 * manifest, as on dx.pub) and, later, authoring the flow that records one (see tools/autocue/DESIGN.md). Today it
 * holds the bundle's URL.
 */
export class Demo extends Type.makeObject<Demo>(DXN.make('org.dxos.type.autocue.demo', '0.1.0'))(
  Schema.Struct({
    name: Schema.optional(Schema.String).annotate({ title: 'Name' }),
    url: Schema.String.pipe(
      Schema.annotate({
        title: 'URL',
        description: 'The bundle folder, its index.html, or its autocue.json (e.g. https://dx.pub/demo/<slug>/).',
      }),
      FormatAnnotation.set(TypeFormat.URL),
      Schema.optional,
    ),
  }).pipe(
    Annotation.LabelAnnotation.set(['name']),
    Annotation.IconAnnotation.set({ icon: 'ph--film-strip--regular', hue: 'amber' }),
    Annotation.UserType.set(),
  ),
) {}

/** Drives the create form; without it the navtree factory creates an empty demo with no dialog. */
export const CreateSchema = Schema.Struct({
  name: Schema.optional(Schema.String.annotate({ title: 'Name' })),
  url: Schema.optional(
    Schema.String.pipe(
      Schema.annotate({ title: 'URL', description: 'The bundle folder, its index.html, or its autocue.json.' }),
      FormatAnnotation.set(TypeFormat.URL),
    ),
  ),
});

export type MakeProps = Partial<{ name: string; url: string }>;

export const make = ({ name, url }: MakeProps = {}): Demo => Obj.make(Demo, { name, url });
