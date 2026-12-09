//
// Copyright 2026 DXOS.org
//

import { parseSync } from 'oxc-parser';
import { describe, expect, test } from 'vitest';

import * as Ontology from '../../Ontology.ts';
import { type AnalyzeContext } from './common.ts';
import { analyzeTypeScript } from './typescript.ts';

const SOURCE = `/**
 * The store service.
 * Second line of the summary.
 *
 * @deprecated use NewStore
 */
export class Store extends Context.Service<Store, Api>()('code-index/Store') {}

export interface Api extends Base { readonly dir: string; run(input: Input): Effect.Effect<void> }

const DEFAULT = 1;

const make = (dir: string) => Layer.succeed(Store, {} as Api);

const doRun = (input: Input) => Effect.succeed(input);

export const layer = (dir: string): Layer.Layer<Store, StoreError> => Layer.unwrap(make(dir));

export const live = Layer.effect(Store, make('.'));

export const handler = Normalize.pipe(Operation.withHandler(() => 1), Other.decorate);

export const Document = Schema.Struct({ title: Schema.String, nested: { deep: { deeper: { deepest: 1 } } } }).pipe(
  Type.Obj({ typename: 'x', version: '1' }),
);

const internal: Config = load();

export type Alias = Result<Store>;

export function run(input: Input, count = DEFAULT): Effect.Effect<Result<Store>> { return doRun(input as any); }

export class Widget { #secret = 1; private hidden(): void {} public shown: string = 'a'; method(a: number): number { return a + helper(); } }

export namespace Helpers {
  export const StubbedLayer = Layer.succeed(Store, {} as Api);

  const hidden = 1;
}

export class Registry {
  static layerEmpty = Layer.succeed(Store, {} as Api);
  static #secret = 2;
  instanceField = 3;
  static make(): Registry;
  static make(size: number): Registry;
  static make(size?: number): Registry { return new Registry(); }
  static get current(): number { return 1; }
  private static hidden(): void {}
  static #create(): void {}
  instanceMethod(): void {}
}

export default Layer.succeed(Store, {} as Api);

export * from './everything.ts';
export { pick } from './picked.ts';
export * as Inner from './inner.ts';
export * as Missing from 'not-a-real-module';
`;

const IMPORTS = `import * as Context from 'effect/Context';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Schema from 'effect/Schema';
import { Type } from '@dxos/echo';
import * as Operation from '@dxos/compute/Operation';
import type { Input } from './input.ts';
import { StoreError } from './errors.ts';
import { type Config, load } from './config.ts';
import { Normalize } from './normalize.ts';
import { Other } from 'other-lib';
import './side-effect.ts';
`;

const RESOLVED: Record<string, string> = {
  './input.ts': '/repo/src/input.ts',
  './errors.ts': '/repo/src/errors.ts',
  './config.ts': '/repo/src/config.ts',
  './normalize.ts': '/repo/src/normalize.ts',
  './everything.ts': '/repo/src/everything.ts',
  './picked.ts': '/repo/src/picked.ts',
  './inner.ts': '/repo/src/inner.ts',
  './side-effect.ts': '/repo/src/side-effect.ts',
  '@dxos/echo': '/repo/packages/echo/src/index.ts',
  '@dxos/compute/Operation': '/repo/packages/compute/src/Operation.ts',
  'effect': '/repo/node_modules/effect/index.js',
  'other-lib': '/repo/node_modules/other-lib/index.js',
};

const context: AnalyzeContext = {
  root: '/repo',
  path: 'src/Store.ts',
  source: IMPORTS + SOURCE,
  mtime: 7,
  resolve: (_from, specifier) => RESOLVED[specifier],
  packageOf: () => '@dxos/code-index',
};

const document = analyzeTypeScript(context);
const symbol = (name: string) => {
  const found = document.declares.find((candidate) => candidate.name === name);
  if (!found) {
    throw new Error(`no symbol ${name}`);
  }
  return found;
};
const member2 = (specifier: string, path: string) => Ontology.memberIri(specifier, path).value;
const file = (path: string) => Ontology.fileIri(path).value;
const sym = (path: string, name: string) => Ontology.symbolIri(path, name).value;

describe('typescript analyzer', () => {
  test('file node carries its package and parses clean', () => {
    expect(document.parseError).toBeUndefined();
    expect(document.inPackage).toEqual(Ontology.packageIri('@dxos/code-index').value);
    expect(document.language).toEqual('typescript');
    expect(document.testFile).toBeUndefined();
    expect(analyzeTypeScript({ ...context, path: 'src/Store.test.ts' }).testFile).toBe(true);
    expect(analyzeTypeScript({ ...context, path: 'src/view.spec.tsx' }).testFile).toBe(true);
  });

  test('imports split into value, type-only and external', () => {
    expect(document.imports).toEqual(
      expect.arrayContaining([file('src/config.ts'), file('src/normalize.ts'), file('src/side-effect.ts')]),
    );
    // `input.ts` is `import type`; `errors.ts` is a value import whose binding is only ever used in
    // a type position, so it is erased at runtime just the same.
    expect(document.importsType).toEqual([file('src/input.ts'), file('src/errors.ts')]);
    expect(document.imports).not.toContain(file('src/input.ts'));
    expect(document.imports).not.toContain(file('src/errors.ts'));
    // Workspace packages resolve inside the repo and are files; `effect` resolves to node_modules.
    expect(document.imports).toContain(file('packages/echo/src/index.ts'));
    expect(document.importsModule).toEqual(
      expect.arrayContaining(['effect/Context', 'effect/Layer', 'other-lib', 'not-a-real-module']),
    );
  });

  test('re-exports are edges to the re-exported files', () => {
    expect(document.reexports).toEqual([file('src/everything.ts'), file('src/picked.ts'), file('src/inner.ts')]);
  });

  test('a class extending a curried call records the callee as a member IRI', () => {
    expect(symbol('Store').extends).toEqual([member2('effect/Context', 'Service')]);
    expect(symbol('Store').kind).toEqual('class');
  });

  test('an interface extends its heritage', () => {
    expect(symbol('Api').extends).toEqual([]);
    expect(symbol('Api').apiDependsOn).toEqual(
      expect.arrayContaining([file('src/input.ts').replace(/$/, '#Input'), member2('effect/Effect', 'Effect')]),
    );
  });

  test('constructedBy and argument come from the initializer call', () => {
    expect(symbol('live').constructedBy).toEqual([member2('effect/Layer', 'effect')]);
    expect(symbol('live').argument).toEqual([sym('src/Store.ts', 'Store')]);
  });

  test('a pipe rooted in a reference is derivedFrom it, and each stage is pipedThrough', () => {
    const handler = symbol('handler');
    expect(handler.derivedFrom).toEqual([sym('src/normalize.ts', 'Normalize')]);
    expect(handler.constructedBy).toEqual([]);
    expect(handler.pipedThrough).toEqual([
      member2('@dxos/compute/Operation', 'withHandler'),
      sym('packages/compute/src/Operation.ts', 'withHandler'),
      member2('other-lib', 'Other.decorate'),
    ]);
  });

  test('a workspace import records both addressings', () => {
    const schema = symbol('Document');
    expect(schema.constructedBy).toEqual([member2('effect/Schema', 'Struct')]);
    expect(schema.pipedThrough).toEqual(
      expect.arrayContaining([member2('@dxos/echo', 'Type.Obj'), sym('packages/echo/src/index.ts', 'Type')]),
    );
  });

  test('type positions are API, value positions are implementation', () => {
    const layer = symbol('layer');
    expect(layer.apiDependsOn).toEqual(
      expect.arrayContaining([
        member2('effect/Layer', 'Layer'),
        sym('src/Store.ts', 'Store'),
        sym('src/errors.ts', 'StoreError'),
      ]),
    );
    expect(layer.implDependsOn).toEqual(
      expect.arrayContaining([member2('effect/Layer', 'unwrap'), sym('src/Store.ts', 'make')]),
    );
    expect(layer.implDependsOn).not.toContain(sym('src/Store.ts', 'Store'));

    const run = symbol('run');
    expect(run.apiDependsOn).toEqual(
      expect.arrayContaining([sym('src/input.ts', 'Input'), member2('effect/Effect', 'Effect')]),
    );
    expect(run.implDependsOn).toEqual(
      expect.arrayContaining([sym('src/Store.ts', 'doRun'), sym('src/Store.ts', 'DEFAULT')]),
    );
  });

  test('a type-only import used in a type position keeps the import type-only', () => {
    expect(symbol('internal').apiDependsOn).toEqual([sym('src/config.ts', 'Config')]);
    expect(symbol('internal').implDependsOn).toEqual([sym('src/config.ts', 'load')]);
    expect(symbol('internal').exported).toBe(false);
  });

  test('unresolved references are counted, globals are not', () => {
    // make, doRun, DEFAULT, helper, Base, Result, Api… — referenced but neither imported nor
    // declared in this file. A gauge, not an exact contract; it must stay a small fraction of the
    // references the file makes.
    expect(document.unresolvedReferences).toBeGreaterThan(0);
    expect(document.unresolvedReferences).toBeLessThan(20);
  });

  test('doc summary and deprecation come from the leading JSDoc', () => {
    expect(symbol('Store').doc).toEqual('The store service. Second line of the summary.');
    expect(symbol('Store').deprecated).toBe(true);
    expect(symbol('layer').doc).toBeUndefined();
    expect(symbol('layer').deprecated).toBeUndefined();
  });

  test('snippets abbreviate implementation and stay valid TypeScript', () => {
    expect(symbol('layer').snippet).toEqual(
      'export const layer = (dir: string): Layer.Layer<Store, StoreError> => { /*...*/ };',
    );
    expect(symbol('run').snippet).toEqual(
      'export function run(input: Input, count = DEFAULT): Effect.Effect<Result<Store>> { /*...*/ }',
    );
    expect(symbol('internal').snippet).toEqual('declare const internal: Config;');
    expect(symbol('Widget').snippet).not.toContain('#secret');
    expect(symbol('Widget').snippet).not.toContain('hidden');
    expect(symbol('Widget').snippet).toContain("public shown: string = 'a'");
    expect(symbol('Widget').snippet).toContain('method(a: number): number { /*...*/ }');
    expect(symbol('Store').snippet).toEqual(
      "export class Store extends Context.Service<Store, Api>()('code-index/Store') {}",
    );
    // Depth-3 literal kept, depth-4 collapsed.
    expect(symbol('Document').snippet).toContain('title: Schema.String');
    expect(symbol('Document').snippet).toContain('deeper: { /*...*/ }');

    for (const declared of document.declares) {
      const reparsed = parseSync('snippet.ts', declared.snippet ?? '');
      expect(
        reparsed.errors.map((error) => error.message),
        declared.name,
      ).toEqual([]);
    }
  });

  test('namespace members and initialized statics are declarations of their own', () => {
    const member = symbol('Helpers.StubbedLayer');
    expect(member).toMatchObject({ kind: 'variable', exported: true });
    expect(member.constructedBy).toEqual([member2('effect/Layer', 'succeed')]);
    expect(member.snippet).toEqual('export const StubbedLayer = Layer.succeed(Store, {} as Api);');
    // A namespace's non-exported member is still a declaration, just not one that leaves the module.
    expect(symbol('Helpers.hidden').exported).toBe(false);

    const statik = symbol('Registry.layerEmpty');
    expect(statik.constructedBy).toEqual([member2('effect/Layer', 'succeed')]);
    expect(statik.argument).toEqual([sym('src/Store.ts', 'Store')]);
    // A class member only parses inside a class; the snippet carries the header that says so.
    expect(statik.snippet).toEqual('class Registry {\n  static layerEmpty = Layer.succeed(Store, {} as Api);\n}');
    // Private statics and instance fields are not module-level declarations.
    expect(document.declares.map((declared) => declared.name)).not.toContain('Registry.#secret');
    expect(document.declares.map((declared) => declared.name)).not.toContain('Registry.instanceField');
  });

  test('a static method is a function declaration, typed by its signature', () => {
    const method = symbol('Registry.make');
    expect(method).toMatchObject({ kind: 'function', exported: true });
    expect(method.hasType).toBeDefined();
    // The body is implementation; the signature is the API.
    expect(method.snippet).toEqual('class Registry {\n  static make(size?: number): Registry { /*...*/ }\n}');
    // Overload signatures declare nothing of their own.
    expect(document.declares.filter((declared) => declared.name === 'Registry.make')).toHaveLength(1);
    // Accessors, private and instance methods are not module-level declarations.
    const names = document.declares.map((declared) => declared.name);
    for (const name of ['Registry.current', 'Registry.hidden', 'Registry.#create', 'Registry.instanceMethod']) {
      expect(names).not.toContain(name);
    }
  });

  test('a default-exported expression is a declaration with construction', () => {
    // `export default Capability.makeModule(…)` binds no name, but it declares a value all the same.
    expect(symbol('default')).toMatchObject({ kind: 'variable', exported: true });
    expect(symbol('default').constructedBy).toEqual([member2('effect/Layer', 'succeed')]);
    expect(symbol('default').argument).toEqual([sym('src/Store.ts', 'Store')]);
  });

  test('a namespace re-export declares the name it publishes the module under', () => {
    // `canonicalName` is concluded from this by `rules/60-canonical.n3`: the name is a fact of this
    // file and the identifiers it qualifies are facts of the other one.
    const namespace = symbol('Inner');
    expect(namespace.kind).toEqual('namespace');
    expect(namespace.exported).toBe(true);
    expect(namespace.namespaceOf).toEqual([file('src/inner.ts')]);
  });

  test('a namespace re-export of an unresolved module declares nothing', () => {
    // `export * as Missing from 'not-a-real-module'` has no module in the index to qualify, so
    // there is nothing for a rule to join and the symbol would only assert a dangling name.
    expect(document.declares.some((declared) => declared.name === 'Missing')).toBe(false);
  });

  test('references passed into calls are recorded by slot, with the path resolution left over', () => {
    const passing = analyzeTypeScript({
      ...context,
      path: 'src/m.ts',
      source: [
        "import * as Capability from '@dxos/compute/Operation';",
        "import { Normalize } from './normalize.ts';",
        'export const helper = (load: () => number) => {',
        '  const spec = { provides: [Normalize.State] } as const;',
        "  return Capability.lazyModule('m', spec, load);",
        '};',
        'export const M = Normalize.make(1);',
      ].join('\n'),
    });
    const declared = (name: string) => passing.declares.find((candidate) => candidate.name === name);
    // A spec held in a local `const` reads as if written inline; `load` resolves to nothing and is dropped.
    expect(declared('helper')?.passes).toEqual([
      {
        '@id': expect.any(String),
        '@type': 'Argument',
        'callee': [
          member2('@dxos/compute/Operation', 'lazyModule'),
          sym('packages/compute/src/Operation.ts', 'lazyModule'),
        ],
        'slot': '1.provides',
        'reference': [sym('src/normalize.ts', 'Normalize')],
        // `Normalize` is a named import of a file, so the symbol IRI stops at it and `State` is left over.
        'referencePath': 'State',
      },
    ]);
    expect(declared('M')?.constructedBy).toEqual([sym('src/normalize.ts', 'Normalize')]);
    expect(declared('M')?.constructedByPath).toEqual('make');
  });

  test('string literals passed positionally are recorded outside function bodies only', () => {
    const literal = analyzeTypeScript({
      ...context,
      path: 'src/t.ts',
      source: [
        "import { DXN, Type } from '@dxos/echo';",
        "export class Person extends Type.makeObject<Person>(DXN.make('com.example.person', '0.1.0'))(Schema) {}",
        "export const make = () => DXN.make('ignored', '9.9.9');",
      ].join('\n'),
    });
    const declared = (name: string) => literal.declares.find((candidate) => candidate.name === name);
    const dxnMake = [member2('@dxos/echo', 'DXN.make'), sym('packages/echo/src/index.ts', 'DXN')];
    expect(declared('Person')?.passesLiteral).toEqual([
      {
        '@id': expect.any(String),
        '@type': 'Argument',
        'callee': dxnMake,
        'calleePath': 'make',
        'slot': '0',
        'literal': 'com.example.person',
      },
      {
        '@id': expect.any(String),
        '@type': 'Argument',
        'callee': dxnMake,
        'calleePath': 'make',
        'slot': '1',
        'literal': '0.1.0',
      },
    ]);
    // Inside a function the literal is a value of the call, not part of what the declaration is.
    expect(declared('make')?.passesLiteral).toBeUndefined();
  });

  test('a namespace member sees its siblings by bare name', () => {
    const scoped = analyzeTypeScript({
      ...context,
      path: 'src/ns.ts',
      source: [
        "import { Ref } from '@dxos/echo';",
        'export const Task = 0;',
        'export namespace TestSchema {',
        '  export class Task {}',
        '  export const Person = Ref.Ref(Task);',
        '}',
      ].join('\n'),
    });
    const person = scoped.declares.find((candidate) => candidate.name === 'TestSchema.Person');
    // The namespace's own `Task` shadows the top-level one.
    expect(person?.passes?.map((argument) => argument.reference)).toEqual([[sym('src/ns.ts', 'TestSchema.Task')]]);
    expect(person?.implDependsOn).toContain(sym('src/ns.ts', 'TestSchema.Task'));
    expect(person?.implDependsOn).not.toContain(sym('src/ns.ts', 'Task'));
  });

  test('an import used only in top-level statements is a value import', () => {
    const suite = analyzeTypeScript({
      ...context,
      path: 'src/Store.test.ts',
      source: [
        "import { describe, test } from 'vitest';",
        "import { load } from './config.ts';",
        "import { Normalize } from './normalize.ts';",
        "import { StoreError } from './errors.ts';",
        "import { type Input } from './input.ts';",
        '',
        "describe('store', () => {",
        "  test('loads', () => {",
        '    const input: Input = load();',
        '    let error: StoreError | undefined;',
        '  });',
        '});',
        '',
        'Normalize.register();',
      ].join('\n'),
    });
    expect(suite.imports).toEqual(expect.arrayContaining([file('src/config.ts'), file('src/normalize.ts')]));
    // Inside a top-level call, a type annotation is still erased.
    expect(suite.importsType).toEqual([file('src/errors.ts'), file('src/input.ts')]);
    // No declaration exists to carry the edges, so the file's top-level symbol does.
    expect(suite.declares).toHaveLength(1);
    const [topLevel] = suite.declares;
    expect(topLevel).toMatchObject({
      '@id': sym('src/Store.test.ts', Ontology.TOP_LEVEL),
      'name': Ontology.TOP_LEVEL,
      'kind': Ontology.TOP_LEVEL,
      'exported': false,
      'line': 7,
    });
    expect(topLevel.implDependsOn).toEqual(
      expect.arrayContaining([sym('src/config.ts', 'load'), sym('src/normalize.ts', 'Normalize')]),
    );
    expect(topLevel.apiDependsOn).toEqual(
      expect.arrayContaining([sym('src/errors.ts', 'StoreError'), sym('src/input.ts', 'Input')]),
    );
    expect(topLevel.implDependsOn).not.toContain(sym('src/errors.ts', 'StoreError'));
    // Callback locals bind to nothing at the top level; they are not declarations gone unresolved.
    expect(suite.unresolvedReferences).toBe(0);
  });

  test('a file whose top-level statements reference nothing has no top-level symbol', () => {
    const plain = analyzeTypeScript({
      ...context,
      path: 'src/plain.ts',
      source: ["import { load } from './config.ts';", '', 'export const value = load();', 'console.log(1);'].join('\n'),
    });
    expect(plain.declares.map((declared) => declared.name)).toEqual(['value']);
  });

  test('a local re-export keeps a value import, a type re-export does not', () => {
    const barrel = analyzeTypeScript({
      ...context,
      path: 'src/barrel.ts',
      source: [
        "import { load } from './config.ts';",
        "import { StoreError } from './errors.ts';",
        'export { load };',
        'export type { StoreError };',
      ].join('\n'),
    });
    expect(barrel.imports).toEqual([file('src/config.ts')]);
    expect(barrel.importsType).toEqual([file('src/errors.ts')]);
  });

  test('a parse failure still yields a file node', () => {
    const broken = analyzeTypeScript({ ...context, path: 'src/e.ts', source: 'const = ;\n' });
    expect(broken.parseError?.length).toBeGreaterThan(0);
    expect(broken.path).toEqual('src/e.ts');
  });
});

describe('call sites', () => {
  const callSites = (path: string, lines: readonly string[]): Ontology.CallSiteNode[] =>
    (analyzeTypeScript({ ...context, path, source: lines.join('\n') })['@included'] ?? []).flatMap((node) =>
      node['@type'] === 'CallSite' ? [node] : [],
    );
  const site = (sites: readonly Ontology.CallSiteNode[], id: string) => {
    const found = sites.find((candidate) => candidate['@id'] === id);
    if (!found) {
      throw new Error(`no call site ${id} among ${sites.map((candidate) => candidate['@id']).join(', ')}`);
    }
    return found;
  };
  const OPERATION = [
    "import * as Operation from '@dxos/compute/Operation';",
    "import { DXN } from '@dxos/echo';",
    "import { Input } from './input.ts';",
    'export const Create = Operation.make({',
    "  meta: { key: DXN.make('org.x.create'), name: 'Create', deep: { a: { b: { c: 1 } } }, short: { a: 2 } },",
    "  flag: true, n: 3, offset: -1, tags: ['a', 'b'], input: Input,",
    '});',
  ];

  test('call sites carry callee, enclosing symbol, line and flattened literals', () => {
    const sites = callSites('src/op.ts', OPERATION);
    const make = site(sites, `${sym('src/op.ts', 'Create')}/call/Operation.make/0`);
    expect(make).toEqual({
      '@id': `${sym('src/op.ts', 'Create')}/call/Operation.make/0`,
      '@type': 'CallSite',
      'callee': [member2('@dxos/compute/Operation', 'make'), sym('packages/compute/src/Operation.ts', 'make')],
      'enclosedBy': sym('src/op.ts', 'Create'),
      'line': 4,
      // A single-string call whose callee resolves reads as its string; nothing past three keys.
      'literal': [
        'meta.key=org.x.create',
        'meta.name=Create',
        'meta.short.a=2',
        'flag=true',
        'n=3',
        'offset=-1',
        'tags=a',
        'tags=b',
      ],
    });
  });

  test('nested call sites point at the call they are an argument of', () => {
    const dxn = site(callSites('src/op.ts', OPERATION), `${sym('src/op.ts', 'Create')}/call/DXN.make/0`);
    expect(dxn.argOf).toEqual(`${sym('src/op.ts', 'Create')}/call/Operation.make/0`);
    expect(dxn.argKey).toEqual('meta.key');
    expect(dxn.literal).toEqual(['0=org.x.create']);

    const sites = callSites('src/surface.ts', [
      "import * as Effect from 'effect/Effect';",
      "import * as Capability from '@dxos/compute/Operation';",
      "import { Caps } from './input.ts';",
      'export default Capability.makeModule(() =>',
      "  Effect.succeed(Capability.contribute(Caps.ReactSurface, [Surface.create({ id: 'a' })])),",
      ');',
      "import { Surface } from './normalize.ts';",
    ]);
    const enclosing = sym('src/surface.ts', 'default');
    const create = site(sites, `${enclosing}/call/Surface.create/0`);
    expect(create.argOf).toEqual(`${enclosing}/call/Capability.contribute/0`);
    expect(create.argKey).toEqual('1');
    expect(create.calleePath).toEqual('create');
    const contribute = site(sites, `${enclosing}/call/Capability.contribute/0`);
    expect(contribute.argOf).toEqual(`${enclosing}/call/Effect.succeed/0`);
    expect(contribute.argKey).toEqual('0');
    // `argOf` never crosses a function boundary, and `makeModule` carries nothing of its own.
    expect(site(sites, `${enclosing}/call/Effect.succeed/0`).argOf).toBeUndefined();
    expect(sites.map((candidate) => candidate['@id'])).not.toContain(`${enclosing}/call/Capability.makeModule/0`);
  });

  test('IRIs are keyed by enclosing symbol, callee and ordinal, not line', () => {
    const before = callSites('src/s.ts', [
      "import { Surface } from './normalize.ts';",
      "export const surfaces = [Surface.create({ id: 'a' }), Surface.create({ id: 'b' })];",
    ]);
    const after = callSites('src/s.ts', [
      "import { Surface } from './normalize.ts';",
      '',
      "export const other = Surface.create({ id: 'z' });",
      '',
      "export const surfaces = [Surface.create({ id: 'a' }), Surface.create({ id: 'b' })];",
    ]);
    const at = (sites: readonly Ontology.CallSiteNode[]) =>
      sites.map((candidate) => `${candidate['@id'].split('#')[1]} ${candidate.line} ${candidate.literal}`);
    expect(at(before)).toEqual(['surfaces/call/Surface.create/0 2 id=a', 'surfaces/call/Surface.create/1 2 id=b']);
    expect(at(after)).toEqual([
      'other/call/Surface.create/0 3 id=z',
      'surfaces/call/Surface.create/0 5 id=a',
      'surfaces/call/Surface.create/1 5 id=b',
    ]);
    // A same-callee call inserted first shifts only that callee's ordinals.
    const inserted = callSites('src/s.ts', [
      "import { Surface } from './normalize.ts';",
      "export const surfaces = [Surface.create({ id: 'new' }), Surface.create({ id: 'a' })];",
    ]);
    expect(at(inserted)).toEqual(['surfaces/call/Surface.create/0 2 id=new', 'surfaces/call/Surface.create/1 2 id=a']);
  });

  test('file-level calls are enclosed by the file', () => {
    const sites = callSites('src/a.test.ts', [
      "import { describe, test } from 'vitest';",
      "describe('Store', () => { test('x', () => {}); });",
    ]);
    expect(sites).toEqual([
      {
        '@id': `${file('src/a.test.ts')}#/call/describe/0`,
        '@type': 'CallSite',
        'callee': [member2('vitest', 'describe')],
        'enclosedBy': file('src/a.test.ts'),
        'line': 2,
        'literal': ['0=Store'],
      },
      {
        '@id': `${file('src/a.test.ts')}#/call/test/0`,
        '@type': 'CallSite',
        'callee': [member2('vitest', 'test')],
        'enclosedBy': file('src/a.test.ts'),
        'line': 2,
        'literal': ['0=x'],
      },
    ]);
  });

  test('only resolvable callees, and only sites that carry something', () => {
    const sites = callSites('src/n.ts', [
      "import * as Effect from 'effect/Effect';",
      "import { Normalize } from './normalize.ts';",
      "export const a = JSON.stringify('x');",
      "export const b = () => { const foo = { bar: (x: string) => x }; return foo.bar('x'); };",
      'export const c = Effect.gen(function* () { yield* Effect.void; });',
      "export const d = Normalize.pipe(Normalize.stage('kept'));",
    ]);
    expect(sites.map((candidate) => candidate['@id'].split('#')[1])).toEqual(['d/call/Normalize.stage/0']);
  });

  test('curried chains are one site, arguments numbered across the chain', () => {
    const sites = callSites('src/c.ts', [
      "import * as Context from 'effect/Context';",
      "import * as Schema from 'effect/Schema';",
      "import { DXN, Type } from '@dxos/echo';",
      "export const T = Type.makeObject(DXN.make('a', '0.1.0'))(Schema.Struct({ name: Schema.String }));",
      "export class S extends Context.Service<S, {}>()('id') {}",
    ]);
    const make = `${sym('src/c.ts', 'T')}/call/Type.makeObject/0`;
    expect(site(sites, make).literal).toBeUndefined();
    expect(site(sites, `${sym('src/c.ts', 'T')}/call/DXN.make/0`)).toMatchObject({
      argOf: make,
      argKey: '0',
      literal: ['0=a', '1=0.1.0'],
    });
    expect(site(sites, `${sym('src/c.ts', 'T')}/call/Schema.Struct/0`)).toMatchObject({ argOf: make, argKey: '1' });
    expect(site(sites, `${sym('src/c.ts', 'S')}/call/Context.Service/0`).literal).toEqual(['0=id']);
  });

  test('literals are capped in length, count and array size', () => {
    const many = Array.from({ length: 40 }, (_, index) => `k${index}: ${index}`).join(', ');
    const elements = Array.from({ length: 20 }, (_, index) => `'e${index}'`).join(', ');
    const sites = callSites('src/caps.ts', [
      "import { Normalize } from './normalize.ts';",
      `export const long = Normalize.make('${'x'.repeat(300)}', 'line\\nbreak', 'ok');`,
      `export const wide = Normalize.make({ ${many} });`,
      `export const list = Normalize.make([${elements}]);`,
    ]);
    expect(site(sites, `${sym('src/caps.ts', 'long')}/call/Normalize.make/0`).literal).toEqual(['2=ok']);
    expect(site(sites, `${sym('src/caps.ts', 'wide')}/call/Normalize.make/0`).literal).toHaveLength(32);
    expect(site(sites, `${sym('src/caps.ts', 'list')}/call/Normalize.make/0`).literal).toHaveLength(16);
  });

  test('a file stops at 2000 call sites', () => {
    const calls = Array.from({ length: 2010 }, (_, index) => `Normalize.make(${index});`);
    const sites = callSites('src/generated.ts', ["import { Normalize } from './normalize.ts';", ...calls]);
    expect(sites).toHaveLength(2000);
    expect(sites.at(-1)?.literal).toEqual(['0=1999']);
  });

  test('a same-file string const is read as its value', () => {
    const sites = callSites('src/k.ts', [
      "import { Surface } from './normalize.ts';",
      "const JOIN = 'join' as const;",
      'export const join = Surface.create({ id: JOIN });',
    ]);
    expect(site(sites, `${sym('src/k.ts', 'join')}/call/Surface.create/0`).literal).toEqual(['id=join']);
  });
});

describe('members and declaration extents', () => {
  const MEMBERS_SOURCE = [
    'export class Box {', // 1
    '  static empty = new Box();', // 2
    '  #secret = 1;', // 3
    '  private hidden = 2;', // 4
    '  readonly size: number;', // 5
    '  constructor(size: number) {', // 6
    '    this.size = size;', // 7
    '  }', // 8
    '  get area(): number {', // 9
    '    return this.size ** 2;', // 10
    '  }', // 11
    '  grow(by: number): Box;', // 12
    '  grow(by: string): Box;', // 13
    '  grow(by: number | string): Box {', // 14
    '    return new Box(this.size + Number(by));', // 15
    '  }', // 16
    '}', // 17
    '', // 18
    'export interface Shape { readonly sides: number; describe(prefix?: string): string }', // 19
    '', // 20
    'export type Options = {', // 21
    '  label?: string;', // 22
    '  onPick: (id: string) => void;', // 23
    '};', // 24
    '', // 25
    'export type Alias = Box | Shape;', // 26
    '',
  ].join('\n');
  const analyzed = analyzeTypeScript({
    ...context,
    path: 'src/members.ts',
    source: MEMBERS_SOURCE,
    resolve: () => undefined,
  });
  const declared = (name: string) => analyzed.declares.find((candidate) => candidate.name === name);
  const membersOf = (name: string): Ontology.MemberFact[] => JSON.parse(declared(name)?.members ?? '[]');

  test('a class lists its public members, an overloaded method once across all its lines, bodies elided', () => {
    expect(membersOf('Box')).toEqual([
      { name: 'empty', kind: 'property', line: 2, endLine: 2, signature: 'static empty = new Box()', static: true },
      { name: 'size', kind: 'property', line: 5, endLine: 5, signature: 'readonly size: number' },
      { name: 'constructor', kind: 'constructor', line: 6, endLine: 8, signature: 'constructor(size: number) { … }' },
      { name: 'area', kind: 'getter', line: 9, endLine: 11, signature: 'get area(): number { … }' },
      { name: 'grow', kind: 'method', line: 12, endLine: 16, signature: 'grow(by: number): Box' },
    ]);
  });

  test('an interface and an object type list their properties and methods; another alias lists none', () => {
    expect(membersOf('Shape').map((member) => [member.name, member.kind])).toEqual([
      ['sides', 'property'],
      ['describe', 'method'],
    ]);
    expect(membersOf('Options').map((member) => member.signature)).toEqual([
      'label?: string',
      'onPick: (id: string) => void',
    ]);
    expect(declared('Alias')?.members).toBeUndefined();
  });

  test('a snippet keeps the JSDoc inside a declaration and drops other comments', () => {
    const documented = analyzeTypeScript({
      ...context,
      path: 'src/documented.ts',
      source: [
        'export type Options = {',
        '  /** Retain the original id. */',
        '  retainId?: boolean;',
        '  // An implementation note.',
        '  deep?: boolean;',
        '};',
        '',
      ].join('\n'),
      resolve: () => undefined,
    });
    const snippet = documented.declares.find((candidate) => candidate.name === 'Options')?.snippet ?? '';
    expect(snippet).toContain('/** Retain the original id. */');
    expect(snippet).not.toContain('implementation note');
  });

  test('a default export is marked as one, whatever it is named and however it is written', () => {
    const exportsOf = (source: string) =>
      analyzeTypeScript({ ...context, path: 'src/defaults.ts', source, resolve: () => undefined }).declares.map(
        (declared) => [declared.name, declared.defaultExport ?? false],
      );
    expect(exportsOf('export  default class Extra {}\nexport const other = 1;\n')).toEqual([
      ['Extra', true],
      ['other', false],
    ]);
    expect(exportsOf('export default () => 1;\n')).toEqual([['default', true]]);
  });

  test('a re-export aliased to default is marked as the default export', () => {
    const { declares } = analyzeTypeScript({
      ...context,
      path: 'src/barrel.ts',
      source: "export { thing as default, other } from './named.ts';\n",
      resolve: () => '/repo/src/named.ts',
    });
    expect(declares.map((declared) => [declared.name, declared.defaultExport ?? false])).toEqual([
      ['default', true],
      ['other', false],
    ]);
  });

  test('a declaration records the line its statement ends on', () => {
    expect(
      Object.fromEntries(
        ['Box', 'Shape', 'Options', 'Alias'].map((name) => [name, [declared(name)?.line, declared(name)?.endLine]]),
      ),
    ).toEqual({ Box: [1, 17], Shape: [19, 19], Options: [21, 24], Alias: [26, 26] });
  });
});

describe('a name declared twice in one module', () => {
  const SOURCE = [
    "import * as Context from 'effect/Context';", // 1
    "import type { Item } from './item.ts';", // 2
    '', // 3
    '/** What a database reads. */', // 4
    'export interface Database {', // 5
    '  get(id: string): Item;', // 6
    '}', // 7
    '', // 8
    '/** The database service. */', // 9
    "export const Database = Context.Service<Database>('Database');", // 10
    '',
  ].join('\n');
  const analyzed = analyzeTypeScript({
    ...context,
    path: 'src/Database.ts',
    source: SOURCE,
    resolve: (_from, specifier) => RESOLVED[specifier] ?? (specifier === './item.ts' ? '/repo/src/item.ts' : undefined),
  });
  const databases = analyzed.declares.filter((candidate) => candidate.name === 'Database');

  test('is one symbol whose kind is the value, spanning both declarations', () => {
    expect(databases).toHaveLength(1);
    const [database] = databases;
    expect(database).toMatchObject({ kind: 'variable', exported: true, line: 5, endLine: 10 });
    expect(database.constructedBy).toEqual([member2('effect/Context', 'Service')]);
    // The interface's edges come along: `Item` is used only by it.
    expect(database.apiDependsOn).toContain(sym('src/item.ts', 'Item'));
    expect(JSON.parse(database.members ?? '[]').map((member: Ontology.MemberFact) => member.name)).toEqual(['get']);
  });

  test('lists each declaration in source order, with its kind, span and snippet', () => {
    const facts: Ontology.DeclarationFact[] = JSON.parse(databases[0]?.declarations ?? '[]');
    expect(facts.map((fact) => [fact.kind, fact.line, fact.endLine])).toEqual([
      ['interface', 5, 7],
      ['variable', 10, 10],
    ]);
    expect(facts.every((fact) => fact.snippet !== undefined)).toBe(true);
    expect(databases[0]?.snippet).toBe(facts.map((fact) => fact.snippet).join('\n\n'));
  });

  test('a name declared once carries no declarations list', () => {
    expect(symbol('Store').declarations).toBeUndefined();
  });
});
