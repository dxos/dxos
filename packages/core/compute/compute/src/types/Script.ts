//
// Copyright 2025 DXOS.org
//

// @import-as-namespace

import * as Schema from 'effect/Schema';

import { Annotation, DXN, Format, Obj, Ref, Type } from '@dxos/echo';
import { Text } from '@dxos/schema';

/**
 * Source script.
 */
export class Script extends Type.makeObject<Script>(DXN.make('org.dxos.type.script', '0.1.0'))(
  Schema.Struct({
    name: Schema.String.pipe(Schema.optional),
    description: Format.Text.pipe(Schema.optional),
    /** Name a sheet formula calls the script by, e.g. `FX` in `=FX("USD", "EUR")`. */
    binding: Schema.String.pipe(Annotation.FormInputAnnotation.set(false), Schema.optional),
    // TODO(burdon): Change to hash of deployed content.
    // Whether source has changed since last deploy.
    changed: Schema.Boolean.pipe(Annotation.FormInputAnnotation.set(false), Schema.optional),
    source: Ref.Ref(Text.Text).pipe(Annotation.FormInputAnnotation.set(false)),
  }).pipe(
    Annotation.LabelAnnotation.set(['name']),
    Annotation.IconAnnotation.set({ icon: 'ph--code--regular', hue: 'sky' }),
    Annotation.UserType.set(),
  ),
) {}

type Props = Omit<Obj.MakeProps<typeof Script>, 'source'> & { source?: string };

export const make = ({ source = '', ...props }: Props = {}): Script =>
  Obj.make(Script, { ...props, source: Ref.make(Text.make({ content: source })) });
