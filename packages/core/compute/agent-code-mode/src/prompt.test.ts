//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';
import { describe, expect, test } from 'vitest';

import { describeFields, describeInput } from '@dxos/assistant/Describe';
import * as Operation from '@dxos/compute/Operation';
import * as Skill from '@dxos/compute/Skill';
import { Database, Obj, Ref, Type } from '@dxos/echo';
import * as EffectEx from '@dxos/effect/EffectEx';
import { DXN } from '@dxos/keys';

import { EffectDialect } from './dialect-effect.ts';
import { renderTypes } from './Dialect.ts';
import { conciseError } from './eval-tool.ts';
import * as CodeModeSkill from './skill/CodeModeSkill.ts';

class Person extends Type.makeObject<Person>(DXN.make('com.example.type.person', '0.1.0'))(
  Schema.Struct({ name: Schema.String }),
) {}

class Task extends Type.makeObject<Task>(DXN.make('com.example.type.task', '0.1.0'))(
  Schema.Struct({
    title: Schema.String,
    status: Schema.Literals(['open', 'done']),
    priority: Schema.optional(Schema.Number),
    owner: Schema.optional(Ref.Ref(Person)),
    tags: Schema.Array(Schema.String),
  }),
) {}

describe('prompt', () => {
  test('fields are described with their types, references included', ({ expect }) => {
    expect(describeFields(Task.fields)).toEqual([
      { name: 'title', type: 'string', optional: false },
      { name: 'status', type: '"open" | "done"', optional: false },
      { name: 'priority', type: 'number', optional: true },
      { name: 'owner', type: 'Ref<com.example.type.person>', optional: true },
      { name: 'tags', type: 'string[]', optional: false },
    ]);
  });

  test('the types section renders each field with its type', ({ expect }) => {
    const rendered = renderTypes([
      {
        typename: 'com.example.type.task',
        dxn: 'dxn:com.example.type.task:0.1.0',
        kind: 'object',
        fields: describeFields(Task.fields),
      },
    ]);
    expect(rendered).toContain(
      '- `com.example.type.task` — title: string, status: "open" | "done", priority?: number, ' +
        'owner?: Ref<com.example.type.person>, tags: string[]',
    );
  });

  test('an operation input states refs as refs, not as the URI strings of the tool projection', ({ expect }) => {
    const input = Schema.Struct({
      task: Ref.Ref(Task),
      options: Schema.optional(Schema.Struct({ note: Schema.String, owners: Schema.Array(Ref.Ref(Person)) })),
    });
    expect(describeInput(input)).toEqual(
      '{ task: Ref<com.example.type.task>, options?: { note: string, owners: Ref<com.example.type.person>[] } }',
    );
    expect(describeInput(Schema.Struct({}))).toEqual('{}');
    expect(describeInput(Schema.Void)).toEqual('none');
    // `Operation.make` does not require a struct, so any other input is labelled as it is.
    expect(describeInput(Schema.String)).toEqual('string');
    expect(describeInput(Schema.suspend(() => Schema.Struct({ id: Schema.String })))).toEqual('{ id: string }');
  });

  test('an object of a registered type is named by its type, not spelled out as a record', ({ expect }) => {
    // As a create operation's output holds the object it made: code uses it, rather than looking inside it.
    expect(describeInput(Schema.Struct({ object: Type.getSchema(Task), any: Obj.Unknown }))).toEqual(
      '{ object: com.example.type.task, any: object }',
    );
  });

  test("a type's union of more than four tagged variants is named by its tags", ({ expect }) => {
    const variant = (tag: string) => Schema.TaggedStruct(tag, { text: Schema.String });
    const many = Schema.Union(['a', 'b', 'c', 'd', 'e'].map(variant));
    expect(describeFields({ block: many })).toEqual([
      { name: 'block', type: '{ _tag: "a" | "b" | "c" | "d" | "e", … }', optional: false },
    ]);
    // Four or fewer are still spelled out, since their fields are short enough to be worth stating.
    const few = Schema.Union(['a', 'b'].map(variant));
    expect(describeFields({ block: few })).toEqual([
      { name: 'block', type: '{ _tag: "a", text: string } | { _tag: "b", text: string }', optional: false },
    ]);
    // An operation's input is what the model writes, so it keeps every variant's fields.
    expect(describeInput(Schema.Struct({ block: many }))).toContain('{ _tag: "e", text: string }');
  });

  test('the types section says how to see a shortened union, and only when a type has one', ({ expect }) => {
    const type = (field: string) => ({
      typename: 'com.example.type.note',
      dxn: 'dxn:com.example.type.note:0.1.0',
      kind: 'object' as const,
      fields: [{ name: 'block', type: field, optional: false }],
    });
    const [{ type: shortened }] = describeFields({
      block: Schema.Union(['a', 'b', 'c', 'd', 'e'].map((tag) => Schema.TaggedStruct(tag, {}))),
    });
    expect(renderTypes([type(shortened)])).toContain("print an existing value of that type to see a variant's fields");
    expect(renderTypes([type('string')])).not.toContain('shortened to its tags');
  });

  test('the effect dialect documents an operation by the schema Operation.invoke decodes against', ({ expect }) => {
    const Close = Operation.make({
      meta: { key: DXN.make('com.example.operation.close'), name: 'Close', description: 'Closes a task.' },
      input: Schema.Struct({ task: Ref.Ref(Task) }),
      output: Schema.Void,
    });
    const close = {
      name: 'close',
      description: 'Closes a task.',
      // What the tool projection states: a URI string, which `Operation.invoke` would reject.
      parameters: { type: 'object', properties: { task: { type: 'string' } } },
      definition: Close,
      invoke: () => Effect.void,
    };
    const instructions = EffectDialect.instructions({ types: [], operations: [close] });
    // The prompt has the model discover operations with `search`, which gives each one's input.
    expect(instructions).not.toContain('Closes a task.');
    expect(instructions).toContain('yield* search(words)');
    expect(instructions).not.toContain('"type":"string"');
  });

  test('the code mode skill links every reference doc, and its instructions name each', async ({ expect }) => {
    const skill = CodeModeSkill.make();
    expect(Skill.getResourceNames(skill)).toEqual(CodeModeSkill.RESOURCES.map(({ name }) => name));
    for (const { name } of CodeModeSkill.RESOURCES) {
      expect(CodeModeSkill.API).toContain(`yield* read('${CodeModeSkill.key}', '${name}')`);
    }
    const queries = await EffectEx.runPromise(
      Skill.loadResource(skill, 'queries.md').pipe(Effect.provide(Database.notAvailable)),
    );
    expect(queries).toContain('Filter.id(id)');
    // A formatter reading a snippet as top-level code turns `yield*` into multiplication.
    for (const { name, text } of CodeModeSkill.RESOURCES) {
      expect(text.includes('yield * '), name).toBe(false);
    }
    // Models guessed `result.value`; the field is `success`.
    expect(CodeModeSkill.RESOURCES.find(({ name }) => name === 'errors.md')?.text).toContain(
      "{ _tag: 'Success', success }",
    );
  });

  test('a failure keeps its head and drops serialized values', () => {
    const schemaDump = JSON.stringify({ ast: 'x'.repeat(5_000) });
    const error = conciseError(
      `InvalidDraftError: content: Missing key\ncaused by:\nError: content: Missing key\ncaused by:\nError: ${schemaDump}`,
    );
    expect(error.startsWith('InvalidDraftError: content: Missing key\ncaused by:')).toBe(true);
    expect(error).toContain('characters omitted]');
    expect(error.length).toBeLessThan(1_100);
  });

  test('a short failure is unchanged', () => {
    expect(conciseError('boom')).toEqual('boom');
  });
});
