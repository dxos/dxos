//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import { describe, test } from 'vitest';

import * as Operation from '@dxos/compute/Operation';
import * as Script from '@dxos/compute/Script';
import { Database, Filter, Ref } from '@dxos/echo';
import * as EffectEx from '@dxos/effect/EffectEx';
import * as ClientCapabilities from '@dxos/plugin-client/ClientCapabilities';
import * as ClientEvents from '@dxos/plugin-client/ClientEvents';
import { ClientPlugin, initializeIdentity } from '@dxos/plugin-client/testing';
import * as Harness from '@dxos/plugin-testing/Harness';

import * as ScriptPlugin from '#meta';

import { WriteScript } from './definitions.ts';
import { applyEdits } from './write.ts';

await Harness.preload({ plugins: [ClientPlugin.make({}), ScriptPlugin.make()] });

const SOURCE = "export default 'hello';\n";

describe('WriteScript', () => {
  test('creates a script in the space when none is given, and writes into it after', async ({ expect }) => {
    await using harness = await Harness.createComposerTestApp({
      plugins: [ClientPlugin.make({}), ScriptPlugin.make()],
    });
    const { defaultSpace } = await EffectEx.runAndForwardErrors(
      initializeIdentity(harness.get(ClientCapabilities.Client)),
    );
    await harness.waitForEvent(ClientEvents.SpacesAvailable);

    await harness.runPromise(
      Effect.gen(function* () {
        const created = yield* Operation.invoke(
          WriteScript,
          { source: SOURCE, name: 'Hello' },
          { spaceId: defaultSpace.id },
        );
        const [script] = yield* Database.query(Filter.type(Script.Script)).run;
        expect(created.script).toContain(script.id);
        expect(script.name).toBe('Hello');
        expect((yield* Database.load(script.source)).content).toBe(SOURCE);
      }).pipe(Effect.provide(Database.layer(defaultSpace.db))),
    );
  });

  test('edits change the passages they name and keep the rest of the source', async ({ expect }) => {
    await using harness = await Harness.createComposerTestApp({
      plugins: [ClientPlugin.make({}), ScriptPlugin.make()],
    });
    const { defaultSpace } = await EffectEx.runAndForwardErrors(
      initializeIdentity(harness.get(ClientCapabilities.Client)),
    );
    await harness.waitForEvent(ClientEvents.SpacesAvailable);

    await harness.runPromise(
      Effect.gen(function* () {
        const spaceId = defaultSpace.id;
        yield* Operation.invoke(WriteScript, { source: 'const a = 1;\nconst b = 2;\n', name: 'Edit me' }, { spaceId });
        const [script] = yield* Database.query(Filter.type(Script.Script)).run;
        yield* Operation.invoke(
          WriteScript,
          { script: Ref.make(script), edits: [{ oldText: 'const b = 2;', newText: 'const b = 3;' }] },
          { spaceId },
        );
        expect((yield* Database.load(script.source)).content).toBe('const a = 1;\nconst b = 3;\n');
      }).pipe(Effect.provide(Database.layer(defaultSpace.db))),
    );
  });
});

describe('applyEdits', () => {
  test('applies edits in order, and names an edit whose passage is missing or ambiguous', async ({ expect }) => {
    expect(
      await EffectEx.runPromise(
        applyEdits('one two three', [
          { oldText: 'two', newText: '2' },
          { oldText: 'one 2', newText: '1 2' },
        ]),
      ),
    ).toBe('1 2 three');
    const missing = await EffectEx.runPromise(Effect.flip(applyEdits('one', [{ oldText: 'two', newText: '' }])));
    expect(missing.message).toContain('Edit 1: its oldText does not occur');
    const ambiguous = await EffectEx.runPromise(Effect.flip(applyEdits('a a', [{ oldText: 'a', newText: 'b' }])));
    expect(ambiguous.message).toContain('occurs more than once');
  });
});
