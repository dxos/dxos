//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Schema from 'effect/Schema';

import { Annotation, DXN, Ref, Type } from '@dxos/echo';
import { Person } from '@dxos/types';

/** A publication; its authors are rows of the same catalog. */
export class Publication extends Type.makeObject<Publication>(DXN.make('org.dxos.type.publication', '0.1.0'))(
  Schema.Struct({
    /** OpenAlex holds works with no title. */
    title: Schema.String.pipe(Schema.optional),
    year: Schema.Number,
    citations: Schema.Number,
    /** Where to read it for free; a plain string, as many real addresses do not fit `Format.URL`. */
    pdf: Schema.String.annotate({ title: 'PDF' }).pipe(Schema.optional),
    /** Read with the whole record alone, so a publication in a list has none; the article shows it below the form. */
    abstract: Schema.String.pipe(Annotation.FormInputAnnotation.set(false), Schema.optional),
    /** Left out of the record's form: a publication can have thousands, and they are followed as a relation. */
    authors: Schema.Array(Ref.Ref(Person.Person)).pipe(Annotation.FormInputAnnotation.set(false), Schema.optional),
  }).pipe(
    Annotation.LabelAnnotation.set(['title']),
    Annotation.IconAnnotation.set({ icon: 'ph--article--regular', hue: 'teal' }),
    Annotation.UserType.set(),
  ),
) {}
