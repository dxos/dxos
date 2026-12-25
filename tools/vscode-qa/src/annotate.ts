//
// Copyright 2026 DXOS.org
//

import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { frontmatter, isDialect, isIndexedSpec, parseTests } from '@dxos/deus/spec-index';

import { findCheckout } from './credentials.ts';
import { type HoverContext, flowHover, flowLens, testHover, testLens } from './format.ts';
import { type Loaded } from './Results.ts';
import { type SourceTest } from './source.ts';
import { type State, resultsOfFlow, resultsOfTest, summarize } from './summary.ts';

/** What is known about the test or flow declared on a line. */
export type Annotation = {
  /** From 0. */
  line: number;
  /** Absent when it did not run. */
  state?: State;
  lens: (context: HoverContext) => string;
  hover: (context: HoverContext) => string;
};

export type Document = { file: string; text: string };

/** The npm package that owns a file, which is where its test runner takes the name from. */
export const packageNameOf = async (file: string): Promise<string | undefined> => {
  const directory = path.dirname(file);
  if (directory === file) {
    return undefined;
  }
  const text = await readFile(path.join(directory, 'package.json'), 'utf8').catch(() => undefined);
  if (text !== undefined) {
    try {
      const manifest: unknown = JSON.parse(text);
      return typeof manifest === 'object' && manifest && 'name' in manifest && typeof manifest.name === 'string'
        ? manifest.name
        : undefined;
    } catch {
      // Half written, while someone edits it.
      return undefined;
    }
  }
  return packageNameOf(directory);
};

const relativeTo = async (file: string): Promise<string> => {
  const checkout = await findCheckout(path.dirname(file));
  return checkout ? path.relative(checkout, file).split(path.sep).join('/') : file;
};

/** The tests of a source file; `story` when it is a file of stories. */
export const annotateTests = async (
  { file, tests, story }: { file: string; tests: readonly SourceTest[]; story: boolean },
  { index, totals }: Loaded,
): Promise<Annotation[]> => {
  const packageName = await packageNameOf(file);
  // A repository that sends no results would otherwise read as one whose tests never ran.
  if (!packageName || !index.packages.has(packageName)) {
    return [];
  }
  const absenceIsKnown = !totals.truncated && !index.perfFiles.has(await relativeTo(file));
  return tests.flatMap(({ line, titles }): Annotation[] => {
    const results = resultsOfTest(index, { packageName, titles, story });
    const summary = summarize(results);
    if (!summary && !absenceIsKnown) {
      return [];
    }
    return [
      {
        line,
        ...(summary ? { state: summary.state } : {}),
        lens: ({ days, now }) => testLens(summary, days, now),
        hover: (context) => testHover(results, context),
      },
    ];
  });
};

/** The `test` blocks of a spec. */
export const annotateFlows = async ({ file, text }: Document, { index, totals }: Loaded): Promise<Annotation[]> => {
  const relative = await relativeTo(file);
  if (!isIndexedSpec(relative) || isDialect(text)) {
    return [];
  }
  const spec = frontmatter(text).id ?? relative;
  return parseTests(text, relative).flatMap(({ id, line, automated }): Annotation[] => {
    const results = resultsOfFlow(index, `${spec}#${id}`, automated);
    const summary = summarize(results.tests);
    if (!summary && automated.length > 0 && totals.truncated) {
      return [];
    }
    return [
      {
        line: line - 1,
        ...(summary ? { state: summary.state } : {}),
        lens: ({ days, now }) => flowLens(results, days, now),
        hover: (context) => flowHover(results, context),
      },
    ];
  });
};
