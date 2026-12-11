//
// Copyright 2026 DXOS.org
//

import { describe, expect, test } from 'vitest';

import * as Skill from '@dxos/compute/Skill';
import { Obj } from '@dxos/echo';
import { SCRIPT_RUNTIME_EXCLUDED, SCRIPT_RUNTIME_PACKAGES } from '@dxos/edge-compute/script-runtime';
import * as CrmSkill from '@dxos/plugin-crm/CrmSkill';
import * as InboxSkill from '@dxos/plugin-inbox/InboxSkill';
import { Text } from '@dxos/schema';

import { SCRIPT_MODULES } from '../runtime/modules.ts';
import {
  COUNT_COMPANIES,
  COUNT_EMAILS,
  FILE_FOLLOW_UPS,
  INBOX_DIGEST,
  PER_ITEM_EXAMPLES,
  SUPPORT_INBOX,
  TEMPLATE_SCRIPTS,
} from '../skills/examples/index.ts';
import { Create, Update, WriteScript } from '../skills/functions/index.ts';
import * as PipelineSkill from '../skills/PipelineSkill.ts';
import * as ScriptSkill from '../skills/ScriptSkill.ts';
import * as SupportPipelineSkill from '../skills/SupportPipelineSkill.ts';
import { templates } from './index.ts';

// The removed script API the legacy templates still import; no runtime serves it, so they deploy nowhere.
const REMOVED_API = 'dxos:functions';

/** Modules the app adds to the script modules (`ScriptCapabilities.Modules`); composer-app's `PipelineSupportPlugin`. */
const APP_MODULES = ['@dxos/pipeline-support'];

/**
 * What EDGE serves and a script run in the app cannot import, each for a reason: a new EDGE package lands here or in
 * {@link SCRIPT_MODULES}, so the two lists differ only on purpose.
 */
const EDGE_ONLY: Record<string, string> = {
  'jsonata': 'deployed functions only (CreateFunction)',
  'yaml': 'deployed functions only (CreateFunction)',
  'fast-xml-parser': 'deployed functions only (CreateFunction)',
  'papaparse': 'deployed functions only (CreateFunction)',
  'turndown': 'deployed functions only (CreateFunction)',
  'linkedom': 'deployed functions only (CreateFunction)',
  'date-fns': 'deployed functions only (CreateFunction)',
  '@automerge/automerge': 'deployed templates only',
  'chess.js': 'deployed templates only',
  '@dxos/assistant': 'deployed templates only',
  '@dxos/echo-doc': 'deployed templates only',
  '@dxos/log': 'deployed functions and templates only',
  '@dxos/schema': 'deployed functions and templates only',
  '@dxos/util': 'deployed functions and templates only',
  '@dxos/app-toolkit/AppAnnotation': 'deployed templates only',
  '@dxos/plugin-chess/Chess': 'deployed templates only',
  '@dxos/plugin-game/Game': 'deployed templates only',
  '@dxos/plugin-game/GameUtil': 'deployed templates only',
  '@dxos/plugin-markdown/Markdown': 'deployed templates only',
  '@dxos/compute-runtime': "EDGE's bundler entrypoint",
  '@dxos/echo-client': "EDGE's bundler entrypoint",
  '@dxos/functions-runtime-cloudflare': "EDGE's bundler entrypoint",
};

const IMPORT = /(?:import|export)\s[^;]*?from\s+['"]([^'"]+)['"]|import\s+['"]([^'"]+)['"]/g;

// A package a prompt names in prose, which the model then imports.
const MENTION = /(?<![\w@/.-])(@dxos\/[a-z0-9-]+(?:\/[A-Za-z][\w-]*)*|effect(?:\/[A-Za-z][\w]*)+)/g;

/** Every package `text` imports or names, without `dxn:` imports (types and operations) and URLs. */
const specifiersOf = (text: string) =>
  [
    ...new Set([
      ...[...text.matchAll(IMPORT)].map(([, from, bare]) => from ?? bare),
      ...[...text.matchAll(MENTION)].map(([, mention]) => mention),
    ]),
  ].filter((specifier) => !/^(\.|dxn:|https?:)/.test(specifier));

const servedByEdge = (specifier: string) =>
  !SCRIPT_RUNTIME_EXCLUDED.has(specifier) &&
  SCRIPT_RUNTIME_PACKAGES.some((entry) => specifier === entry || specifier.startsWith(`${entry}/`));

const servedLocally = (specifier: string) => specifier in SCRIPT_MODULES || APP_MODULES.includes(specifier);

/** A skill's instructions and every resource, as the agent reads them. */
const skillTexts = (name: string, skill: Skill.Skill) => [
  { name: `${name} instructions`, text: skill.instructions.source.peek()?.content ?? '' },
  ...Skill.getResourceNames(skill).map((resource) => {
    const target = skill.resources?.[resource].peek();
    return { name: `${name} resource ${resource}`, text: Obj.instanceOf(Text.Text, target) ? target.content : '' };
  }),
];

/** Script source an agent writes or a story seeds, which runs in the app and on EDGE alike. */
const PIPELINE_SOURCES = [
  { name: 'count-companies example', text: COUNT_COMPANIES },
  { name: 'count-emails example', text: COUNT_EMAILS },
  { name: 'file-follow-ups example', text: FILE_FOLLOW_UPS },
  { name: 'inbox-digest example', text: INBOX_DIGEST },
  { name: 'support-inbox example', text: SUPPORT_INBOX },
  ...Object.entries(TEMPLATE_SCRIPTS).map(([name, text]) => ({ name: `${name} template script`, text })),
  { name: 'WriteScript description', text: WriteScript.meta.description ?? '' },
  ...skillTexts('Pipeline skill', PipelineSkill.make()),
  ...skillTexts('Script skill', ScriptSkill.make()),
  ...skillTexts('Support pipeline skill', SupportPipelineSkill.make()),
  ...skillTexts('Inbox skill', InboxSkill.make()),
  ...skillTexts('CRM skill', CrmSkill.make()),
];

/** Source that only deploys: the function templates, and the guidance of the operations that create them. */
const DEPLOYED_SOURCES = [
  ...templates
    .filter(({ source }) => !specifiersOf(source).includes(REMOVED_API))
    .map(({ name, source }) => ({ name: `${name} template`, text: source })),
  { name: 'Create description', text: Create.meta.description ?? '' },
  { name: 'Update description', text: Update.meta.description ?? '' },
];

describe('script runtime', () => {
  test.each(PIPELINE_SOURCES)('the app and EDGE both serve every package the $name uses', ({ text }) => {
    const specifiers = specifiersOf(text);
    expect(specifiers.filter((specifier) => !servedByEdge(specifier))).toEqual([]);
    expect(specifiers.filter((specifier) => !servedLocally(specifier))).toEqual([]);
  });

  test.each(DEPLOYED_SOURCES)('EDGE serves every package the $name uses', ({ text }) => {
    expect(specifiersOf(text).filter((specifier) => !servedByEdge(specifier))).toEqual([]);
  });

  // A script that passes its test in the app must also run once deployed, so the app offers no module EDGE lacks.
  test('EDGE serves every module the app runs scripts with', () => {
    expect([...Object.keys(SCRIPT_MODULES), ...APP_MODULES].filter((specifier) => !servedByEdge(specifier))).toEqual(
      [],
    );
  });

  test('the app serves what EDGE serves, except what EDGE_ONLY names', () => {
    const coveredLocally = (entry: string) =>
      [...Object.keys(SCRIPT_MODULES), ...APP_MODULES].some(
        (specifier) => specifier === entry || specifier.startsWith(`${entry}/`),
      );
    expect(SCRIPT_RUNTIME_PACKAGES.filter((entry) => !coveredLocally(entry) && !(entry in EDGE_ONLY))).toEqual([]);
    expect(
      Object.keys(EDGE_ONLY).filter((entry) => !SCRIPT_RUNTIME_PACKAGES.some((served) => served === entry)),
    ).toEqual([]);
  });

  test('the import scan finds the regression script imports', () => {
    expect(
      specifiersOf(`import Mailbox from 'dxn:org.dxos.type.mailbox' with { type: 'dx-type' };
import * as LanguageModel from 'effect/ai/LanguageModel';
import { buildContactGraph } from '@dxos/extractor-lib';`),
    ).toEqual(['effect/ai/LanguageModel', '@dxos/extractor-lib']);
  });

  // A per-item example that read the whole feed taught the agent a pipeline that re-read the mailbox and called the
  // model on every message, every run.
  test.each(Object.entries(PER_ITEM_EXAMPLES).map(([name, source]) => ({ name, source })))(
    "the $name example reads its items past its routine's Cursor and advances it per page, never the whole feed",
    ({ source }) => {
      expect(source).toMatch(/cursor: Schema\.optional\(Ref\.Ref\(Cursor\.Cursor\)\)/);
      expect(source).toMatch(/Filter\.feedCursor\(\{ begin: Feed\.Cursor\.make\(position\.max\) \}\)/);
      expect(source).toMatch(/Stream\.grouped\(PAGE\)/);
      expect(source).toMatch(/Cursor\.advance\(position, /);
      expect(source).not.toMatch(/Source\.feed\(/);
      // Every feed read is bounded by the Cursor's range.
      expect([...source.matchAll(/Feed\.query\(/g)]).toHaveLength(1);
    },
  );
});
