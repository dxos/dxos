//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Schema from 'effect/Schema';
import { describe, test } from 'vitest';

import { OpaqueToolkit } from '@dxos/ai';
import * as Operation from '@dxos/compute/Operation';
import * as Skill from '@dxos/compute/Skill';
import { Registry } from '@dxos/echo';
import { makeRegistry } from '@dxos/echo-client';
import * as EffectEx from '@dxos/effect/EffectEx';
import { DXN } from '@dxos/keys';

import { makeToolExecutionService, makeToolResolverFromOperations } from '../tool-runtime/services.ts';
import { createToolkit } from './toolkit.ts';

const define = (key: string) =>
  Operation.make({
    meta: { key: DXN.make(key), name: key },
    input: Schema.Struct({}),
    output: Schema.Struct({}),
  });

const Read = define('org.dxos.operation.test.read');
const ReadTable = define('org.dxos.operation.test.readTable');

const toolNames = (skills: Skill.Skill[], registry: ReturnType<typeof makeRegistry>) =>
  Effect.gen(function* () {
    const toolkit = yield* createToolkit({ skills });
    return Object.keys(toolkit.toolkit.tools).sort();
  }).pipe(
    Effect.provide(
      Layer.mergeAll(
        makeToolResolverFromOperations(),
        makeToolExecutionService({ invoke: () => Effect.die(new Error('not invoked')) }),
      ).pipe(
        Layer.provideMerge(Layer.succeed(Registry.Service, registry)),
        Layer.provideMerge(OpaqueToolkit.providerLayer(OpaqueToolkit.empty)),
      ),
    ),
    EffectEx.runPromise,
  );

describe('createToolkit', () => {
  // A space copy made before the plugin added an operation still lists only the old tools.
  test("a copy of a registry skill gains the operations the registry's skill has since added", async ({ expect }) => {
    const current = Skill.make({
      key: 'org.dxos.skill.test',
      name: 'Test',
      tools: Skill.toolDefinitions({ operations: [Read, ReadTable] }),
    });
    const copy = Skill.make({
      key: 'org.dxos.skill.test',
      name: 'Test',
      tools: Skill.toolDefinitions({ operations: [Read] }),
    });
    const registry = makeRegistry({
      initial: [current, Operation.serialize(Read), Operation.serialize(ReadTable)],
    });

    expect(await toolNames([copy], registry)).toEqual([Operation.toolName(Read), Operation.toolName(ReadTable)].sort());
  });
});
