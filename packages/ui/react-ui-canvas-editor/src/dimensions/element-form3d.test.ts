//
// Copyright 2026 DXOS.org
//

import * as Option from 'effect/Option';
import * as SchemaAST from 'effect/SchemaAST';
import { describe, expect, test } from 'vitest';

import { NumberLayoutAnnotation, StepAnnotation } from '@dxos/react-ui-form';
import { type Scene } from '@dxos/scene';
import { VECTOR_AXIS_LAYOUT } from '@dxos/ui-types';

import { BorderField3D, LayerField, RoundedField3D, StyleGridField3D, applyStyleChoice } from '../components/index.ts';
import {
  ELEMENT_FORM_FIELDS,
  ELEMENT_FORM_OVERRIDES,
  ElementForm,
  elementFormIntents,
  elementFormValues,
} from './element-form3d.ts';

const cube: Scene.Element3D = { id: 'box', kind: 'cube', label: 'Cube' };

/** Whether the struct `ast` marks `name` optional. */
const optional = (ast: SchemaAST.AST, name: string) =>
  SchemaAST.isObjects(ast) && ast.propertySignatures.find((field) => field.name === name)?.type.context?.isOptional;

describe('element form', () => {
  test('a vector field marks none of its axes required', () => {
    const rotation = SchemaAST.isObjects(ElementForm.ast)
      ? ElementForm.ast.propertySignatures.find((field) => field.name === 'rotation')
      : undefined;
    const inner = rotation && SchemaAST.isUnion(rotation.type) ? rotation.type.types[0] : rotation?.type;
    for (const axis of ['x', 'y', 'z']) {
      expect(inner && optional(inner, axis)).toBe(true);
    }
  });

  test('an element with no transform shows the identity and saving it writes nothing', () => {
    const values = elementFormValues(cube);
    expect(values.rotation).toEqual({ x: 0, y: 0, z: 0 });
    expect(values.scale).toEqual({ x: 1, y: 1, z: 1 });
    expect(elementFormIntents(cube, values)).toEqual([]);
  });

  test('editing one axis writes the whole vector', () => {
    const values = elementFormValues(cube);
    expect(elementFormIntents(cube, { ...values, rotation: { x: 30 } })).toEqual([
      { kind: 'update', id: 'box', path: ['rotation'], value: { x: 30, y: 0, z: 0 } },
    ]);
  });

  test('steppers move a centre one ground-grid unit, a rotation 15 degrees and a scale a tenth', () => {
    const stepOf = (name: string) => {
      const field = SchemaAST.isObjects(ElementForm.ast)
        ? ElementForm.ast.propertySignatures.find((p) => p.name === name)?.type
        : undefined;
      const struct = field && SchemaAST.isUnion(field) ? field.types[0] : field;
      const axis = struct && SchemaAST.isObjects(struct) ? struct.propertySignatures[0].type : undefined;
      const inner = axis && SchemaAST.isUnion(axis) ? axis.types[0] : axis;
      return inner && Option.getOrUndefined(StepAnnotation.getFromAst(inner));
    };
    expect(stepOf('center')).toBe(1);
    expect(stepOf('rotation')).toBe(15);
    expect(stepOf('scale')).toBe(0.1);
  });

  test('every vector axis aligns its figures to the end and shows its steppers on hover, as 2D does', () => {
    const layoutOf = (name: string) => {
      const field = SchemaAST.isObjects(ElementForm.ast)
        ? ElementForm.ast.propertySignatures.find((p) => p.name === name)?.type
        : undefined;
      const struct = field && SchemaAST.isUnion(field) ? field.types[0] : field;
      const axis = struct && SchemaAST.isObjects(struct) ? struct.propertySignatures[0].type : undefined;
      const inner = axis && SchemaAST.isUnion(axis) ? axis.types[0] : axis;
      return inner && Option.getOrUndefined(NumberLayoutAnnotation.getFromAst(inner));
    };
    for (const name of ['center', 'rotation', 'scale']) {
      expect(layoutOf(name)).toEqual(VECTOR_AXIS_LAYOUT);
    }
  });

  test('centre and scale share one row, as 2D centre and size do', () => {
    expect(ELEMENT_FORM_FIELDS.center).toBeDefined();
    expect(ELEMENT_FORM_OVERRIDES.scale).toMatchObject({ hidden: true });
  });

  test('geometry comes before label, layer and style, as in the 2D form', () => {
    const names = SchemaAST.isObjects(ElementForm.ast)
      ? ElementForm.ast.propertySignatures.map(({ name }) => String(name))
      : [];
    expect(names).toEqual(['center', 'rotation', 'scale', 'label', 'layer', 'overrides']);
  });

  test('rotation takes the first of two columns, so it lines up under the centre', () => {
    expect(ELEMENT_FORM_FIELDS.rotation).toBeDefined();
  });

  test("the style fields are the 2D canvas's: its colour grid at overrides.color, under the Style heading", () => {
    expect(ELEMENT_FORM_FIELDS['overrides.color']).toBe(StyleGridField3D);
    expect(ELEMENT_FORM_OVERRIDES['overrides.color']).toMatchObject({ hideLabel: true });
    expect(ELEMENT_FORM_OVERRIDES.overrides).toMatchObject({ label: 'Style' });
  });

  test("a body's edges and corners are switches, and its fill is its surface", () => {
    expect(ELEMENT_FORM_FIELDS['overrides.stroke']).toBe(BorderField3D);
    expect(ELEMENT_FORM_FIELDS['overrides.corners']).toBe(RoundedField3D);
    expect(ELEMENT_FORM_OVERRIDES['overrides.fill']).toMatchObject({ label: 'Surface' });
  });

  test("a pick in the colour grid writes the element's hue and tone, keeping its surface", () => {
    const element: Scene.Element3D = { ...cube, overrides: { color: 'blue', fill: 'glass' } };
    const values = elementFormValues(element);
    const overrides = applyStyleChoice(values.overrides ?? {}, { hue: 'red', tone: 1 }, true);
    expect(elementFormIntents(element, { ...values, overrides })).toEqual([
      { kind: 'update', id: 'box', path: ['overrides'], value: { color: 'red/1', fill: 'glass' } },
    ]);
  });

  test('opacity steps by a tenth, as in 2D', () => {
    const style = SchemaAST.isObjects(ElementForm.ast)
      ? ElementForm.ast.propertySignatures.find((field) => field.name === 'overrides')?.type
      : undefined;
    const inner = style && SchemaAST.isUnion(style) ? style.types[0] : style;
    const opacity =
      inner && SchemaAST.isObjects(inner) ? inner.propertySignatures.find((f) => f.name === 'opacity') : undefined;
    const type = opacity && SchemaAST.isUnion(opacity.type) ? opacity.type.types[0] : opacity?.type;
    expect(type && Option.getOrUndefined(StepAnnotation.getFromAst(type))).toBe(0.1);
  });

  test("the layer is edited as in 2D: the form shows it and a change writes the element's layer", () => {
    expect(elementFormValues({ ...cube, layer: 'back' }).layer).toBe('back');
    const values = elementFormValues(cube);
    expect(elementFormIntents(cube, { ...values, layer: 'front' })).toEqual([
      { kind: 'update', id: 'box', path: ['layer'], value: 'front' },
    ]);
    expect(ELEMENT_FORM_FIELDS.layer).toBe(LayerField);
  });
});
