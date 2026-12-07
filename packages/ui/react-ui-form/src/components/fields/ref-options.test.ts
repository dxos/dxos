//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';
import { describe, test } from 'vitest';

import { Annotation, DXN, Entity, Obj, Type } from '@dxos/echo';

import { defaultGetOptions, withEntityIcons } from './ref-options.ts';

class Project extends Type.makeObject<Project>(DXN.make('com.example.type.project', '0.1.0'))(
  Schema.Struct({ name: Schema.String }).pipe(
    Annotation.LabelAnnotation.set(['name']),
    Annotation.IconAnnotation.set({ icon: 'ph--building-office--regular', hue: 'amber' }),
  ),
) {}

class Note extends Type.makeObject<Note>(DXN.make('com.example.type.note', '0.1.0'))(
  Schema.Struct({ name: Schema.String }).pipe(Annotation.LabelAnnotation.set(['name'])),
) {}

describe('withEntityIcons', () => {
  test('gives default options their type icon and hue', ({ expect }) => {
    const results: Obj.Any[] = [Obj.make(Project, { name: 'Apollo' })];
    expect(withEntityIcons(defaultGetOptions(results), results)).toEqual([
      {
        id: Entity.getURI(results[0], { prefer: 'named' }),
        label: 'Apollo',
        icon: 'ph--building-office--regular',
        iconHue: 'amber',
      },
    ]);
  });

  test("fills a caller's options, which name no icon, and keeps their other fields", ({ expect }) => {
    const results: Obj.Any[] = [Obj.make(Project, { name: 'Apollo' })];
    const id = Entity.getURI(results[0], { prefer: 'named' });
    expect(withEntityIcons([{ id, label: 'Custom', description: 'key' }], results)).toEqual([
      { id, label: 'Custom', description: 'key', icon: 'ph--building-office--regular', iconHue: 'amber' },
    ]);
  });

  test("keeps an option's own icon", ({ expect }) => {
    const results: Obj.Any[] = [Obj.make(Project, { name: 'Apollo' })];
    const option = { id: Entity.getURI(results[0], { prefer: 'named' }), label: 'Apollo', icon: 'ph--star--regular' };
    expect(withEntityIcons([option], results)).toEqual([option]);
  });

  test('leaves an option without an icon when its type has none or no entity matches', ({ expect }) => {
    const results: Obj.Any[] = [Obj.make(Note, { name: 'Memo' })];
    const options = [...defaultGetOptions(results), { id: 'echo:///unknown', label: 'Unknown' }];
    expect(withEntityIcons(options, results)).toEqual(options);
  });
});
