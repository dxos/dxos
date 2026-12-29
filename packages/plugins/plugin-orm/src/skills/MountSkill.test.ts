//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';
import { describe, test } from 'vitest';

import * as Skill from '@dxos/compute/Skill';
import { DXN, Type } from '@dxos/echo';
import * as SpaceOperation from '@dxos/plugin-space/SpaceOperation';

import * as MountSkill from './MountSkill.ts';

class Part extends Type.makeObject<Part>(DXN.make('com.example.type.part', '0.1.0'))(
  Schema.Struct({ name: Schema.String }),
) {}

describe('MountSkill', () => {
  test('gives the query tool, and names the source, its types and its own notes', ({ expect }) => {
    const skill = MountSkill.make({
      key: 'com.example.skill.parts',
      name: 'Parts',
      description: 'Find parts.',
      about: 'Parts is a catalog of parts.',
      kinds: [{ type: Part, noun: 'a part' }],
      notes: ['A part has a name.'],
    });
    expect(skill.agentCanEnable).toBe(true);
    expect(skill.tools).toEqual(Skill.toolDefinitions({ operations: [SpaceOperation.QueryObjects] }));

    const text = skill.instructions.source.target?.content ?? '';
    expect(text).toContain('Parts is a catalog of parts.');
    expect(text).toContain('- a part: com.example.type.part');
    expect(text).toContain(Skill.toolName(SpaceOperation.QueryObjects));
    expect(text).toContain('- A part has a name.');
  });
});
