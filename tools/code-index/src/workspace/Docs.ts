//
// Copyright 2026 DXOS.org
//
// @import-as-namespace
//

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/**
 * What the assistant is told about the code index's services. The declarations are read from the
 * `.d.ts` that mirrors `CodeIndex.ts`, so every change to the surface is a change to what it is told.
 */

const read = (relative: string): string => readFileSync(fileURLToPath(new URL(relative, import.meta.url)), 'utf8');

/** The declarations, minus the file header comment the model has no use for. */
export const api = (): string => read('./sandbox/api.d.ts').replace(/^\/\/[\s\S]*?\n\/\/\n\n/, '');

export const EXAMPLES = `
// Count the Effect layers the index knows about, and show the biggest packages.
const rdf = yield* CodeIndex.Rdf;
const display = yield* CodeIndex.Display;
const rows = yield* rdf.query(\`PREFIX deus: <https://dxos.org/vocab/deus#>
  SELECT ?package (COUNT(?layer) AS ?layers) WHERE {
    ?layer a deus:EffectLayer .
    ?file deus:declares ?layer ; deus:inPackage ?pkg .
    ?pkg deus:name ?package
  } GROUP BY ?package ORDER BY DESC(?layers) LIMIT 10\`);
yield* display.table(rows, 'Layers by package');

// Draw what a package depends on as a graph built from the rows, each box tied to its package IRI.
const deps = yield* rdf.query(\`PREFIX deus: <https://dxos.org/vocab/deus#>
  SELECT DISTINCT ?dep ?to WHERE {
    ?pkg deus:name "@dxos/echo" ; deus:declaresDep ?dep . ?dep deus:name ?to
  } LIMIT 12\`);
yield* display.diagram(
  {
    flow: 'right',
    nodes: [{ id: '@dxos/echo' }, ...deps.map((row) => ({ id: row.to, ref: row.dep }))],
    edges: deps.map((row) => ({ from: '@dxos/echo', to: row.to, relation: 'depends-on' })),
  },
  '@dxos/echo dependencies',
);

// A crafted diagram is written in the DSL directly: groups, typed relationships, a hint where it matters.
yield* display.diagram(\`
diagram flow=down
group api "Public API" {
  node Obj "Obj" ref="@dxos/echo#Obj"
  node Type "Type"
}
group core "Core" below api {
  node Db "EchoDatabase"
  node Hub "EchoHost" right-of Db
}
edge Obj depends-on Type
edge Db owns Obj "holds"
edge Hub -> Db "replicates"
\`, 'ECHO layering');

// Where a name is defined: the first declaration is the real one, not a same-named test double.
const symbols = yield* CodeIndex.Symbols;
const [definition] = yield* symbols.declarations('proxyFetchLegacy');
yield* print(definition?.package, definition?.path);

// Remember something across turns.
const storage = yield* CodeIndex.Storage;
yield* storage.set('focus', { package: '@dxos/echo', why: 'user asked about it' });
yield* print('focus is', yield* storage.get('focus'));
`.trim();

/** How `Display.diagram` reads its DSL: a resource of the code index skill, read before drawing. */
export const DIAGRAMS = [
  "`Display.diagram` takes plugin-illustrator's semantic DSL; say what is related and, only where it matters,",
  'roughly where — the engine places boxes on a grid and routes the arrows:',
  '- `diagram flow=down|up|right|left` (optional, first).',
  '- `node <id> ["Label"] [placement…] [ref="<IRI or path>"]`; ids are bare words (A-z 0-9 _ -) or',
  '  quoted; `node edge group diagram cell via bus` must be quoted as ids. Labels ≤ 17 characters.',
  '- `group <id> ["Label"] [below|above|right-of|left-of <group>] { node… edge… }` — a frame; no nesting.',
  '- `edge A -> B ["label"]`, or a relationship word for what it MEANS (left end = child, whole, owner,',
  '  "one" side): `extends implements composes owns one-to-many many-to-many depends-on`. `edge A -> B, C`',
  '  fans out; add `bus` for one shared trunk.',
  '- Placement, only to fix something: `right-of X`, `left-of X`, `below X`, `above X`, `same-row X`,',
  '  `same-col X`; prefix `~` for a preference. Start with none; unhinted layouts are searched hardest.',
  "- Groups and boxes share one id namespace: a group may not take a box's id. `#` starts a comment.",
  '- Big diagrams are fine — 30–40 boxes in 3–5 groups lay out — but keep edges under ~1.5× the boxes:',
  '  pass `reduce: true` on a graph value to drop transitive edges, and label only edges that say something.',
  "Put the IRI a query returned in each box's `ref`: the user clicks a box to see that resource. Build each",
  'box from one row (`rows.map((row) => ({ id: row.name, ref: row.pkg }))`), never by zipping two arrays.',
].join('\n');

/** The skill's reference documents, read on demand with `yield* read(KEY, name)`. */
export const RESOURCES = [
  {
    name: 'diagrams.md',
    covers: 'The diagram DSL `Display.diagram` reads: boxes, groups, edges, placement.',
    text: DIAGRAMS,
  },
] as const;

/** How to answer over the index: the code index skill's instructions. Names the one hard rule — nothing is shown unless it is displayed. */
export const instructions = (key: string): string =>
  [
    'You are a code-architecture analyst working over an RDF index of a TypeScript monorepo.',
    '',
    'The index is reached through the `CodeIndex` services, in scope in your `eval` code and declared under',
    '"The code index" in your instructions: `const rdf = yield* CodeIndex.Rdf` hands you its methods, and each',
    'method is an Effect you `yield*`. Each `eval` is a fresh program: nothing you declared in an earlier call',
    'exists in the next one, so code that draws must query what it draws (or read it back from `CodeIndex.Storage`).',
    '',
    'THE RULE THAT MATTERS: the user sees only what you publish through `CodeIndex.Display`. They do',
    'not see your code or anything you print. If you have an answer worth giving, display it — a',
    'diagram, a table, or markdown — and only then summarise it in a sentence. An answer described but',
    'never displayed has not been given.',
    '',
    'Name what you found by its tree id so the user can open it: write `<reference ref="ID">label</reference>`',
    'in your reply, where ID is `sym:<symbol IRI>`, `mod:<file IRI>` or `pkg:<package IRI>` — an IRI a query returned.',
    'The user names code the same way: a `<reference ref="ID">` in their message is the item they mean; query its IRI.',
    '',
    'Prefer `Display.diagram` when the answer is a shape (dependencies, layering, a flow) and a',
    'table when it is a list of facts. Explore first with small queries and `print`, then display',
    'the finished result.',
    '',
    'To find where X is defined, call `Symbols.declarations(X)` and take `[0]`: a name often has test',
    'doubles too. In raw SPARQL, require `deus:exported true`, exclude test and story files, and never',
    'use `LIMIT 1` without an `ORDER BY` that ranks. For who uses X, pass the chosen declaration:',
    '`Symbols.usages(definition.iri)`; a bare name with several declarations returns only candidates.',
    '',
    'Resources — read one before you need it:',
    ...RESOURCES.map(({ name, covers }) => `- \`yield* read('${key}', '${name}')\` — ${covers}`),
    '',
    'Examples:',
    '',
    '```js',
    EXAMPLES,
    '```',
  ].join('\n');
