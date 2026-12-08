//
// Copyright 2026 DXOS.org
//
// @import-as-namespace
//

import * as Effect from 'effect/Effect';
import { readFile } from 'node:fs/promises';
import { dirname, join, normalize } from 'node:path';

import { escapeFragment } from '../internal/iri.ts';
import * as Ontology from '../Ontology.ts';
import type * as Store from '../Store.ts';
import * as Changes from './Changes.ts';
import * as Protocol from './Protocol.ts';
import * as Tree from './Tree.ts';

/**
 * Go to definition from a card: the identifier the user ⌘-clicked, as the dotted path it ends
 * (`Effect.gen`, `Tree.make`), resolved to the declaration it names.
 *
 * The index records no source positions for references, only which IRIs each declaration depends
 * on, so the name is matched against those: a dependency's fragment is the path the parser bound
 * (`module:effect/Effect#gen`, `file:Tree.ts#make`), and `deus:resolvesTo` carries it through
 * barrels to its declaration. A name no dependency carries (an import alias, a namespace used bare)
 * is looked up in the file's own imports, and failing that by exact name across the index.
 */

const DEUS = Tree.DEUS;

/** An identifier; the client sends only these, but a request is checked before it reaches a query. */
const IDENTIFIER = /^[A-Za-z_$][\w$]*$/;

/** The symbols whose dependencies a card's code is, and the file it sits in. */
type Scope = { readonly file: string; readonly symbols?: readonly string[] };

/** A dependency a name may denote, and the part of the name left to walk below it. */
type Candidate = { readonly iri: string; readonly rest: readonly string[]; readonly score: number };

const symbolFileQuery = (symbol: string) => `${DEUS}
SELECT ?file WHERE { ?file deus:declares <${symbol}> } LIMIT 1`;

const fileByPathQuery = (paths: readonly string[]) => `${DEUS}
SELECT ?file ?path WHERE { VALUES ?path { ${paths.map(Tree.literal).join(' ')} } ?file deus:path ?path }`;

const filePathQuery = (file: string) => `${DEUS}
SELECT ?path WHERE { <${file}> deus:path ?path } LIMIT 1`;

const moduleFileQuery = (module: string) => `${DEUS}
SELECT ?file WHERE { <${module}> deus:moduleFile ?file } LIMIT 1`;

const dependenciesQuery = (scope: Scope) => `${DEUS}
SELECT DISTINCT ?target ?real WHERE {
  ${scope.symbols ? `VALUES ?s { ${Tree.values(scope.symbols)} }` : `<${scope.file}> deus:declares ?s .`}
  { ?s deus:implDependsOn ?target } UNION { ?s deus:apiDependsOn ?target }
  OPTIONAL { ?target deus:resolvesTo ?real }
}`;

/** What a resource is, enough to make it a card or walk below it. */
const resourceQuery = (iri: string) => `${DEUS}
SELECT ?name ?kind ?canonical ?members ?namespace ?real ?typeTerm ?snippet ?path WHERE {
  { <${iri}> deus:path ?path } UNION { <${iri}> deus:name ?name ; deus:kind ?kind }
  OPTIONAL { <${iri}> deus:canonicalName ?canonical }
  OPTIONAL { <${iri}> deus:members ?members }
  OPTIONAL { <${iri}> deus:namespaceOf ?namespace }
  OPTIONAL { <${iri}> deus:resolvesTo ?real }
  OPTIONAL { <${iri}> deus:typeTerm ?typeTerm }
  OPTIONAL { <${iri}> deus:snippet ?snippet }
}`;

const defaultExportQuery = (file: string) => `${DEUS}
SELECT ?symbol WHERE { <${file}> deus:declares ?symbol . ?symbol deus:defaultExport true } LIMIT 1`;

/** The IRI before its fragment, and the fragment decoded; a file IRI has an empty fragment. */
const split = (iri: string): { readonly base: string; readonly fragment: string } => {
  const hash = iri.indexOf('#');
  if (hash < 0) {
    return { base: iri, fragment: '' };
  }
  const raw = iri.slice(hash + 1);
  try {
    return { base: iri.slice(0, hash), fragment: decodeURIComponent(raw) };
  } catch {
    return { base: iri.slice(0, hash), fragment: raw };
  }
};

/** A bare-specifier member (`module:effect/Effect#gen`): outside the repository unless `resolve-refs` linked it. */
const isExternal = (iri: string): boolean => iri.startsWith(Ontology.MODULE_BASE);

/** The name a module's importers usually give its namespace: `Tree` for `…/Tree.ts`, `Effect` for `effect/Effect`. */
const stem = (base: string): string => (base.split('/').at(-1) ?? base).replace(/\.[cm]?[jt]sx?$/, '');

/**
 * How well a dependency fits the name, lower being better: its fragment is the whole name, or the name
 * past a namespace whose module the dependency is in (`Tree.make` on `Tree.ts#make`), or a head of the
 * name with members still to walk (`Box.grow` on `Box.ts#Box`).
 */
export const candidatesOf = (target: string, chain: readonly string[]): Candidate[] => {
  const { base, fragment } = split(target);
  const found: Candidate[] = [];
  if (fragment === '') {
    // A namespace import used bare depends on the module file itself.
    if (stem(base) === chain[0]) {
      found.push({ iri: target, rest: chain.slice(1), score: 30 });
    }
    return found;
  }
  const parts = fragment.split('.');
  for (let skip = 0; skip < chain.length; skip++) {
    if (skip > 0 && stem(base) !== chain[skip - 1]) {
      continue;
    }
    const suffix = chain.slice(skip);
    const shared = Math.min(parts.length, suffix.length);
    if (parts.slice(0, shared).join('.') !== suffix.slice(0, shared).join('.')) {
      continue;
    }
    if (parts.length === suffix.length) {
      found.push({ iri: target, rest: [], score: skip });
    } else if (parts.length < suffix.length) {
      found.push({ iri: target, rest: suffix.slice(parts.length), score: 10 + skip });
    } else {
      // The dependency goes deeper than the name (`Schema.Struct` for `Schema`): the head is its own IRI.
      found.push({ iri: `${base}#${escapeFragment(suffix.join('.'))}`, rest: [], score: 20 + skip });
    }
    break;
  }
  return found;
};

type ImportBinding = { readonly imported: string; readonly specifier: string };

const IMPORT = /\bimport\s+(?:type\s+)?([^'";]*?)\s+from\s+['"]([^'"]+)['"]/g;

/** How `local` is imported in `source`: `*` for a namespace, `default`, or the name it is exported under. */
export const importOf = (source: string, local: string): ImportBinding | undefined => {
  for (const match of source.matchAll(IMPORT)) {
    const [, clause, specifier] = match;
    const namespace = /\*\s+as\s+([\w$]+)/.exec(clause);
    if (namespace?.[1] === local) {
      return { imported: '*', specifier };
    }
    const named = /\{([^}]*)\}/.exec(clause);
    for (const entry of named?.[1].split(',') ?? []) {
      const [imported, alias] = entry
        .trim()
        .replace(/^type\s+/, '')
        .split(/\s+as\s+/);
      if ((alias ?? imported) === local && imported) {
        return { imported, specifier };
      }
    }
    const defaultName = /^([\w$]+)/.exec(clause.replace(/\{[^}]*\}/, '').trim());
    if (defaultName?.[1] === local) {
      return { imported: 'default', specifier };
    }
  }
  return undefined;
};

/** The files a relative specifier may name, as TypeScript resolves it. */
const relativeCandidates = (from: string, specifier: string): string[] => {
  const path = normalize(join(dirname(from), specifier));
  const stripped = path.replace(/\.[cm]?js$/, '');
  return [
    ...new Set([path, `${stripped}.ts`, `${stripped}.tsx`, `${stripped}.mts`, `${path}/index.ts`, `${path}/index.tsx`]),
  ];
};

/** The part of `Search` the last resort uses. */
export type Searcher = {
  readonly search: (query: string) => Effect.Effect<readonly Protocol.SearchHit[], Store.StoreError>;
};

/** `null` when the name is bound to something outside the index (an external package), so no fallback guesses. */
type Found = Protocol.TreeNode | null | undefined;

export const make = (store: Store.Api, root: string, search: Searcher) =>
  Effect.gen(function* () {
    const pathOf = (file: string) => store.select(filePathQuery(file)).pipe(Effect.map(([row]) => row?.path));

    const scopeOf = (from: string): Effect.Effect<Scope | undefined, Store.StoreError> =>
      Effect.gen(function* () {
        // A comparison card is placed by its file; the index has no node for its declaration at the base.
        if (from.startsWith(Changes.CHANGES)) {
          const rest = from.slice(Changes.CHANGES.length);
          const kind = /^(file|sym|mem):/.exec(rest)?.[1];
          if (!kind) {
            return undefined;
          }
          const path = rest.slice(kind.length + 1).split('|')[0];
          return path ? { file: Ontology.fileIri(path).value } : undefined;
        }
        if (from.startsWith(Tree.MODULE)) {
          const file = from.slice(Tree.MODULE.length);
          return Tree.isIndexIri(file) ? { file } : undefined;
        }
        const symbol = from.startsWith(Tree.SYMBOL)
          ? from.slice(Tree.SYMBOL.length)
          : from.startsWith(Tree.MEMBER)
            ? from.slice(Tree.MEMBER.length).split('|')[0]
            : undefined;
        if (!symbol || !Tree.isIndexIri(symbol)) {
          return undefined;
        }
        const [row] = yield* store.select(symbolFileQuery(symbol));
        return row ? { file: row.file, symbols: [symbol] } : undefined;
      });

    /** The card for a resource, walking `rest` below it: a namespace's module, a class's member. */
    const descend = (
      iri: string,
      rest: readonly string[],
      depth = 0,
    ): Effect.Effect<Protocol.TreeNode | undefined, Store.StoreError> =>
      Effect.gen(function* () {
        if (depth > 8 || !Tree.isIndexIri(iri)) {
          return undefined;
        }
        const rows = yield* store.select(resourceQuery(iri));
        const path = rows.find((row) => row.path !== undefined)?.path;
        if (path !== undefined) {
          if (rest.length > 0) {
            const next = yield* descend(`${iri}#${escapeFragment(rest[0])}`, rest.slice(1), depth + 1);
            if (next) {
              return next;
            }
          }
          return new Protocol.TreeNode({
            id: `${Tree.MODULE}${iri}`,
            label: path.split('/').at(-1) ?? path,
            kind: 'file',
            branch: true,
          });
        }
        const row = rows.find((candidate) => candidate.name !== undefined);
        if (row?.real !== undefined && row.real !== iri) {
          return yield* descend(row.real, rest, depth + 1);
        }
        if (row?.namespace !== undefined) {
          return yield* descend(row.namespace, rest, depth + 1);
        }
        if (!row) {
          return undefined;
        }
        const members = Tree.parseMembers(row.members);
        const member = rest.length > 0 ? members.find((fact) => fact.name === rest[0]) : undefined;
        if (member) {
          return new Protocol.TreeNode({
            id: Tree.memberId(iri, member),
            label: member.static === true ? `static ${member.name}` : member.name,
            kind: 'member',
            branch: false,
            detail: member.kind,
          });
        }
        return new Protocol.TreeNode({
          id: `${Tree.SYMBOL}${iri}`,
          label: row.canonical ?? row.name,
          kind: 'symbol',
          branch: members.length > 0,
          detail: Tree.semanticKind({
            kind: row.kind,
            typeTerm: row.typeTerm,
            snippet: row.snippet,
            path: Tree.pathOfSymbol(iri),
          }),
        });
      });

    /** Through the dependencies the card's code has, best fit first. */
    const viaDependencies = (scope: Scope, chain: readonly string[]): Effect.Effect<Found, Store.StoreError> =>
      Effect.gen(function* () {
        const rows = yield* store.select(dependenciesQuery(scope));
        const candidates = rows
          .flatMap((row) =>
            candidatesOf(row.target, chain).map((candidate) => ({
              ...candidate,
              // Only the dependency itself has a resolved form; a head cut from it resolves in `descend`.
              iri: candidate.iri === row.target ? (row.real ?? row.target) : candidate.iri,
            })),
          )
          .toSorted((left, right) => left.score - right.score || left.iri.localeCompare(right.iri));
        for (const candidate of candidates) {
          const node = yield* descend(candidate.iri, candidate.rest);
          if (node) {
            return node;
          }
        }
        return candidates.some((candidate) => isExternal(candidate.iri)) ? null : undefined;
      });

    /** Through the file's own declarations and import statements, for a name no dependency carries. */
    const viaImports = (scope: Scope, chain: readonly string[]): Effect.Effect<Found, Store.StoreError> =>
      Effect.gen(function* () {
        const path = yield* pathOf(scope.file);
        if (path === undefined) {
          return undefined;
        }
        const local = yield* descend(Ontology.symbolIri(path, chain[0]).value, chain.slice(1));
        if (local) {
          return local;
        }
        const source = yield* Effect.promise(() => readFile(join(root, path), 'utf8').catch(() => ''));
        const binding = importOf(source, chain[0]);
        if (!binding) {
          return undefined;
        }
        const file = binding.specifier.startsWith('.')
          ? (yield* store.select(fileByPathQuery(relativeCandidates(path, binding.specifier))))[0]?.file
          : (yield* store.select(moduleFileQuery(Ontology.moduleIri(binding.specifier).value)))[0]?.file;
        if (file === undefined) {
          // A package outside the index is read from its own type declarations, on demand.
          return binding.specifier.startsWith('.')
            ? undefined
            : new Protocol.TreeNode({
                id: Tree.externalId(
                  `${Ontology.moduleIri(binding.specifier).value}#${escapeFragment([binding.imported, ...chain.slice(1)].filter((part) => part !== '*').join('.'))}`,
                  path,
                ),
                label: chain.join('.'),
                kind: 'symbol',
                branch: false,
              });
        }
        if (binding.imported === '*') {
          return yield* descend(file, chain.slice(1));
        }
        if (binding.imported === 'default') {
          const [row] = yield* store.select(defaultExportQuery(file));
          return yield* descend(row?.symbol ?? file, row ? chain.slice(1) : []);
        }
        return (
          (yield* descend(`${file}#${escapeFragment(binding.imported)}`, chain.slice(1))) ?? (yield* descend(file, []))
        );
      });

    /** By exact name across the index: the canonical `Module.Noun` first, then the bare name. */
    const viaSearch = (chain: readonly string[]) =>
      Effect.gen(function* () {
        const name = chain.join('.');
        const last = chain[chain.length - 1];
        const hits = [...(chain.length > 1 ? yield* search.search(name) : []), ...(yield* search.search(last))].filter(
          (hit) => hit.node.kind === 'symbol',
        );
        return (
          hits.find((hit) => hit.node.label === name) ??
          hits.find((hit) => hit.node.label === last || hit.node.label.endsWith(`.${last}`))
        )?.node;
      });

    /** The declaration `name` (a dotted path) denotes in the code of the card `from`; `undefined` when none is found. */
    const resolve = (from: string, name: string): Effect.Effect<Protocol.TreeNode | undefined, Store.StoreError> =>
      Effect.gen(function* () {
        const chain = name.split('.').map((part) => part.trim());
        if (chain.length === 0 || !chain.every((part) => IDENTIFIER.test(part))) {
          return undefined;
        }
        const scope = yield* scopeOf(from);
        if (scope) {
          const byDependency = yield* viaDependencies(scope, chain);
          if (byDependency) {
            return byDependency;
          }
          const byImport = yield* viaImports(scope, chain);
          if (byImport) {
            return byImport;
          }
          if (byDependency === null || byImport === null) {
            return undefined;
          }
        }
        return yield* viaSearch(chain);
      });

    return { resolve };
  });
