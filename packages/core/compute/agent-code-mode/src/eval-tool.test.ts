//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';
import { describe, test } from 'vitest';

import * as Operation from '@dxos/compute/Operation';
import { DXN } from '@dxos/keys';
import { type ContentBlock } from '@dxos/types';

import type { SandboxOperation } from './Dialect.ts';
import { EVAL_TOOL_NAME, labelEvalCall, labelEvaluation } from './eval-tool.ts';

const makeOperation = (name: string, key: string, title: string, icon?: string): SandboxOperation => ({
  name,
  parameters: {},
  definition: Operation.make({
    input: Schema.Void,
    output: Schema.Void,
    meta: { key: DXN.make(key), name: title, icon },
  }),
  invoke: () => Effect.void,
});

const OPERATIONS = [
  makeOperation('create-task', 'com.example.operation.createTask', 'Create task', 'ph--plus--regular'),
  makeOperation('create-task-list', 'com.example.operation.createTaskList', 'Create task list'),
  makeOperation('update-task', 'com.example.operation.updateTask', 'Update task'),
];

const evalCall = (code: string, title?: string): ContentBlock.ToolCall => ({
  _tag: 'toolCall',
  toolCallId: 'call-1',
  name: EVAL_TOOL_NAME,
  input: JSON.stringify(title === undefined ? { code } : { title, code }),
  providerExecuted: false,
});

const labelCall = labelEvalCall(OPERATIONS);

describe('labelEvalCall', () => {
  test('names a call after the one operation its code invokes', ({ expect }) => {
    const label = labelCall(evalCall(`await ops["create-task"]({ title: 'x' })`));
    expect(label?.displayName).toBe('Create task');
    expect(label?.displayIcon).toBe('ph--plus--regular');
  });

  test('matches the camelCase binding and the key', ({ expect }) => {
    expect(labelCall(evalCall('await ops.updateTask({})'))?.displayName).toBe('Update task');
    const key = String(DXN.make('com.example.operation.updateTask'));
    expect(labelCall(evalCall(`yield* Database.resolve('${key}')`))?.displayName).toBe('Update task');
    expect(labelCall(evalCall(`await ops['com.example.operation.updateTask']({})`))?.displayName).toBe('Update task');
  });

  test('does not match an operation whose name prefixes another', ({ expect }) => {
    expect(labelCall(evalCall('await ops["create-task-list"]({})'))?.displayName).toBe('Create task list');
  });

  test('lists several operations in the order the code invokes them', ({ expect }) => {
    const label = labelCall(evalCall('await ops.updateTask({}); await ops.createTask({})'));
    expect(label?.displayName).toBe('Update task, Create task');
    expect(label?.displayIcon).toBeUndefined();
  });

  test('falls back to the raw input when it is not JSON', ({ expect }) => {
    const label = labelCall({ ...evalCall(''), input: '{"code": "await ops.createTask(' });
    expect(label?.displayName).toBe('Create task');
  });

  test('leaves a call that invokes no operation unnamed', ({ expect }) => {
    expect(labelCall(evalCall(`print(await query('com.example.type.task'))`))).toBeUndefined();
  });

  test('names a call that invokes no operation after its title', ({ expect }) => {
    const label = labelCall(evalCall(`print(await query('com.example.type.mail'))`, 'Count mail per company'));
    expect(label).toEqual({ displayName: 'Count mail per company' });
  });

  test('prefers the title to the operation, keeping a lone operation icon', ({ expect }) => {
    const label = labelCall(evalCall(`await ops["create-task"]({ title: 'x' })`, 'Add the release task'));
    expect(label).toEqual({ displayName: 'Add the release task', displayIcon: 'ph--plus--regular' });
  });

  test('falls back to the operations when the title is empty', ({ expect }) => {
    expect(labelCall(evalCall('await ops.updateTask({})', '  '))?.displayName).toBe('Update task');
  });
});

describe('labelEvaluation', () => {
  const labelRun = labelEvaluation(OPERATIONS);
  const services = [{ key: 'com.example.service.video', method: 'generate', name: 'Video' }];

  test('names a titled evaluation after its title, as its call is', ({ expect }) => {
    const label = labelRun({ title: 'Make a clip', code: 'await ops.updateTask({})', invocations: [], services });
    expect(label).toEqual({ displayName: 'Make a clip' });
  });

  test('names an untitled evaluation after its services, then its operations', ({ expect }) => {
    expect(labelRun({ code: 'await ops.updateTask({})', invocations: [], services })).toEqual({
      displayName: 'Video, Update task',
    });
  });
});
