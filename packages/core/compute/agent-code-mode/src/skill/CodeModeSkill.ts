//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Skill from '@dxos/compute/Skill';
import * as Template from '@dxos/compute/Template';
import { trim } from '@dxos/util';

import * as Api from './api.ts';
import database from './database.md?raw';
import errors from './errors.md?raw';
import operations from './operations.md?raw';
import printing from './printing.md?raw';
import queries from './queries.md?raw';

/** The skill's registry key; `read` and `search` name it so. */
export const key = 'org.dxos.skill.codeMode';

/** The reference documents the instructions link to, read on demand with `read(key, name)`. */
export const RESOURCES = [
  {
    name: 'database.md',
    covers:
      'Resolving types; creating, updating, deleting (and what a delete cascades to); refs, relations, parents; tags; feeds; collections.',
    text: database,
  },
  {
    name: 'queries.md',
    covers: 'Filters, comparisons, ordering, limits, following refs, relations, children.',
    text: queries,
  },
  {
    name: 'operations.md',
    covers: 'Resolving an operation by DXN and invoking it; finding a service with `ServiceBroker` and calling it.',
    text: operations,
  },
  {
    name: 'printing.md',
    covers: 'How objects print: fields, refs, relations, children, referrers, and the code that fetches them.',
    text: printing,
  },
  {
    name: 'errors.md',
    covers: 'Failures, `Effect.result`, `Effect.exit`, and the mistakes that cost a call.',
    text: errors,
  },
  {
    name: 'api.md',
    covers:
      'Every helper on `Database`, `Filter`, `Query`, `Order`, `Obj`, `Relation`, `Ref`, `Type` and `Feed`, by name.',
    text: Api.render(),
  },
] as const;

/** The code that reads one of this skill's resources. */
const readResource = (name: string): string => `yield* read('${key}', '${name}')`;

/**
 * The Effect dialect's API reference: what is in scope and how types, operations and documentation are reached. The
 * skill's instructions, and MCP's `runScript` description, so a client is told about the same API the agent is.
 */
export const API = trim`
  ### In scope

  - \`Database\`, \`Filter\`, \`Query\`, \`Order\`, \`Obj\`, \`Relation\`, \`Ref\`, \`Type\`, \`DXN\`,
    \`Operation\`, \`Feed\`, \`Effect\` — the DXOS modules.
  - \`ServiceBroker\` — services no operation wraps: \`yield* ServiceBroker.list\` lists them, and
    \`yield* ServiceBroker.query(key, Filter.props(...))\` finds the providers of a key to call by method name.
  - \`yield* print(...values)\` — strings verbatim, an object as a card (its fields, refs, and the code
    that fetches its relations, children and referrers), anything else as JSON. Print the object
    itself, not \`JSON.stringify\` of it. A file or image printed (what \`file.read\` returns) is shown to
    you after the output as the file itself: print it to read a PDF or look at an image. A spreadsheet's rows
    come from \`file.readTable\` and a zip's entries from \`file.listEntries\`; never decode a file's bytes.
    \`file.read\` opens text, images, PDFs, spreadsheets and zip archives. For any other type it says no
    reader opens it: tell the user the type is not readable, rather than parse its bytes.
  - \`yield* search(words)\` — searches the documentation and returns it as text: skills, the passages of
    their instructions and resources that mention the words, operations with their DXN and input, and
    types. Start here: \`yield* print(yield* search('task artifact'))\`.
  - \`yield* read(skill, resource?)\` — a skill's instructions, or one of the documents they link to, as
    text. Read a long one in slices (\`(yield* read(...)).slice(0, 4000)\`). This skill's resources:
  ${RESOURCES.map(({ name, covers }) => `  - \`${readResource(name)}\` — ${covers}`).join('\n')}

  ### Example

  \`\`\`js
  const Task = yield* Database.resolve('dxn:com.example.type.task:0.1.0');
  const tasks = yield* Database.query(Filter.type(Task, { status: 'open' })).run;
  Obj.update(tasks[0], (task) => { task.status = 'done'; });
  yield* Database.add(Obj.make(Task, { title: 'New', status: 'open' }));
  yield* Database.flush();
  \`\`\`

  - \`Filter.type(T, props?)\` takes a type you resolved, never a typename string; there is no
    \`Filter.typename\`. \`yield* print(T)\` prints a type's fields (there is no \`Type.toJsonSchema\`).
  - Change a stored object only with \`Obj.update\`. A \`Ref<typename>\` field takes \`Ref.make(obj)\`,
    never an id or a URI string; \`yield* Database.load(ref)\` loads one, and \`ref.uri\` is its URI. An object's id is \`obj.id\`, its
    URI \`Obj.getURI(obj)\`, and an object known by its URI (\`echo://…\`) is \`yield* Database.resolve(uri)\`.
  - A failed load or operation fails the program; \`errors.md\` shows how to contain one. A ref that may
    not load: \`const result = yield* Effect.result(Database.load(ref))\`, then \`result._tag === 'Success'\`
    and \`result.success\` (never \`result.value\`).
  - \`yield*\` works only directly in the body, not in a callback: loop with \`for … of\`. This is
    Effect 4: \`Effect.catch\`, \`Effect.catchCause\`, \`Effect.result\` (not \`catchAll\`, \`either\`).
  - Read, query and update objects with \`Database\` and \`Obj\`, not a skill's tools. Do not guess
    at a helper this prompt or \`search\` does not show: it fails as \`is not a function\`. \`api.md\`
    lists every helper there is.
`;

/**
 * Code mode's own skill: how to write a program against the workspace, with the reference linked as resources. Code
 * mode states it in every turn, whatever the conversation binds.
 */
export const make = (): Skill.Skill =>
  Skill.make({
    key,
    name: 'Code mode',
    description: 'Writing DXOS code against the workspace: the API in scope, queries, operations, printing, errors.',
    instructions: Template.make({
      source: trim`
        Your one tool, \`eval\`, runs its \`code\` as the body of an \`Effect.gen\` generator against this
        workspace: \`yield*\` each Effect (\`await\` does not compile), and write no wrapper, \`import\` or
        \`require\`. Only what you \`print\` comes back. Each call is a fresh program, so do the whole job —
        resolve, query, change, print — in as few calls as you can. Print the values you need, not whole lists,
        and stay on the objects the request names. Give each call a short \`title\` that says what it does in the
        user's terms (e.g. "Count mail per company"); the user sees it in place of the code.

        ${API}
      `,
    }),
    resources: Object.fromEntries(RESOURCES.map(({ name, text }) => [name, text])),
  });
