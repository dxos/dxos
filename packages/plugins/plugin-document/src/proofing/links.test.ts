//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import * as EffectEx from '@dxos/effect/EffectEx';

import { ProofingController } from './controller.ts';
import { type NameIndex, createNameIndex, linkRule } from './links.ts';

const alice = { uri: 'echo:///alice', label: 'Alice Smith' };
const otherAlice = { uri: 'echo:///alice-2', label: 'Alice Jones' };
const acme = { uri: 'echo:///acme', label: 'Acme' };
const acmeCorp = { uri: 'echo:///acme-corp', label: 'Acme Corp' };

const mentions = async (markdown: string, index: NameIndex) => {
  const controller = new ProofingController([linkRule(() => index)]);
  const findings = await EffectEx.runPromise(controller.check(markdown));
  return findings.map((finding) => [markdown.slice(finding.from, finding.to), finding.target?.uri]);
};

describe('linkRule', () => {
  test('links a name that one object answers to', async ({ expect }) => {
    const index = createNameIndex([{ names: ['Alice Smith', 'Ali'], target: alice }]);
    expect(await mentions('Met Alice Smith and Ali today; Alison did not.', index)).toEqual([
      ['Alice Smith', alice.uri],
      ['Ali', alice.uri],
    ]);
  });

  test('skips a name shared by two objects', async ({ expect }) => {
    const index = createNameIndex([
      { names: ['Alice Smith', 'Alice'], target: alice },
      { names: ['Alice Jones', 'Alice'], target: otherAlice },
    ]);
    expect(await mentions('Alice called.', index)).toEqual([]);
  });

  test('prefers the longest name', async ({ expect }) => {
    const index = createNameIndex([
      { names: ['Acme'], target: acme },
      { names: ['Acme Corp'], target: acmeCorp },
    ]);
    expect(await mentions('Acme Corp bought Acme.', index)).toEqual([
      ['Acme Corp', acmeCorp.uri],
      ['Acme', acme.uri],
    ]);
  });

  test('skips names already inside a link', async ({ expect }) => {
    const index = createNameIndex([{ names: ['Alice Smith'], target: alice }]);
    expect(await mentions('Ask [Alice Smith](echo:///alice) now.', index)).toEqual([]);
  });
});
