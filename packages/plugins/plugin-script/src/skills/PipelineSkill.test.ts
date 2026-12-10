//
// Copyright 2026 DXOS.org
//

import { describe, expect, test } from 'vitest';

import * as Skill from '@dxos/compute/Skill';
import { Obj } from '@dxos/echo';
import { Text } from '@dxos/schema';

import { SCRIPT_FORMAT, WriteScript } from './functions/index.ts';
import * as PipelineSkill from './PipelineSkill.ts';

describe('PipelineSkill', () => {
  test('carries the script format WriteScript describes, as a resource its instructions name', () => {
    const skill = PipelineSkill.make();
    expect(Skill.getResourceNames(skill)).toEqual([PipelineSkill.SCRIPT_FORMAT_RESOURCE]);

    const resource = skill.resources?.[PipelineSkill.SCRIPT_FORMAT_RESOURCE].peek();
    expect(Obj.instanceOf(Text.Text, resource) ? resource.content : undefined).toBe(SCRIPT_FORMAT);
    expect(WriteScript.meta.description).toContain(SCRIPT_FORMAT);
    expect(skill.instructions.source.peek()?.content).toContain(`\`${PipelineSkill.SCRIPT_FORMAT_RESOURCE}\``);
  });

  test('instructions carry each operation key and input, and the fields of the types a pipeline writes', () => {
    const instructions = PipelineSkill.make().instructions.source.peek()?.content ?? '';
    expect(instructions).toContain(PipelineSkill.REFERENCE);
    for (const operation of [PipelineSkill.CreatePipeline, PipelineSkill.TestPipeline, WriteScript]) {
      expect(PipelineSkill.REFERENCE).toContain(String(operation.meta.key));
    }
    expect(PipelineSkill.REFERENCE).toMatch(/org\.dxos\.type\.taskSet: .*milestones: /);
    expect(PipelineSkill.REFERENCE).toContain('TaskSet.make({ name })');
  });

  test('offers the conversion of an existing routine beside the creation of a new pipeline', () => {
    const skill = PipelineSkill.make();
    expect(skill.tools).toContain(Skill.toolName(PipelineSkill.ConvertToPipeline));
    expect(skill.tools).toContain(Skill.toolName(PipelineSkill.CreatePipeline));
  });
});
