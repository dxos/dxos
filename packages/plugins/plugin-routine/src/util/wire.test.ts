//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';
import { describe, test } from 'vitest';

import * as Instructions from '@dxos/compute/Instructions';
import * as Operation from '@dxos/compute/Operation';
import * as Routine from '@dxos/compute/Routine';
import * as Script from '@dxos/compute/Script';
import * as Trigger from '@dxos/compute/Trigger';
import { DXN, Obj, Ref } from '@dxos/echo';

import { blank } from '../templates/index.ts';
import { isRunInstructions, runInstructionsRef } from './run-instructions.ts';
import { makeRoutine, wireTriggers } from './wire.ts';

describe('wire', () => {
  test('makeRoutine produces a typed Routine', ({ expect }) => {
    const routine = makeRoutine({ name: 'Test', triggers: [] });
    expect(Routine.instanceOf(routine)).toBe(true);
    expect(Obj.instanceOf(Routine.Routine, routine)).toBe(true);
    expect(Obj.getLabel(routine)).toBe('Test');
    expect(routine.triggers).toEqual([]);
    expect(routine.spec).toBeUndefined();
  });

  test('a routine action is any stored operation: a registry record or a script', ({ expect }) => {
    const record = Operation.serialize(
      Operation.make({
        meta: { key: DXN.make('com.example.operation.noop'), name: 'Noop' },
        input: Schema.Void,
        output: Schema.Void,
      }),
    );
    const script = Script.make({ name: 'Count' });
    for (const target of [record, script]) {
      const routine = makeRoutine({ name: 'R', spec: { kind: 'runnable', runnable: Ref.make(target) } });
      expect(Routine.runnableRef(routine)?.target).toBe(target);
      expect(Operation.isStored(target)).toBe(true);
    }
  });

  test('makeRoutine wires an instructions action so a single add yields a runnable routine', ({ expect }) => {
    const instructions = Instructions.make({ name: 'Body', text: 'do something' });
    const trigger = Trigger.make({ spec: Trigger.specTimer('0 9 * * *') });
    const routine = makeRoutine({ name: 'R', instructions, trigger });

    // The routine owns the instructions, and the trigger dispatches RunInstructions with those instructions
    // bound into the trigger input so no separate persistence step is needed.
    expect(Routine.instructionsRef(routine)?.target?.id).toBe(instructions.id);
    expect(routine.triggers[0]?.target?.id).toBe(trigger.id);
    expect(isRunInstructions(trigger.runnable)).toBe(true);
    const bound = trigger.input?.instructions;
    expect(Ref.isRef(bound) ? bound.target?.id : undefined).toBe(instructions.id);
    // A trigger with no explicit `remote` flag runs locally.
    expect(trigger.remote).toBeUndefined();
  });

  test('makeRoutine preserves an explicit trigger remote override', ({ expect }) => {
    const trigger = Trigger.make({ remote: true });
    const routine = makeRoutine({ name: 'R', trigger });
    expect(routine.triggers[0]?.target?.remote).toBe(true);
  });

  test('makeRoutine wires triggers supplied via the `triggers` array', ({ expect }) => {
    const instructions = Instructions.make({ name: 'Body', text: 'do something' });
    const trigger = Trigger.make({ spec: Trigger.specTimer('0 9 * * *') });
    const routine = makeRoutine({ name: 'R', instructions, triggers: [Ref.make(trigger)] });
    expect(isRunInstructions(trigger.runnable)).toBe(true);
    const bound = trigger.input?.instructions;
    expect(Ref.isRef(bound) ? bound.target?.id : undefined).toBe(instructions.id);
  });

  test('makeRoutine leaves pre-set trigger bindings alone when there is no action', ({ expect }) => {
    const trigger = Trigger.make({});
    const preset = runInstructionsRef();
    Obj.update(trigger, (trigger) => {
      trigger.runnable = preset;
    });
    makeRoutine({ name: 'R', trigger });
    expect(trigger.runnable?.uri).toBe(preset.uri);
  });

  test('wiring an operation drops an empty `input` an earlier editor left behind', ({ expect }) => {
    const trigger = Trigger.make({ input: { input: {}, priority: '{{event.data.priority}}' } });
    makeRoutine({
      name: 'R',
      spec: { kind: 'runnable', runnable: Ref.fromURI(DXN.make('org.example.operation.sync')) },
      trigger,
    });
    expect(trigger.input).toEqual({ priority: '{{event.data.priority}}' });
  });

  test('re-wiring instructions keeps the input already bound for them', ({ expect }) => {
    const instructions = Instructions.make({ name: 'Body', text: 'do something' });
    const trigger = Trigger.make({});
    const routine = makeRoutine({ name: 'R', instructions, trigger });
    Obj.update(trigger, (trigger) => {
      trigger.input = { ...trigger.input, input: { topic: 'news' } };
    });

    wireTriggers(routine);

    expect(trigger.input?.input).toEqual({ topic: 'news' });
  });

  describe('blank template', () => {
    test('is the default no-op template', ({ expect }) => {
      expect(blank.id).toBe('org.dxos.routine.blank');
      expect(blank.label).toBe('Blank');
      expect(typeof blank.scaffold).toBe('function');
    });
  });

  // EDGE runs only a deployed function, so `PublishRoutine` points a remote trigger at the function its Script was
  // published as; a later rewire (saving the trigger, say) must not point it back at the Script.
  test('a remote trigger keeps the function its Script was published as', ({ expect }) => {
    const script = Script.make({ name: 'Pipeline' });
    const published = Operation.serialize(
      Operation.make({
        meta: { key: DXN.make('com.example.operation.pipeline'), name: 'Pipeline' },
        input: Schema.Void,
        output: Schema.Void,
      }),
    );
    Obj.update(published, (published) => {
      published.source = Ref.make(script);
    });
    const remote = Trigger.make({ spec: Trigger.specTimer('0 9 * * *'), remote: true });
    const local = Trigger.make({ spec: Trigger.specTimer('0 9 * * *') });
    const routine = makeRoutine({
      name: 'R',
      spec: { kind: 'runnable', runnable: Ref.make(script) },
      triggers: [Ref.make(remote), Ref.make(local)],
    });
    Obj.update(remote, (remote) => {
      remote.runnable = Ref.make(published);
    });

    wireTriggers(routine);
    expect(remote.runnable?.target).toBe(published);
    expect(local.runnable?.target).toBe(script);

    // A new action is not what the function was published from, so the trigger takes it.
    const other = Script.make({ name: 'Other' });
    Obj.update(routine, (routine) => {
      routine.spec = { kind: 'runnable', runnable: Ref.make(other) };
    });
    wireTriggers(routine);
    expect(remote.runnable?.target).toBe(other);
  });
});
