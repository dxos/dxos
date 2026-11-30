//
// Copyright 2026 DXOS.org
//

import { describe, expect, test } from 'vitest';

import { LEGACY_TEMPLATE_IDS, templates } from '../templates/index.ts';
import { SCRIPT_RUNTIME_PACKAGES, getScriptRuntimeUrl } from './runtime.ts';

const BARE_IMPORT = /from '([^'./][^']*)'/g;

const isVendored = (specifier: string) =>
  SCRIPT_RUNTIME_PACKAGES.some((entry) => specifier === entry || specifier.startsWith(`${entry}/`));

describe('script runtime', () => {
  test('each Composer environment bundles against its own prefix', ({ expect }) => {
    expect(getScriptRuntimeUrl('production')).toBe('https://pub-5745ae82e450484aa28f75fc6a175935.r2.dev/production/');
    expect(getScriptRuntimeUrl('preview')).toMatch(/\/preview\/$/);
    expect(getScriptRuntimeUrl('local')).toMatch(/\/dev\/$/);
    expect(getScriptRuntimeUrl(undefined)).toMatch(/\/dev\/$/);
  });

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
