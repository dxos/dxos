//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import {
  Credential,
  Instructions,
  Operation,
  OperationHandlerSet,
  Process,
  ServiceResolver,
  Skill,
  StorageService,
  Template,
  Trace,
  Trigger,
  TriggerEvent,
} from './index.ts';

describe('umbrella re-exports', () => {
  test('top-level re-exports preserve source-package namespace nesting', ({ expect }) => {
    // Operation primitives.
    expect(Operation).toBeDefined();
    expect(OperationHandlerSet).toBeDefined();

    // Skill primitives.
    expect(Skill).toBeDefined();
    expect(Skill.make).toBeTypeOf('function');
    expect(Instructions).toBeDefined();
    expect(Template).toBeDefined();

    // Function primitives.
    expect(Process).toBeDefined();
    expect(Trigger).toBeDefined();
    expect(TriggerEvent).toBeDefined();
    expect(Trace).toBeDefined();
    expect(ServiceResolver).toBeDefined();
    expect(StorageService).toBeDefined();
    expect(Credential).toBeDefined();

    // Errors live in the namespace that owns them.
    expect(Operation.FunctionNotFoundError).toBeDefined();
  });
});
