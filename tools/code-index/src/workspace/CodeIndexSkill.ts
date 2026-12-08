//
// Copyright 2026 DXOS.org
//
// @import-as-namespace
//

import * as Context from 'effect/Context';

import { type Dialect, EffectDialect } from '@dxos/agent-code-mode';
import * as Skill from '@dxos/compute/Skill';
import * as Template from '@dxos/compute/Template';

import * as CodeIndex from './CodeIndex.ts';
import * as Docs from './Docs.ts';

/**
 * The code index skill, and the dialect its services are in scope in. The skill carries the how-to
 * (`Docs.instructions`); the dialect is Composer's Effect dialect with `CodeIndex` bound beside the
 * DXOS modules, its services provided to every program the model runs.
 */

export const KEY = 'org.dxos.skill.codeIndex';

export const instructions = (): string => Docs.instructions();

export const skill = Skill.make({
  key: KEY,
  name: 'Code index',
  description:
    'Search and query this repository through its code index — SPARQL over files, packages and symbols, ranked ' +
    'declarations and usages, design subgraphs — and show the answer as diagrams, tables and markdown.',
  instructions: Template.make({ source: instructions() }),
});

/** The services' tags, as the model's code names them: `yield* CodeIndex.Rdf`. */
const NAMESPACE = {
  Rdf: CodeIndex.Rdf,
  Symbols: CodeIndex.Symbols,
  Design: CodeIndex.DesignService,
  Display: CodeIndex.Display,
  Storage: CodeIndex.Storage,
};

/** Stated in the prompt, not left in `DOCS`: a model that has not read the services' methods guesses them. */
const api = (): string => `### The code index

\`CodeIndex\` is in scope: this repository's code index as services. \`const rdf = yield* CodeIndex.Rdf\` hands you its
methods, and each method is an Effect you \`yield*\`. The user sees only what \`CodeIndex.Display\` publishes. The code
index skill's instructions (\`DOCS['skills/${KEY}.md']\`) say how to answer with them: read them before your first query.

\`\`\`ts
${Docs.api()}
\`\`\``;

/** Composer's Effect dialect reference, then the code index's services. */
export const dialectInstructions: Dialect['instructions'] = (context) =>
  `${EffectDialect.instructions(context)}\n\n${api()}`;

/** The Effect dialect with the code index's services bound and provided; `services` is one project's. */
export const dialect = (services: Context.Context<CodeIndex.Services>): Dialect => ({
  ...EffectDialect,
  name: 'code-index',
  instructions: dialectInstructions,
  bindings: (context) => ({
    ...EffectDialect.bindings({ ...context, runtime: Context.merge(context.runtime, services) }),
    CodeIndex: NAMESPACE,
  }),
});
