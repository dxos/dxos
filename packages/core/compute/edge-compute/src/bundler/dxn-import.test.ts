//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';
import { build } from 'esbuild-wasm';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, test } from 'vitest';

import * as Operation from '@dxos/compute/Operation';
import { Type } from '@dxos/echo';
import { EchoTestBuilder } from '@dxos/echo-client/testing';
import { DXN } from '@dxos/keys';

import { makeDatabaseDxnResolver } from './dxn-resolver.ts';
import { type DxnImportResolver, dxnImportPlugin, generateModule } from './plugins/dxn-import-plugin.ts';

const SCRIPT = `
import MyOperation from 'dxn:com.example.operation.addNumbers' with { type: 'dx-operation' };
import MyType from 'dxn:com.example.type.myType' with { type: 'dx-type' };

export default { MyOperation, MyType };
`;

/**
 * Bundles `source` with the dxn plugin, keeping `@dxos/*` external so the output runs against this workspace.
 */
const bundle = async (source: string, resolve: DxnImportResolver) => {
  const result = await build({
    stdin: { contents: source, loader: 'ts', resolveDir: import.meta.dirname },
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'neutral',
    external: ['@dxos/*', 'effect', 'effect/*'],
    logLevel: 'silent',
    plugins: [dxnImportPlugin({ resolve })],
  });
  return result.outputFiles[0].text;
};

describe('dxn imports', () => {
  const builder = new EchoTestBuilder();
  let outDir: string;

  beforeAll(async () => {
    await builder.open();
    // The bundle's bare `@dxos/*` imports resolve from the package, so it is written beneath it.
    outDir = await mkdtemp(join(import.meta.dirname, '.dxn-import-'));
  });

  afterAll(async () => {
    await builder.close();
    await rm(outDir, { recursive: true, force: true });
  });

  test('resolves operations and types from the database and inlines them', async ({ expect }) => {
    const { db } = await builder.createDatabase({ types: [Operation.PersistentOperation] });

    db.add(
      Operation.serialize(
        Operation.make({
          meta: {
            key: DXN.make('com.example.operation.addNumbers'),
            name: 'My Operation',
            description: 'Adds two numbers.',
          },
          input: Schema.Struct({ a: Schema.Number, b: Schema.Number }),
          output: Schema.Number,
        }),
      ),
    );

    class MyType extends Type.makeObject<MyType>(DXN.make('com.example.type.myType', '0.1.0'))(
      Schema.Struct({ title: Schema.String }),
    ) {}
    await db.addType(MyType);
    await db.flush();

    const code = await bundle(SCRIPT, makeDatabaseDxnResolver(db));
    expect(code).toContain('Operation.deserialize');
    expect(code).toContain('Type.makeObjectFromJsonSchema');

    const file = join(outDir, 'script.mjs');
    await writeFile(file, code);
    const { default: exports } = await import(/* @vite-ignore */ file);

    expect(Operation.isOperationDefinition(exports.MyOperation)).toBe(true);
    expect(exports.MyOperation.meta.key).toBe('dxn:com.example.operation.addNumbers');
    expect(exports.MyOperation.meta.description).toBe('Adds two numbers.');
    expect(Schema.decodeUnknownSync(exports.MyOperation.input)({ a: 1, b: 2 })).toEqual({ a: 1, b: 2 });

    expect(Type.getTypename(exports.MyType)).toBe('com.example.type.myType');
    expect(Type.getMeta(exports.MyType).version).toBe('0.1.0');
  });

  test('matches the version a type import names', async ({ expect }) => {
    const { db } = await builder.createDatabase();
    class VersionedType extends Type.makeObject<VersionedType>(DXN.make('com.example.type.versioned', '0.1.0'))(
      Schema.Struct({ title: Schema.String }),
    ) {}
    await db.addType(VersionedType);
    await db.flush();
    const resolve = makeDatabaseDxnResolver(db);

    await expect(
      bundle(
        `import X from 'dxn:com.example.type.versioned:0.1.0' with { type: 'dx-type' }; export default X;`,
        resolve,
      ),
    ).resolves.toContain('Type.makeObjectFromJsonSchema');
    await expect(
      bundle(
        `import X from 'dxn:com.example.type.versioned:0.2.0' with { type: 'dx-type' }; export default X;`,
        resolve,
      ),
    ).rejects.toThrow(/No type found for "dxn:com.example.type.versioned:0.2.0"/);
  });

  test('keeps a `__proto__` key in a snapshot as an own property', async ({ expect }) => {
    const code = generateModule({
      kind: 'type',
      typename: 'com.example.type.proto',
      jsonSchema: JSON.parse('{"properties":{"__proto__":{"type":"string"}}}'),
    });
    const argument = /makeObjectFromJsonSchema\((.*)\);$/m.exec(code)?.[1];
    // Evaluating the emitted argument is the point: it must rebuild the same value the snapshot held.
    // oxlint-disable-next-line typescript/no-implied-eval
    const value = new Function(`return ${argument};`)();
    expect(Object.keys(value.jsonSchema.properties)).toEqual(['__proto__']);
  });

  test('fails the build when the import attribute is missing', async ({ expect }) => {
    await expect(
      bundle(`import X from 'dxn:com.example.type.myType'; export default X;`, async () => undefined),
    ).rejects.toThrow(/needs an import attribute/);
  });

  test('fails the build when the DXN does not resolve', async ({ expect }) => {
    await expect(
      bundle(
        `import X from 'dxn:com.example.type.missing' with { type: 'dx-type' }; export default X;`,
        async () => undefined,
      ),
    ).rejects.toThrow(/No type found for "dxn:com.example.type.missing"/);
  });

  test('fails the build when the entity is of another kind', async ({ expect }) => {
    await expect(
      bundle(
        `import X from 'dxn:com.example.type.myType' with { type: 'dx-operation' }; export default X;`,
        async () => ({
          kind: 'type',
          typename: 'com.example.type.myType',
          jsonSchema: {},
        }),
      ),
    ).rejects.toThrow(/is a type, but was imported with \{ type: 'dx-operation' \}/);
  });
});
