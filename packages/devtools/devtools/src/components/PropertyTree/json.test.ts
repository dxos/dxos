//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { Obj, Ref } from '@dxos/echo';
import { TestSchema } from '@dxos/schema/testing';

import { entries, isRecord, kindOf, toJson } from './json.ts';

describe('entries', () => {
  test('a reference to an object that was not stored opens to that object', ({ expect }) => {
    const value = toJson({ link: Ref.make(Obj.make(TestSchema.Person, { name: 'Alice' })) });
    const link = isRecord(value) ? value.link : null;
    expect(kindOf(link)).toBe('ref');
    expect(Object.fromEntries(entries(link))).toMatchObject({ name: 'Alice' });
  });

  test('a reference with no inlined target has none', ({ expect }) => {
    expect(entries({ '/': 'echo:///01JGFJJZ00G0WKQSJGMAKCNTHF' })).toEqual([]);
  });
});
