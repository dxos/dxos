//
// Copyright 2026 DXOS.org
//
// @import-as-namespace
//

import * as Effect from 'effect/Effect';

import * as Ontology from '../Ontology.ts';
import type * as Store from '../Store.ts';
import * as Protocol from './Protocol.ts';
import * as Tree from './Tree.ts';

/**
 * What a declaration is in this codebase, beyond its TypeScript kind: the classes the rule files
 * derive (`rules/10-effect.n3`, `20-echo.n3`, `30-compute.n3`, `40-composer.n3`). The tree, the
 * palette and the relation lists draw a node by its role where it has one. Most specific first: an
 * ECHO type is also a schema.
 */
export const ROLES = [
  { role: 'plugin', class: 'Plugin' },
  { role: 'operation', class: 'Operation' },
  { role: 'echo-relation', class: 'EchoRelation' },
  { role: 'echo-type', class: 'EchoType' },
  { role: 'schema', class: 'Schema' },
] as const;

export type Role = (typeof ROLES)[number]['role'];

const roleOfClass = new Map<string, Role>(ROLES.map(({ role, class: name }) => [`${Ontology.PREFIX}${name}`, role]));
const rank = new Map<Role, number>(ROLES.map(({ role }, index) => [role, index]));

/** The most specific of the roles a node was found to have. */
export const pickRole = (roles: Iterable<Role>): Role | undefined => {
  let best: Role | undefined;
  for (const role of roles) {
    if (best === undefined || (rank.get(role) ?? 0) < (rank.get(best) ?? 0)) {
      best = role;
    }
  }
  return best;
};

// A re-export, an alias or a default export (`export default config`) carries no class of its own:
// it has the role of what it names. A namespace over a plugin's module (`export * as XPlugin from '#meta'`) is the plugin.
const symbolRolesQuery = (symbols: readonly string[]) => `${Tree.DEUS}
PREFIX rdf: <http://www.w3.org/1999/02/22-rdf-syntax-ns#>
SELECT DISTINCT ?symbol ?class WHERE {
  VALUES ?symbol { ${Tree.values(symbols)} }
  VALUES ?class { ${Tree.values([...roleOfClass.keys()])} }
  {
    ?symbol rdf:type ?class
  } UNION {
    ?symbol deus:resolvesTo ?real . ?real rdf:type ?class
  } UNION {
    ?symbol deus:aliasOf ?real . ?real rdf:type ?class
  } UNION {
    ?symbol deus:defaultExport true ; deus:derivedFrom ?real . ?real rdf:type ?class
  } UNION {
    ?symbol deus:namespaceOf ?module . ?module deus:declares ?plugin . ?plugin rdf:type ?class .
    FILTER(?class = deus:Plugin)
  }
}`;

// A package is a plugin's when it declares one (`rules/40-composer.n3`'s `deus:definesPlugin`).
const pluginPackagesQuery = (packages: readonly string[]) => `${Tree.DEUS}
SELECT DISTINCT ?package WHERE {
  VALUES ?package { ${Tree.values(packages)} }
  ?package deus:definesPlugin ?plugin .
}`;

const withRole = (node: Protocol.TreeNode, role: Role | undefined): Protocol.TreeNode =>
  role === undefined || node.role === role ? node : new Protocol.TreeNode({ ...node, role });

/** Gives each symbol and package node the role the reasoner derived for it; other nodes pass through. */
export const annotate = (
  store: Store.Api,
  nodes: readonly Protocol.TreeNode[],
): Effect.Effect<Protocol.TreeNode[], Store.StoreError> =>
  Effect.gen(function* () {
    const symbols = [
      ...new Set(nodes.flatMap((node) => (node.id.startsWith(Tree.SYMBOL) ? [node.id.slice(Tree.SYMBOL.length)] : []))),
    ];
    const packages = [
      ...new Set(
        nodes.flatMap((node) => (node.id.startsWith(Tree.PACKAGE) ? [node.id.slice(Tree.PACKAGE.length)] : [])),
      ),
    ];
    const [symbolRows, packageRows] = yield* Effect.all(
      [
        symbols.length > 0 ? store.select(symbolRolesQuery(symbols)) : Effect.succeed([]),
        packages.length > 0 ? store.select(pluginPackagesQuery(packages)) : Effect.succeed([]),
      ],
      { concurrency: 'unbounded' },
    );
    const found = new Map<string, Role[]>();
    for (const row of symbolRows) {
      const role = roleOfClass.get(row.class ?? '');
      if (row.symbol !== undefined && role !== undefined) {
        found.set(`${Tree.SYMBOL}${row.symbol}`, [...(found.get(`${Tree.SYMBOL}${row.symbol}`) ?? []), role]);
      }
    }
    for (const row of packageRows) {
      if (row.package !== undefined) {
        found.set(`${Tree.PACKAGE}${row.package}`, ['plugin']);
      }
    }
    return nodes.map((node) => withRole(node, pickRole(found.get(node.id) ?? [])));
  });
