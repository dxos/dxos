//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { automationKey, entryKey } from './flow.ts';

describe('automationKey', () => {
  test('an entry and the path of its test have the same key, whatever the title holds', ({ expect }) => {
    expect(entryKey('composer-e2e:basic.spec.ts#Basic › opens #general: twice')).toBe(
      automationKey(['@dxos/composer-e2e', 'Basic', 'opens #general: twice']),
    );
    expect(entryKey('composer-e2e:basic.spec.ts#Basic › a')).not.toBe(entryKey('other:basic.spec.ts#Basic › a'));
  });
});
