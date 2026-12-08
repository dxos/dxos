//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, test } from 'vitest';

import * as EffectEx from '@dxos/effect/EffectEx';

import * as Ontology from '../Ontology.ts';
import * as Store from '../Store.ts';
import * as Protocol from './Protocol.ts';
import * as Roles from './Roles.ts';
import * as Tree from './Tree.ts';

const symbol = (name: string) => Ontology.symbolIri('packages/lib/src/defs.ts', name).value;
const file = Ontology.fileIri('packages/lib/src/defs.ts').value;
const deus = (term: string) => `<${Ontology.PREFIX}${term}>`;
const type = (name: string, term: string) =>
  `<${symbol(name)}> <http://www.w3.org/1999/02/22-rdf-syntax-ns#type> ${deus(term)} .`;

/** A node, the facts the rule files would have derived about it, and the role it should then be drawn as. */
type Case = {
  readonly id: string;
  readonly kind?: 'package';
  readonly facts: readonly string[];
  readonly role?: string;
};

const CASES: readonly Case[] = [
  { id: `${Tree.SYMBOL}${symbol('Plain')}`, facts: [] },
  { id: `${Tree.SYMBOL}${symbol('Person')}`, facts: [type('Person', 'Schema')], role: 'schema' },
  {
    // A re-export takes the role of what it resolves to.
    id: `${Tree.SYMBOL}${symbol('PersonAlias')}`,
    facts: [`<${symbol('PersonAlias')}> ${deus('resolvesTo')} <${symbol('Person')}> .`],
    role: 'schema',
  },
  {
    // An ECHO type is a schema too; it reads as the more specific.
    id: `${Tree.SYMBOL}${symbol('Task')}`,
    facts: [type('Task', 'Schema'), type('Task', 'EchoType')],
    role: 'echo-type',
  },
  { id: `${Tree.SYMBOL}${symbol('HasTask')}`, facts: [type('HasTask', 'EchoRelation')], role: 'echo-relation' },
  { id: `${Tree.SYMBOL}${symbol('Create')}`, facts: [type('Create', 'Operation')], role: 'operation' },
  { id: `${Tree.SYMBOL}${symbol('config')}`, facts: [type('config', 'Plugin')], role: 'plugin' },
  {
    // `export default config`: a default export has the role of what it names.
    id: `${Tree.SYMBOL}${symbol('default')}`,
    facts: [
      `<${symbol('default')}> ${deus('defaultExport')} true .`,
      `<${symbol('default')}> ${deus('derivedFrom')} <${symbol('config')}> .`,
    ],
    role: 'plugin',
  },
  {
    // `export * as XPlugin from '#meta'`: a namespace over the module that declares a plugin.
    id: `${Tree.SYMBOL}${symbol('XPlugin')}`,
    facts: [
      `<${symbol('XPlugin')}> ${deus('namespaceOf')} <${file}> .`,
      `<${file}> ${deus('declares')} <${symbol('config')}> .`,
    ],
    role: 'plugin',
  },
  {
    id: `${Tree.PACKAGE}${Ontology.packageIri('@fixture/plugin-x').value}`,
    kind: 'package',
    facts: [`<${Ontology.packageIri('@fixture/plugin-x').value}> ${deus('definesPlugin')} <${symbol('config')}> .`],
    role: 'plugin',
  },
  { id: `${Tree.PACKAGE}${Ontology.packageIri('@fixture/lib').value}`, kind: 'package', facts: [] },
];

/** Roles are read from the classes the rule files derive; here those facts are loaded into a real store. */
describe('Roles', () => {
  let dir: string;

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), 'code-index-roles-'));
    const facts = CASES.flatMap((entry) => entry.facts).join('\n');
    await EffectEx.runPromise(
      Effect.scoped(
        Effect.provide(
          Effect.flatMap(Store.Store, (store) => store.load(facts)),
          Store.layer(dir),
        ),
      ),
    );
  });

  afterAll(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  test('each node gets the most specific role the reasoner derived for it', async ({ expect }) => {
    const nodes = await EffectEx.runPromise(
      Effect.scoped(
        Effect.provide(
          Effect.flatMap(Store.Store, (store) =>
            Roles.annotate(
              store,
              CASES.map(
                ({ id, kind }) =>
                  new Protocol.TreeNode({ id, label: id, kind: kind ?? 'symbol', branch: false, detail: 'variable' }),
              ),
            ),
          ),
          Store.layer(dir),
        ),
      ),
    );
    expect(Object.fromEntries(nodes.map((node) => [node.id, node.role]))).toEqual(
      Object.fromEntries(CASES.map(({ id, role }) => [id, role])),
    );
    // The declaration kind stays: the role is drawn beside it, not instead of it.
    expect(nodes.every((node) => node.detail === 'variable')).toBe(true);
  });
});
