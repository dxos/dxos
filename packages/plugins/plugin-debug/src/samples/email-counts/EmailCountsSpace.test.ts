//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { buildArchive, histogram } from '@dxos/app-toolkit/testing';
import * as EffectEx from '@dxos/effect/EffectEx';

import * as EmailCountsSpace from './EmailCountsSpace.ts';

describe('Email counts template', () => {
  test('builds an archive with the inbox and the contacts table', { timeout: 120_000 }, async ({ expect }) => {
    const { json } = await EffectEx.runPromise(buildArchive(EmailCountsSpace.make()));
    const counts = histogram(json);
    const countOf = (typename: string) =>
      Object.entries(counts)
        .filter(([type]) => type.includes(typename))
        .reduce((total, [, count]) => total + count, 0);

    expect(countOf('type.mailbox')).toBe(1);
    expect(countOf('type.message')).toBe(EmailCountsSpace.EMAIL_SEEDS.length);
    expect(countOf('type.table')).toBe(1);
  });
});
