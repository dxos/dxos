//
// Copyright 2026 DXOS.org
//

import { describe, expect, test } from 'vitest';

import { SCRIPT_RUNTIME_PACKAGES } from '@dxos/edge-compute/script-runtime';

import { LEGACY_TEMPLATE_IDS, templates } from './index.ts';

const BARE_IMPORT = /from '([^'./][^']*)'/g;

const isVendored = (specifier: string) =>
  SCRIPT_RUNTIME_PACKAGES.some((entry) => specifier === entry || specifier.startsWith(`${entry}/`));

describe('script runtime', () => {
  test.each(templates.filter(({ id }) => !LEGACY_TEMPLATE_IDS.has(id)))(
    'vendors every package the $name template imports',
    ({ source }) => {
      const missing = [...source.matchAll(BARE_IMPORT)]
        .map(([, specifier]) => specifier)
        .filter((specifier) => !specifier.startsWith('https:') && !isVendored(specifier));
      expect(missing).toEqual([]);
    },
  );
});
