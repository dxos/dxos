//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import * as Script from '@dxos/compute/Script';
import { Obj } from '@dxos/echo';
import * as ClientPlugin from '@dxos/plugin-client/ClientPlugin';
import * as Harness from '@dxos/plugin-testing/Harness';

import * as ScriptPlugin from '#meta';
import { ScriptOperation } from '#types';

await Harness.preload({ plugins: [ClientPlugin.make({}), ScriptPlugin.make()] });

describe('CreateScript', () => {
  test('creates a script from the props the create-object form collects', async ({ expect }) => {
    await using harness = await Harness.createComposerTestApp({
      plugins: [ClientPlugin.make({}), ScriptPlugin.make()],
    });

    const { object } = await harness.invoke(ScriptOperation.CreateScript, {
      initialTemplateId: 'com.example.operation.script.ping',
    });

    expect(Obj.instanceOf(Script.Script, object)).toBe(true);
    expect(object.name).toBe('Ping');
    expect(object.source.target?.content).toContain('com.example.operation.script.ping');
  });

  test('all props are optional', async ({ expect }) => {
    await using harness = await Harness.createComposerTestApp({
      plugins: [ClientPlugin.make({}), ScriptPlugin.make()],
    });

    const { object } = await harness.invoke(ScriptOperation.CreateScript, {});

    expect(Obj.instanceOf(Script.Script, object)).toBe(true);
  });
});
