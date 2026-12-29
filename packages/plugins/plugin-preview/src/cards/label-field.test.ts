//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';
import { describe, test } from 'vitest';

import { Annotation, DXN, Obj, Type } from '@dxos/echo';

import { getLabelField } from './label-field.ts';

class Paper extends Type.makeObject<Paper>(DXN.make('com.example.type.paper', '0.1.0'))(
  Schema.Struct({
    title: Schema.optional(Schema.String),
    doi: Schema.optional(Schema.String),
  }).pipe(Annotation.LabelAnnotation.set(['title', 'doi'])),
) {}

class Note extends Type.makeObject<Note>(DXN.make('com.example.type.note', '0.1.0'))(
  Schema.Struct({ text: Schema.optional(Schema.String) }),
) {}

describe('getLabelField', () => {
  test('is the first label field that holds a value', ({ expect }) => {
    expect(getLabelField(Paper, Obj.make(Paper, { title: 'Folding', doi: '10.1/x' }))).toBe('title');
    expect(getLabelField(Paper, Obj.make(Paper, { doi: '10.1/x' }))).toBe('doi');
    expect(getLabelField(Paper, Obj.make(Paper, { title: ' ', doi: '10.1/x' }))).toBe('doi');
  });

  test('is undefined when no label field holds a value, the type names none, or there is no type', ({ expect }) => {
    expect(getLabelField(Paper, Obj.make(Paper, {}))).toBeUndefined();
    expect(getLabelField(Note, Obj.make(Note, { text: 'x' }))).toBeUndefined();
    expect(getLabelField(undefined, { title: 'Folding' })).toBeUndefined();
  });
});
