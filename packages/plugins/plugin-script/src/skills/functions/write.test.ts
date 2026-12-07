//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import { describe, test } from 'vitest';

import * as Operation from '@dxos/compute/Operation';
import * as Script from '@dxos/compute/Script';
import { Database, Filter } from '@dxos/echo';
import * as EffectEx from '@dxos/effect/EffectEx';
import * as ClientCapabilities from '@dxos/plugin-client/ClientCapabilities';
import * as ClientEvents from '@dxos/plugin-client/ClientEvents';
import { ClientPlugin, initializeIdentity } from '@dxos/plugin-client/testing';
import * as Harness from '@dxos/plugin-testing/Harness';

import * as ScriptPlugin from '#meta';

import { WriteScript } from './definitions.ts';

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
});
