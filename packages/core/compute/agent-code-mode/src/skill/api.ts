//
// Copyright 2026 DXOS.org
//

import { Database, Feed, Filter, Obj, Order, Query, Ref, Relation, Type } from '@dxos/echo';
import { trim } from '@dxos/util';

/**
 * The ECHO modules the Effect dialect puts in scope under these names. The reference below is rendered from them,
 * so it cannot name a helper that is not there.
 */
export const MODULES = { Database, Filter, Query, Order, Obj, Relation, Ref, Type, Feed } as const;

/** What a module exports at runtime: its functions as `Module.name()`, anything else (a symbol, a constant) bare. */
export const membersOf = (name: string, module: object): string[] =>
  Object.entries(module)
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, value]) => `${name}.${key}${typeof value === 'function' ? '()' : ''}`);

/** The methods a query carries, which the `Query` module's own exports do not show. */
export const queryMethods = (): string[] =>
  Object.getOwnPropertyNames(Object.getPrototypeOf(Query.select(Filter.everything())))
    .filter((key) => key !== 'constructor' && !key.startsWith('_') && !key.startsWith('~'))
    .sort()
    .map((key) => `.${key}()`);

const list = (members: readonly string[]): string => members.map((member) => `\`${member}\``).join(', ');

/** The `api.md` resource: every helper of every ECHO module in scope, by name. */
export const render = (): string => trim`
  # API surface

  Every helper the ECHO modules in scope have, by name, read off the modules themselves. A name that is
  not listed does not exist: calling it fails as \`is not a function\`. Check a helper here before you
  use one the other resources do not show; the list says a helper exists, not what it takes, so print
  the result of a first call before you rely on it. Many are for application code (\`atom\`, \`layer\`,
  \`subscribe\`) and have no use in a program that runs once.

  Often guessed, and not there:

  - \`Obj.getSchema(obj)\` — an object's type is \`Obj.getType(obj)\`, its typename \`Obj.getTypename(obj)\`,
    and the schema of a type \`Type.getSchema(type)\`.
  - \`Filter.typename(name)\` — resolve the type and use \`Filter.type(T)\`; see \`queries.md\`.
  - \`obj.tags\` — tags are in the object's meta, \`Obj.getMeta(obj).tags\`; see Tags in \`database.md\`.
  - \`Database.get(id)\`, \`Database.find(...)\` — \`yield* Database.query(Filter.id(id)).run\`, or
    \`yield* Database.resolve(uri)\` for an \`echo://\` URI.

  ${Object.entries(MODULES)
    .map(([name, module]) =>
      [
        `## ${name}`,
        '',
        list(membersOf(name, module)),
        ...(name === 'Query'
          ? ['', `A query (what \`Query.select(filter)\` returns) chains: ${list(queryMethods())}`]
          : []),
      ].join('\n'),
    )
    .join('\n\n')}
`;
