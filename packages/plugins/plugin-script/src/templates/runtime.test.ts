//
// Copyright 2026 DXOS.org
//

import { describe, expect, test } from 'vitest';

import { SCRIPT_RUNTIME_EXCLUDED, SCRIPT_RUNTIME_PACKAGES } from '@dxos/edge-compute/script-runtime';

import { SCRIPT_MODULES } from '../runtime/modules.ts';
import {
  COUNT_COMPANIES,
  COUNT_EMAILS,
  FILE_FOLLOW_UPS,
  INBOX_DIGEST,
  PER_ITEM_EXAMPLES,
  SUPPORT_INBOX,
} from '../skills/examples/index.ts';
import { templates } from './index.ts';

// The removed script API the legacy templates still import; no runtime serves it, so they deploy nowhere.
const REMOVED_API = 'dxos:functions';

const BARE_IMPORT = /from '([^'./][^']*)'/g;

const importsOf = (source: string) => [...source.matchAll(BARE_IMPORT)].map(([, specifier]) => specifier);

const isServed = (specifier: string) =>
  !SCRIPT_RUNTIME_EXCLUDED.has(specifier) &&
  SCRIPT_RUNTIME_PACKAGES.some((entry) => specifier === entry || specifier.startsWith(`${entry}/`));

describe('script runtime', () => {
  test.each(templates.filter(({ source }) => !importsOf(source).includes(REMOVED_API)))(
    'serves every package the $name template imports',
    ({ source }) => {
      const missing = importsOf(source).filter((specifier) => !specifier.startsWith('https:') && !isServed(specifier));
      expect(missing).toEqual([]);
    },
  );

  // A script that passes its test in the app must also run once deployed, so the app offers no module EDGE lacks.
  test('serves every module the app runs scripts with', () => {
    expect(Object.keys(SCRIPT_MODULES).filter((specifier) => !isServed(specifier))).toEqual([]);
  });

  // A pipeline the agent writes from an example deploys to EDGE only if EDGE serves what the example imports. A `dxn:`
  // import names a type or operation the bundler resolves, not a package.
  test.each([
    { name: 'count-companies', source: COUNT_COMPANIES },
    { name: 'count-emails', source: COUNT_EMAILS },
    { name: 'file-follow-ups', source: FILE_FOLLOW_UPS },
    { name: 'inbox-digest', source: INBOX_DIGEST },
    { name: 'support-inbox', source: SUPPORT_INBOX },
  ])('serves every package the $name example imports', ({ source }) => {
    const missing = importsOf(source).filter((specifier) => !specifier.startsWith('dxn:') && !isServed(specifier));
    expect(missing).toEqual([]);
  });

  // A per-item example that read the whole feed taught the agent a pipeline that re-read the mailbox and called the
  // model on every message, every run.
  test.each(Object.entries(PER_ITEM_EXAMPLES).map(([name, source]) => ({ name, source })))(
    'the $name example reads its items through Source.feed, never the whole feed',
    ({ source }) => {
      expect(source).toMatch(/Source\.feed\(/);
      expect(source).not.toMatch(/Feed\.query\(/);
    },
  );
});
